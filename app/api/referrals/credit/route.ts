// app/api/referrals/credit/route.ts
// Credits the REFERRING org 20% of each sale a referred org makes (t-shirts, discount
// cards, etc.) during the referred org's first 60 days, capped at $5,000 total earned.
// Called by the sale/checkout flow with the sale amount.
//
// Body: { referred_org_id, sale_amount_cents?, sale_amount?, source_type?, source_id? }

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY!

const RATE = 0.20                              // 20% revenue share
const CAP_CENTS = 5000 * 100                   // $5,000 total earnings cap per referral relationship... (per referring org)
const WINDOW_MS = 60 * 24 * 60 * 60 * 1000     // first 60 days

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const referred_org_id = body.referred_org_id
    const saleCents = Math.round(Number(body.sale_amount_cents) || (Number(body.sale_amount) || 0) * 100)
    if (!referred_org_id || saleCents <= 0) {
      return NextResponse.json({ error: 'referred_org_id and a positive sale amount are required' }, { status: 400 })
    }

    const svc = createClient(URL, SERVICE)
    const { data: refd } = await svc.from('orgs').select('referred_by_org_id, created_at').eq('id', referred_org_id).single()
    const referring = refd?.referred_by_org_id
    if (!referring) return NextResponse.json({ credited: false, reason: 'no_referrer' })

    // 60-day window from when the referred org joined.
    const windowStart = refd?.created_at ? new Date(refd.created_at) : new Date()
    const windowEnd = new Date(windowStart.getTime() + WINDOW_MS)
    if (Date.now() > windowEnd.getTime()) return NextResponse.json({ credited: false, reason: 'window_closed' })

    // $5,000 cap across everything this referring org has earned (pending + paid).
    const { data: existing } = await svc.from('referral_earnings').select('amount').eq('referring_org_id', referring)
    const earnedCents = (existing ?? []).reduce((s, e) => s + Math.round(Number(e.amount || 0) * 100), 0)
    const remainingCents = CAP_CENTS - earnedCents
    if (remainingCents <= 0) return NextResponse.json({ credited: false, reason: 'cap_reached' })

    // 20% of the sale, but never exceeding the remaining cap.
    const commissionCents = Math.min(Math.round(saleCents * RATE), remainingCents)
    if (commissionCents <= 0) return NextResponse.json({ credited: false, reason: 'cap_reached' })
    const amount = commissionCents / 100

    await svc.from('referral_earnings').insert({
      referring_org_id: referring,
      referred_org_id,
      card_id: body.source_id || body.card_id || null,
      amount,
      status: 'pending',
      window_start: windowStart.toISOString(),
      window_end: windowEnd.toISOString(),
    })

    // Ledger entry on the referring org's balance.
    await svc.from('budget_transactions').insert({
      org_id: referring, amount, note: `Referral earning (20% of ${body.source_type || 'sale'})`,
      source_type: 'referral', source_id: body.source_id || body.card_id || null,
    })

    return NextResponse.json({ credited: true, amount, rate: RATE })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
