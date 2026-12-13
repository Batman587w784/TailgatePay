// app/api/stripe/balance/route.ts
// GET an org's Stripe Connect balance (available + pending).
// Used by the dashboard home and budget pages to show real money — never hardcoded.

import { NextRequest, NextResponse } from 'next/server'
import Stripe from 'stripe'
import { createClient } from '@supabase/supabase-js'
import { requireAuth, requireOrgAccess } from '@/lib/auth/verify'

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!)

export async function GET(req: NextRequest) {
  try {
    const orgId = req.nextUrl.searchParams.get('org_id')
    if (!orgId) {
      return NextResponse.json({ error: 'org_id is required' }, { status: 400 })
    }

    const user = await requireAuth()
    await requireOrgAccess(user.id, orgId)

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    )

    const { data: org, error } = await supabase
      .from('orgs')
      .select('stripe_account_id')
      .eq('id', orgId)
      .single()

    if (error || !org) {
      return NextResponse.json({ error: 'Org not found' }, { status: 404 })
    }

    // No Connect account yet — nothing to collect into.
    if (!org.stripe_account_id) {
      return NextResponse.json({ available: 0, pending: 0, connected: false, currency: 'usd' })
    }

    // The connected account is passed as a request option, not a param
    const balance = await stripe.balance.retrieve({}, { stripeAccount: org.stripe_account_id })

    // Stripe returns amounts in cents, one entry per currency.
    const available = (balance.available[0]?.amount ?? 0) / 100
    const pending   = (balance.pending[0]?.amount ?? 0) / 100
    const currency  = balance.available[0]?.currency ?? 'usd'

    return NextResponse.json({ available, pending, connected: true, currency })
  } catch (err: any) {
    if (err instanceof Response) return err
    console.error('[balance] error:', err)
    return NextResponse.json({ error: 'Something went wrong' }, { status: 500 })
  }
}
