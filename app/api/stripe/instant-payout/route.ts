// app/api/stripe/instant-payout/route.ts
// Instant payout to the org's bank via Stripe. Keeps a 2% spread.

import { NextRequest, NextResponse } from 'next/server'
import Stripe from 'stripe'
import { createClient } from '@supabase/supabase-js'
import { captureError } from '@/lib/sentry'
import { checkRateLimit, rateLimiters } from '@/lib/ratelimit'
import { requireAuth, requireOrgAccess } from '@/lib/auth/verify'

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!)

export async function POST(req: NextRequest) {
  try {
    const { org_id, amount_cents } = await req.json()
    const cents = Math.round(Number(amount_cents) || 0)
    if (!org_id || cents < 100) return NextResponse.json({ error: 'Enter an amount of at least $1.00' }, { status: 400 })

    const rl = await checkRateLimit(rateLimiters.payout, `payout:${org_id}`)
    if (!rl.allowed) return NextResponse.json({ error: `Too many payout attempts. Try again in ${rl.retryAfter} seconds.` }, { status: 429 })

    const user = await requireAuth()
    await requireOrgAccess(user.id, org_id)

    const svc = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
    const { data: org } = await svc.from('orgs').select('stripe_account_id').eq('id', org_id).single()
    if (!org?.stripe_account_id) return NextResponse.json({ error: 'Connect a bank account in Settings first' }, { status: 400 })

    const net = Math.floor(cents * 0.98)   // keep 2%
    const fee = cents - net

    const payout = await stripe.payouts.create(
      { amount: net, currency: 'usd', method: 'instant' },
      { stripeAccount: org.stripe_account_id }
    )

    return NextResponse.json({ success: true, net_amount: net / 100, fee: fee / 100, payout_id: payout.id })
  } catch (err: any) {
    if (err instanceof Response) return err
    captureError(err)
    console.error('[instant-payout] error:', err)
    return NextResponse.json({ error: 'Payout failed' }, { status: 500 })
  }
}
