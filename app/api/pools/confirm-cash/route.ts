// app/api/pools/confirm-cash/route.ts
// Resolve an UNCONFIRMED public cash order. Owner/active org_admin only.
//   action 'confirm' → mark paid, bump pool + budget totals, issue tickets if a ticket pool.
//   action 'reject'  → delete the pending row (used for duplicates / no-shows).
// Pending cash never touched totals, so confirm is the first time money is counted.

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { randomUUID } from 'crypto'
import { captureError } from '@/lib/sentry'

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY!

export async function POST(req: NextRequest) {
  try {
    const { contributor_id, action } = await req.json()
    if (!contributor_id || (action !== 'confirm' && action !== 'reject')) {
      return NextResponse.json({ error: 'contributor_id and a valid action are required' }, { status: 400 })
    }

    // Authn: bearer token → user.
    const authHeader = req.headers.get('authorization') || ''
    if (!authHeader.startsWith('Bearer ')) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
    const authed = createClient(URL, ANON, { global: { headers: { Authorization: authHeader } } })
    const { data: { user } } = await authed.auth.getUser()
    if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })

    const svc = createClient(URL, SERVICE)

    // Load the pending cash row + its pool/org.
    const { data: cont } = await svc.from('pool_contributors')
      .select('id, pool_id, name, email, phone, amount_due, status, payment_method, form_responses')
      .eq('id', contributor_id).single()
    if (!cont) return NextResponse.json({ error: 'Entry not found' }, { status: 404 })
    if (cont.payment_method !== 'cash' || cont.status !== 'cash_pending') {
      return NextResponse.json({ error: 'This entry is not a pending cash order' }, { status: 409 })
    }

    const { data: pool } = await svc.from('tailgate_pools')
      .select('id, org_id, type, collected_amount, payout_account_id, name, event_date, event_location, ticket_capacity, tickets_sold, is_default_fund')
      .eq('id', cont.pool_id).single()
    if (!pool) return NextResponse.json({ error: 'Pool not found' }, { status: 404 })

    // Authz: owner or active org_admin of the pool's org.
    const { data: org } = await svc.from('orgs').select('id, name, slug, owner_id, cards_enabled').eq('id', pool.org_id).single()
    if (!org) return NextResponse.json({ error: 'Org not found' }, { status: 404 })
    let allowed = org.owner_id === user.id
    if (!allowed) {
      const { data: m } = await svc.from('org_members').select('role, status').eq('org_id', org.id).eq('user_id', user.id).maybeSingle()
      allowed = m?.status === 'active' && m?.role === 'org_admin'
    }
    if (!allowed) return NextResponse.json({ error: 'Not authorized' }, { status: 403 })

    // ── Reject: drop the row entirely. ──
    if (action === 'reject') {
      await svc.from('pool_contributors').delete().eq('id', contributor_id)
      return NextResponse.json({ ok: true, action: 'reject' })
    }

    // ── Confirm: count the cash now. ──
    const amount = Number(cont.amount_due) || 0
    await svc.from('pool_contributors').update({
      status: 'paid', amount_paid: amount, paid_at: new Date().toISOString(),
    }).eq('id', contributor_id)

    await svc.from('tailgate_pools')
      .update({ collected_amount: (pool.collected_amount || 0) + amount })
      .eq('id', pool.id)

    // Budget allocation (virtual ledger).
    if (pool.payout_account_id) {
      const { data: acct } = await svc.from('budget_accounts').select('allocated').eq('id', pool.payout_account_id).single()
      if (acct) {
        await svc.from('budget_accounts').update({ allocated: (acct.allocated || 0) + amount }).eq('id', pool.payout_account_id)
        await svc.from('budget_transactions').insert({
          org_id: pool.org_id, to_account_id: pool.payout_account_id, amount,
          note: cont.name ? `Cash payment — ${cont.name}` : 'Cash payment', source_type: 'pool', source_id: pool.id,
        })
      }
    }

    // Only the default General Fund pool rolls up into the org HEADLINE total.
    if (pool.is_default_fund) {
      const { data: o } = await svc.from('orgs').select('fundraising_raised').eq('id', pool.org_id).single()
      if (o) await svc.from('orgs').update({ fundraising_raised: (o.fundraising_raised || 0) + amount }).eq('id', pool.org_id)
    }

    // Issue tickets now (ticket pools only) — quantity was stashed in form_responses.
    let issuedTickets: any[] = []
    const fr: any = cont.form_responses || {}
    if (pool.type === 'ticket') {
      const qty = Math.max(1, Math.min(10, Math.round(Number(fr.quantity) || 1)))
      const year = new Date().getFullYear()
      const { count } = await svc.from('tickets').select('id', { count: 'exact', head: true }).eq('pool_id', pool.id)
      const start = count || 0
      const rows = Array.from({ length: qty }, (_, i) => {
        const ticketNumber = `TG-${year}-${String(start + i + 1).padStart(4, '0')}`
        return {
          pool_id: pool.id, org_id: pool.org_id, contributor_id,
          ticket_number: ticketNumber,
          ticket_type: fr.ticket_type || 'General Admission',
          holder_name: cont.name || null, holder_email: cont.email || null, holder_phone: cont.phone || null,
          qr_code_data: `${pool.id}-${ticketNumber}-${randomUUID().slice(0, 8)}`,
          status: 'valid', stripe_payment_intent_id: `cash_${contributor_id}`,
        }
      })
      const { data: inserted } = await svc.from('tickets').insert(rows).select()
      issuedTickets = inserted || rows
      const newSold = (pool.tickets_sold || 0) + qty
      const upd: any = { tickets_sold: newSold }
      if (pool.ticket_capacity && newSold >= pool.ticket_capacity) upd.is_active = false
      await svc.from('tailgate_pools').update(upd).eq('id', pool.id)
    }

    // Email confirmation now that it's collected (receipt or ticket).
    if (cont.email) {
      const first = issuedTickets[0]
      const payload = pool.type === 'ticket' && first
        ? { type: 'ticket_confirmation', to: cont.email, data: { ticket_id: first.id, ticket_number: first.ticket_number, ticket_type: first.ticket_type, holder_name: cont.name, eventName: pool.name, eventDate: pool.event_date, eventLocation: pool.event_location, orgName: org.name } }
        : { type: 'payment_receipt', to: cont.email, data: { amount, poolName: pool.name, orgName: org.name, slug: org.slug, name: cont.name, payment_intent_id: `cash_${contributor_id}`, date: new Date().toLocaleDateString() } }
      fetch(`${process.env.NEXT_PUBLIC_APP_URL}/api/email`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      }).catch(() => {})
    }

    return NextResponse.json({ ok: true, action: 'confirm', amount, tickets: issuedTickets })
  } catch (err: any) {
    captureError(err)
    console.error('[confirm-cash] error:', err)
    return NextResponse.json({ error: 'Something went wrong' }, { status: 500 })
  }
}
