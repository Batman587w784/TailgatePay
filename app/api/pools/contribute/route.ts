// app/api/pools/contribute/route.ts
// Records a successful inline pool payment. Called by the client right after
// stripe.confirmPayment() succeeds. Idempotent on stripe_payment_intent_id so it
// never double-counts with the webhook (whichever runs first wins).

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { randomUUID } from 'crypto'
import { captureError } from '@/lib/sentry'
import { emailSchema, firstError } from '@/lib/validators'
import { attachAccountOnPayment } from '@/lib/accounts'

export async function POST(req: NextRequest) {
  try {
    const { pool_id, name, email, phone, stripe_payment_intent_id, amount_paid, payment_method, ticket_type, quantity, form_responses, message, confirmed } = await req.json()
    const cleanMessage = typeof message === 'string' ? message.trim().slice(0, 280) : null
    const method = payment_method || 'card'
    const isCash = method === 'cash'
    // Public cash orders land UNCONFIRMED — a cashier confirms (or rejects) collection in
    // the dashboard. Pending cash does NOT count toward totals or issue tickets yet.
    const pending = isCash && confirmed === false
    // Cash has no Stripe PaymentIntent — synthesize a unique reference so idempotency still works.
    const piId = isCash ? `cash_${randomUUID()}` : stripe_payment_intent_id
    if (!pool_id || (!isCash && !piId)) {
      return NextResponse.json({ error: 'pool_id and a payment reference are required' }, { status: 400 })
    }

    // Validate user-supplied fields before they touch the DB.
    if (email) {
      const er = emailSchema.safeParse(email)
      if (!er.success) return NextResponse.json({ error: firstError(er.error, 'Invalid email') }, { status: 400 })
    }
    if (name && String(name).trim().length > 100) return NextResponse.json({ error: 'Name too long' }, { status: 400 })
    if (Math.round((Number(amount_paid) || 0) * 100) > 1000000) return NextResponse.json({ error: 'Amount exceeds maximum' }, { status: 400 })

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    )

    const paid = Number(amount_paid) || 0

    // Idempotency: if this PaymentIntent was already recorded as paid, do nothing.
    const { data: already } = await supabase
      .from('pool_contributors')
      .select('id')
      .eq('stripe_payment_intent_id', piId)
      .eq('status', 'paid')
      .maybeSingle()
    if (already) return NextResponse.json({ ok: true, already: true })

    // Update an existing (unpaid) record for this email+pool, otherwise insert a new one.
    // Pending cash always inserts a fresh row (duplicates are expected — a cashier resolves them).
    let contributorId: string | null = null
    if (email && !pending) {
      const { data: existing } = await supabase
        .from('pool_contributors')
        .select('id')
        .eq('pool_id', pool_id)
        .eq('email', email)
        .neq('status', 'paid')
        .limit(1)
        .maybeSingle()
      if (existing) contributorId = existing.id
    }

    if (contributorId) {
      await supabase
        .from('pool_contributors')
        .update({
          name:                     name || undefined,
          status:                   'paid',
          amount_paid:              paid,
          payment_method:           method,
          stripe_payment_intent_id: piId,
          paid_at:                  new Date().toISOString(),
          ...(cleanMessage ? { message: cleanMessage } : {}),
        })
        .eq('id', contributorId)
    } else {
      const { data: insRow } = await supabase
        .from('pool_contributors')
        .insert({
          pool_id,
          name:                     name || 'Anonymous',
          email:                    email || null,
          phone:                    phone || null,
          status:                   pending ? 'cash_pending' : 'paid',
          amount_due:               paid,
          amount_paid:              pending ? 0 : paid,
          payment_method:           method,
          stripe_payment_intent_id: piId,
          paid_at:                  pending ? null : new Date().toISOString(),
          ...(form_responses ? { form_responses } : {}),
          ...(cleanMessage ? { message: cleanMessage } : {}),
        })
        .select('id')
        .single()
      contributorId = insRow?.id ?? null
    }

    // Bump the pool's collected total. (Pending cash is excluded until a cashier confirms.)
    const { data: pool } = await supabase
      .from('tailgate_pools')
      .select('collected_amount, type, org_id, payout_account_id, name, event_date, event_location, ticket_capacity, tickets_sold, is_default_fund')
      .eq('id', pool_id)
      .single()
    if (pool && !pending) {
      await supabase
        .from('tailgate_pools')
        .update({ collected_amount: (pool.collected_amount || 0) + paid })
        .eq('id', pool_id)

      // Allocate to the pool's budget account (virtual ledger) + log the movement.
      if (pool.payout_account_id) {
        const { data: acct } = await supabase.from('budget_accounts').select('allocated').eq('id', pool.payout_account_id).single()
        if (acct) {
          await supabase.from('budget_accounts').update({ allocated: (acct.allocated || 0) + paid }).eq('id', pool.payout_account_id)
          await supabase.from('budget_transactions').insert({
            org_id: pool.org_id, to_account_id: pool.payout_account_id, amount: paid,
            note: name ? `Pool payment — ${name}` : 'Pool payment', source_type: 'pool', source_id: pool_id,
          })
        }
      }

      // Only the default General Fund pool rolls up into the org HEADLINE total. Other pools
      // (collection/dues, events/tickets, concessions, extra fundraisers) don't move it.
      if (pool.is_default_fund) {
        const { data: org } = await supabase.from('orgs').select('fundraising_raised').eq('id', pool.org_id).single()
        if (org) {
          await supabase.from('orgs')
            .update({ fundraising_raised: (org.fundraising_raised || 0) + paid })
            .eq('id', pool.org_id)
        }
      }

      // First real payment — drop the greyed sample-supporter seed row(s) org-wide.
      try {
        const { data: orgPools } = await supabase.from('tailgate_pools').select('id').eq('org_id', pool.org_id)
        const ids = (orgPools || []).map((p: any) => p.id)
        if (ids.length) await supabase.from('pool_contributors').delete().eq('is_sample', true).in('pool_id', ids)
      } catch { /* is_sample column may not exist pre-migration */ }

      // Silently attach this payer to an account (phone primary, email secondary).
      await attachAccountOnPayment(supabase, { phone, email, name, createdVia: 'payment' })
    }

    // ── Ticket issuance (ticket pools only) ──
    let issuedTickets: any[] = []
    if (pool && !pending && pool.type === 'ticket') {
      const qty = Math.max(1, Math.min(10, Math.round(Number(quantity) || 1)))
      const year = new Date().getFullYear()
      const { count } = await supabase.from('tickets').select('id', { count: 'exact', head: true }).eq('pool_id', pool_id)
      const start = count || 0
      const rows = Array.from({ length: qty }, (_, i) => {
        const ticketNumber = `TG-${year}-${String(start + i + 1).padStart(4, '0')}`
        return {
          pool_id, org_id: pool.org_id, contributor_id: contributorId,
          ticket_number: ticketNumber,
          ticket_type: ticket_type || 'General Admission',
          holder_name: name || null, holder_email: email || null, holder_phone: phone || null,
          qr_code_data: `${pool_id}-${ticketNumber}-${randomUUID().slice(0, 8)}`,
          status: 'valid', stripe_payment_intent_id: piId,
        }
      })
      const { data: inserted } = await supabase.from('tickets').insert(rows).select()
      issuedTickets = inserted || rows
      const newSold = (pool.tickets_sold || 0) + qty
      const upd: any = { tickets_sold: newSold }
      if (pool.ticket_capacity && newSold >= pool.ticket_capacity) upd.is_active = false
      await supabase.from('tailgate_pools').update(upd).eq('id', pool_id)
    }

    // Email: ticket confirmation for ticket pools, payment receipt otherwise. (Not for pending cash.)
    if (email && !pending && pool?.org_id) {
      const { data: o } = await supabase.from('orgs').select('name, slug, cards_enabled').eq('id', pool.org_id).single()
      const first = issuedTickets[0]
      const payload = pool.type === 'ticket' && first
        ? { type: 'ticket_confirmation', to: email, data: { ticket_id: first.id, ticket_number: first.ticket_number, ticket_type: first.ticket_type, holder_name: name, eventName: pool.name, eventDate: pool.event_date, eventLocation: pool.event_location, orgName: o?.name } }
        : { type: 'payment_receipt', to: email, data: { amount: paid, poolName: pool.name, orgName: o?.name, slug: o?.slug, name, payment_intent_id: piId, date: new Date().toLocaleDateString() } }
      fetch(`${process.env.NEXT_PUBLIC_APP_URL}/api/email`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }).catch(() => {})
    }

    return NextResponse.json({ ok: true, tickets: issuedTickets, pending })
  } catch (err: any) {
    captureError(err)
    console.error('[contribute] error:', err)
    return NextResponse.json({ error: 'Something went wrong' }, { status: 500 })
  }
}
