// app/api/webhooks/stripe/route.ts
// Handles Stripe events — marks contributors as paid, updates pool totals

import { NextRequest, NextResponse } from 'next/server'
import Stripe from 'stripe'
import { createClient } from '@supabase/supabase-js'
import { captureError } from '@/lib/sentry'
import { attachAccountOnPayment } from '@/lib/accounts'

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!)

// Remove the greyed "Sample Supporter · example" seed row(s) the moment an org takes
// its first real payment anywhere. Non-fatal if the is_sample column isn't there yet.
async function clearSampleSupporters(supabase: any, orgId?: string | null) {
  if (!orgId) return
  try {
    const { data: pools } = await supabase.from('tailgate_pools').select('id').eq('org_id', orgId)
    const ids = (pools || []).map((p: any) => p.id)
    if (ids.length) await supabase.from('pool_contributors').delete().eq('is_sample', true).in('pool_id', ids)
  } catch { /* column may not exist pre-migration */ }
}

export async function POST(req: NextRequest) {
  const body = await req.text()   // raw text — required for signature verification
  const sig  = req.headers.get('stripe-signature')
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET

  if (!sig || !webhookSecret) {
    return NextResponse.json({ error: 'Missing signature' }, { status: 400 })
  }

  let event: Stripe.Event
  try {
    event = stripe.webhooks.constructEvent(body, sig, webhookSecret)
  } catch (err: any) {
    captureError(err)
    console.error('Webhook signature error:', err.message)
    return NextResponse.json({ error: 'Invalid signature' }, { status: 400 })
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )

  if (event.type === 'payment_intent.succeeded') {
    const intent = event.data.object as Stripe.PaymentIntent
    const md     = intent.metadata || {}

    // ── Shop orders → mark paid + create the (draft) Printful order ──
    if (md.type === 'shop') {
      await supabase.from('shop_orders').update({ status: 'paid' }).eq('stripe_payment_intent_id', intent.id)
      // TODO(headline): credit the org's ~20% share of this sale into orgs.fundraising_raised
      // once the shop revenue split is tracked (mirrors the card webhook's ORG_NET credit).
      // Spirit shop is tabled today, so no headline rollup happens here yet.
      fetch(`${process.env.NEXT_PUBLIC_APP_URL}/api/shop/order`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ payment_intent_id: intent.id }),
      }).catch(() => {})
      return NextResponse.json({ received: true })
    }

    // ── Donations → donations table (Tailgate keeps the tip, org keeps principal) ──
    if (md.type === 'donation') {
      const { data: existing } = await supabase
        .from('donations')
        .select('id')
        .eq('stripe_payment_intent_id', intent.id)
        .maybeSingle()
      if (existing) return NextResponse.json({ received: true })

      const principal = parseFloat(md.principal_amount || '0')
      const tip       = parseFloat(md.tip_amount || '0')

      await supabase.from('donations').insert({
        org_id:                   md.org_id,
        donor_name:               md.donor_name || 'Anonymous',
        donor_email:              md.donor_email || null,
        donor_phone:              md.donor_phone || null,
        note:                     md.note || null,
        amount:                   principal,
        tip_amount:               tip,
        net_to_org:               principal,
        anonymous:                md.anonymous === 'true',
        ref_donor:                md.ref_donor || null,
        distributor_token:        md.distributor_token || null,
        stripe_payment_intent_id: intent.id,
        status:                   'paid',
      })

      let donationOrg: any = null
      if (md.org_id) {
        const { data: org } = await supabase.from('orgs').select('fundraising_raised, name, slug, cards_enabled').eq('id', md.org_id).single()
        donationOrg = org
        if (org) {
          await supabase.from('orgs')
            .update({ fundraising_raised: (org.fundraising_raised || 0) + principal })
            .eq('id', md.org_id)
        }
        await clearSampleSupporters(supabase, md.org_id)
      }
      // Silently attach this donor to an account (phone primary, email secondary).
      await attachAccountOnPayment(supabase, { phone: md.donor_phone, email: md.donor_email, name: md.donor_name, createdVia: 'payment' })
      // Receipt — SMS to phone (primary). This is a transactional receipt, EXEMPT from
      // the SMS backstop (it uses payment_confirmed, never the capped path).
      if (md.donor_phone) {
        fetch(`${process.env.NEXT_PUBLIC_APP_URL}/api/sms`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'payment_confirmed', to: md.donor_phone, data: { name: md.donor_name, orgName: donationOrg?.name, amount: principal, poolName: 'your donation' } }),
        }).catch(() => {})
      }
      // Email receipt too, if they gave one.
      if (md.donor_email) {
        fetch(`${process.env.NEXT_PUBLIC_APP_URL}/api/email`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'payment_receipt', to: md.donor_email, data: { amount: principal, orgName: donationOrg?.name, slug: donationOrg?.slug, cardsEnabled: donationOrg?.cards_enabled, payment_intent_id: intent.id } }),
        }).catch(() => {})
      }
      return NextResponse.json({ received: true })
    }

    const pool_id = md.pool_id
    if (!pool_id) return NextResponse.json({ received: true })

    // Record the face amount the org collected (excl. the processing fee the payer covered).
    const amountPaid = (md.face_amount_cents ? Number(md.face_amount_cents) : intent.amount) / 100

    // Idempotency — if this PaymentIntent was already recorded as paid (e.g. by the
    // client calling /api/pools/contribute), stop so we never double-count.
    const { data: alreadyPaid } = await supabase
      .from('pool_contributors')
      .select('id')
      .eq('stripe_payment_intent_id', intent.id)
      .eq('status', 'paid')
      .maybeSingle()
    if (alreadyPaid) return NextResponse.json({ received: true })

    // Resolve the contributor row. Inline public payments have no contributor_id —
    // match an unpaid record by email, otherwise insert a new paid one.
    let contributorId: string | null = md.contributor_id || null
    if (!contributorId && md.contributor_email) {
      const { data: match } = await supabase
        .from('pool_contributors')
        .select('id')
        .eq('pool_id', pool_id)
        .eq('email', md.contributor_email)
        .neq('status', 'paid')
        .limit(1)
        .maybeSingle()
      if (match) contributorId = match.id
    }

    if (contributorId) {
      await supabase.from('pool_contributors').update({
        status:                   'paid',
        amount_paid:              amountPaid,
        stripe_payment_intent_id: intent.id,
        paid_at:                  new Date().toISOString(),
      }).eq('id', contributorId)
    } else {
      const { data: inserted } = await supabase.from('pool_contributors').insert({
        pool_id,
        name:                     md.contributor_name  || 'Anonymous',
        email:                    md.contributor_email || null,
        phone:                    md.contributor_phone || null,
        status:                   'paid',
        amount_due:               amountPaid,
        amount_paid:              amountPaid,
        stripe_payment_intent_id: intent.id,
        paid_at:                  new Date().toISOString(),
      }).select('id').single()
      contributorId = inserted?.id || null
    }

    // Update pool collected_amount
    const { data: pool } = await supabase
      .from('tailgate_pools')
      .select('collected_amount, org_id')
      .eq('id', pool_id)
      .single()

    if (pool) {
      await supabase
        .from('tailgate_pools')
        .update({ collected_amount: (pool.collected_amount || 0) + amountPaid })
        .eq('id', pool_id)
      await clearSampleSupporters(supabase, pool.org_id)
    }

    // Silently attach this payer to an account (phone primary, email secondary).
    await attachAccountOnPayment(supabase, { phone: md.contributor_phone, email: md.contributor_email, name: md.contributor_name, createdVia: 'payment' })

    // Send SMS confirmation to contributor (if we have a phone)
    if (contributorId) {
      const { data: contrib } = await supabase
        .from('pool_contributors')
        .select('phone, name')
        .eq('id', contributorId)
        .single()

      const { data: poolForSms } = await supabase
        .from('tailgate_pools')
        .select('name, orgs(name, slug)')
        .eq('id', pool_id)
        .single()

      if (contrib?.phone && poolForSms) {
        const org = poolForSms.orgs as any
        await fetch(`${process.env.NEXT_PUBLIC_APP_URL}/api/sms`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type: 'payment_confirmed',
            to:   contrib.phone,
            data: {
              name:       contrib.name,
              amount:     amountPaid,
              orgName:    org?.name,
              poolName:   poolForSms.name,
              receiptUrl: `${process.env.NEXT_PUBLIC_APP_URL}/pay/${org?.slug}`,
            },
          }),
        })
      }

      // Backup email receipt — only reached when the client contribute route didn't run.
      if (md.contributor_email && poolForSms) {
        const o2 = poolForSms.orgs as any
        fetch(`${process.env.NEXT_PUBLIC_APP_URL}/api/email`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'payment_receipt', to: md.contributor_email, data: { amount: amountPaid, poolName: poolForSms.name, orgName: o2?.name, slug: o2?.slug, payment_intent_id: intent.id, date: new Date().toLocaleDateString() } }),
        }).catch(() => {})
      }
    }

    // Pool metadata for allocation + fundraising mirror
    const { data: fullPool } = await supabase
      .from('tailgate_pools')
      .select('type, org_id, payout_account_id, is_default_fund')
      .eq('id', pool_id)
      .single()

    // Allocate to the pool's budget account (virtual ledger) + log the movement.
    if (fullPool?.payout_account_id) {
      const { data: acct } = await supabase.from('budget_accounts').select('allocated').eq('id', fullPool.payout_account_id).single()
      if (acct) {
        await supabase.from('budget_accounts').update({ allocated: (acct.allocated || 0) + amountPaid }).eq('id', fullPool.payout_account_id)
        await supabase.from('budget_transactions').insert({
          org_id: fullPool.org_id, to_account_id: fullPool.payout_account_id, amount: amountPaid,
          note: 'Pool payment', source_type: 'pool', source_id: pool_id,
        })
      }
    }

    // Only the default General Fund pool rolls up into the org HEADLINE total. Every other
    // pool (collection/dues, events/tickets, concessions, extra fundraisers) keeps its own
    // collected_amount and does NOT move the top goal bar.
    if (fullPool?.is_default_fund) {
      const { data: org } = await supabase
        .from('orgs')
        .select('fundraising_raised')
        .eq('id', fullPool.org_id)
        .single()

      if (org) {
        await supabase
          .from('orgs')
          .update({ fundraising_raised: (org.fundraising_raised || 0) + amountPaid })
          .eq('id', fullPool.org_id)
      }
    }

    // Record platform revenue (5% fee) — org-facing accounting only.
    if (md.platform_fee_cents) {
      await supabase.from('platform_revenue').upsert({
        org_id:             md.org_id,
        pool_id:            md.pool_id || null,
        payment_intent_id:  intent.id,
        gross_amount_cents: intent.amount,
        platform_fee_cents: parseInt(md.platform_fee_cents),
        stripe_fee_cents:   parseInt(md.stripe_fee_cents || '0'),
        net_to_org_cents:   parseInt(md.net_to_org_cents),
        transaction_type:   md.transaction_type || 'pool',
      }, { onConflict: 'payment_intent_id' })
    }
  }

  // ── Recurring billing: each successful monthly invoice ──
  if (event.type === 'invoice.payment_succeeded') {
    const invoice = event.data.object as Stripe.Invoice
    const subId   = (invoice as any).subscription || (invoice as any).parent?.subscription_details?.subscription
    if (!subId) return NextResponse.json({ received: true })

    const { data: rd } = await supabase.from('recurring_donors').select('*').eq('stripe_subscription_id', subId).maybeSingle()
    if (!rd) return NextResponse.json({ received: true })

    // Idempotency — one donation row per invoice
    const piId = (invoice as any).payment_intent || invoice.id
    const { data: exists } = await supabase.from('donations').select('id').eq('stripe_payment_intent_id', piId).maybeSingle()
    if (exists) return NextResponse.json({ received: true })

    const principal = (rd.amount_cents || 0) / 100
    const tip       = (rd.tip_amount_cents || 0) / 100

    // NOTE: cancel_token lives on recurring_donors (it's UNIQUE on donations), so we
    // link the per-charge rows by stripe_subscription_id instead.
    await supabase.from('donations').insert({
      org_id:                   rd.org_id,
      donor_name:               rd.donor_name,
      donor_email:              rd.donor_email,
      donor_phone:              rd.donor_phone,
      amount:                   principal,
      tip_amount:               tip,
      net_to_org:               principal,
      anonymous:                rd.anonymous,
      is_recurring:             true,
      stripe_subscription_id:   subId,
      stripe_customer_id:       rd.stripe_customer_id,
      stripe_payment_intent_id: piId,
      status:                   'paid',
    })

    const nextBilling = new Date()
    nextBilling.setDate(nextBilling.getDate() + 30)
    await supabase.from('recurring_donors').update({
      total_given_cents: (rd.total_given_cents || 0) + (rd.total_amount_cents || 0),
      next_billing_date: nextBilling.toISOString(),
      status:            'active',
    }).eq('id', rd.id)

    const { data: org } = await supabase.from('orgs').select('name, fundraising_raised').eq('id', rd.org_id).single()
    if (org) {
      await supabase.from('orgs').update({ fundraising_raised: (org.fundraising_raised || 0) + principal }).eq('id', rd.org_id)
    }

    // Receipt with a cancel link
    await fetch(`${process.env.NEXT_PUBLIC_APP_URL}/api/email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'monthly_receipt',
        to:   rd.donor_email,
        data: { amount: principal, orgName: org?.name, next_billing_date: nextBilling.toISOString(), cancel_token: rd.cancel_token },
      }),
    }).catch(() => {})
  }

  // ── Subscription ended (cancelled at Stripe or via our cancel route) ──
  if (event.type === 'customer.subscription.deleted') {
    const sub = event.data.object as Stripe.Subscription
    await supabase.from('recurring_donors')
      .update({ status: 'cancelled', cancelled_at: new Date().toISOString() })
      .eq('stripe_subscription_id', sub.id)
  }

  if (event.type === 'checkout.session.completed') {
    // Fallback: also handle at checkout level
    const session = event.data.object as Stripe.Checkout.Session
    console.log('Checkout completed:', session.id)
  }

  return NextResponse.json({ received: true })
}