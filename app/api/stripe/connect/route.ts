// app/api/stripe/connect/route.ts
// Creates a Stripe Express account for the org and returns the onboarding URL

import { NextRequest, NextResponse } from 'next/server'
import Stripe from 'stripe'
import { createClient } from '@supabase/supabase-js'

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!)

export async function POST(req: NextRequest) {
  try {
    const { orgId } = await req.json()
    if (!orgId) return NextResponse.json({ error: 'Missing orgId' }, { status: 400 })

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    )

    // Check if org already has a Stripe account
    const { data: org } = await supabase
      .from('orgs')
      .select('stripe_account_id, name, slug')
      .eq('id', orgId)
      .single()

    if (!org) return NextResponse.json({ error: 'Org not found' }, { status: 404 })

    let accountId = org.stripe_account_id

    // Create a new Express account if they don't have one
    if (!accountId) {
      const account = await stripe.accounts.create({
        type: 'express',
        capabilities: {
          card_payments: { requested: true },
          transfers: { requested: true },
        },
        metadata: { org_id: orgId, org_slug: org.slug },
      })
      accountId = account.id

      // Save to org
      await supabase
        .from('orgs')
        .update({ stripe_account_id: accountId })
        .eq('id', orgId)
    }

    // Create an account link for onboarding
    const accountLink = await stripe.accountLinks.create({
      account: accountId,
      refresh_url: `${process.env.NEXT_PUBLIC_APP_URL}/dashboard/settings?stripe=refresh`,
      return_url:  `${process.env.NEXT_PUBLIC_APP_URL}/dashboard/settings?stripe=success`,
      type: 'account_onboarding',
    })

    return NextResponse.json({ url: accountLink.url })
  } catch (err: any) {
    console.error('Stripe connect error:', err)
    return NextResponse.json({ error: 'Something went wrong' }, { status: 500 })
  }
}