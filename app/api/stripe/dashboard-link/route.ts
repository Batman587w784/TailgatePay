// app/api/stripe/dashboard-link/route.ts
// Returns a one-time Stripe Express dashboard login link so an org can manage
// payouts/withdrawals directly in Stripe. Owner/admin only.

import { NextRequest, NextResponse } from 'next/server'
import Stripe from 'stripe'
import { createClient } from '@supabase/supabase-js'
import { requireAuth, requireOrgAccess } from '@/lib/auth/verify'

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!)

export async function POST(req: NextRequest) {
  try {
    const { org_id } = await req.json()
    if (!org_id) return NextResponse.json({ error: 'org_id is required' }, { status: 400 })

    const user = await requireAuth()
    await requireOrgAccess(user.id, org_id)

    const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
    const { data: org } = await supabase.from('orgs').select('stripe_account_id').eq('id', org_id).single()
    if (!org?.stripe_account_id) {
      return NextResponse.json({ error: 'Finish connecting Stripe in Settings first.', needsConnect: true }, { status: 400 })
    }

    const link = await stripe.accounts.createLoginLink(org.stripe_account_id)
    return NextResponse.json({ url: link.url })
  } catch (err: any) {
    if (err instanceof Response) return err
    console.error('[dashboard-link] error:', err)
    return NextResponse.json({ error: 'Could not open your Stripe dashboard. Make sure Stripe is fully set up.' }, { status: 500 })
  }
}
