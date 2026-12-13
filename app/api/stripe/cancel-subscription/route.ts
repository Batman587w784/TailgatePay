// app/api/stripe/cancel-subscription/route.ts
// Cancels a monthly donation subscription by its cancel_token (no login required).

import { NextRequest, NextResponse } from 'next/server'
import Stripe from 'stripe'
import { createClient } from '@supabase/supabase-js'

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!)

export async function POST(req: NextRequest) {
  try {
    const { cancel_token } = await req.json()
    if (!cancel_token) return NextResponse.json({ error: 'cancel_token required' }, { status: 400 })

    const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
    const { data: donor } = await supabase
      .from('recurring_donors')
      .select('stripe_subscription_id, status')
      .eq('cancel_token', cancel_token)
      .maybeSingle()
    if (!donor) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    if (donor.status === 'cancelled') return NextResponse.json({ success: true, already: true })

    try {
      await stripe.subscriptions.cancel(donor.stripe_subscription_id)
    } catch (e: any) {
      // If Stripe already removed it, still mark cancelled below.
      console.error('Stripe cancel error:', e.message)
    }

    await supabase
      .from('recurring_donors')
      .update({ status: 'cancelled', cancelled_at: new Date().toISOString() })
      .eq('cancel_token', cancel_token)

    return NextResponse.json({ success: true })
  } catch (err: any) {
    console.error('[cancel-subscription] error:', err)
    return NextResponse.json({ error: 'Something went wrong' }, { status: 500 })
  }
}
