// app/api/stripe/recurring-donation/route.ts
// Creates a monthly donation Subscription (principal + tip) and returns the first
// invoice's client secret so the donor can confirm via the embedded Payment Element.
// TEMPORARY: charges go to Tailgate's platform account (no Connect transfer yet).

import { NextRequest, NextResponse } from 'next/server'
import Stripe from 'stripe'
import { randomUUID } from 'crypto'
import { createClient } from '@supabase/supabase-js'
import { getOrCreateCustomer } from '@/lib/stripe/customer'
import { captureError } from '@/lib/sentry'

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!)

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const orgId      = body.org_id || body.orgId
    const donorName  = body.donor_name  || body.donorName  || 'Anonymous'
    const donorEmail = body.donor_email || body.donorEmail || ''
    const donorPhone = (body.donor_phone || body.donorPhone || '').replace(/\D/g, '').slice(-10)
    const anonymous  = !!body.anonymous
    const note       = (body.note || '').slice(0, 200)
    const amountCents = Math.round(Number(body.amount_cents) || 0)
    const tipPct      = Number(body.tip_pct) || 0

    if (!orgId)             return NextResponse.json({ error: 'org_id is required' }, { status: 400 })
    if (amountCents < 100)  return NextResponse.json({ error: 'Minimum monthly gift is $1' }, { status: 400 })

    const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
    const { data: org } = await supabase.from('orgs').select('id, name').eq('id', orgId).single()
    if (!org) return NextResponse.json({ error: 'Organization not found' }, { status: 404 })

    const tipCents   = Math.round(amountCents * tipPct / 100)
    const totalCents = amountCents + tipCents

    // Reuse the supporter's existing Customer (by email) so monthly + one-time cards live on one record.
    const customer = (await getOrCreateCustomer(stripe, { email: donorEmail, name: donorName !== 'Anonymous' ? donorName : undefined, phone: donorPhone }))
      || await stripe.customers.create({ name: donorName, metadata: { org_id: orgId } })

    const price = await stripe.prices.create({
      unit_amount: totalCents,
      currency:    'usd',
      recurring:   { interval: 'month' },
      product_data: { name: `Monthly donation to ${org.name}` },
    })

    const cancelToken = randomUUID()

    const subscription = await stripe.subscriptions.create({
      customer: customer.id,
      items: [{ price: price.id }],
      payment_behavior: 'default_incomplete',
      payment_settings: { save_default_payment_method: 'on_subscription' },
      expand: ['latest_invoice.payment_intent'],
      metadata: {
        type:                  'recurring_donation',
        org_id:                orgId,
        donor_name:            donorName,
        donor_email:           donorEmail,
        donor_phone:           donorPhone,
        note,
        tip_pct:               String(tipPct),
        tip_amount_cents:      String(tipCents),
        principal_amount_cents: String(amountCents),
        total_amount_cents:    String(totalCents),
        anonymous:             anonymous ? 'true' : 'false',
        cancel_token:          cancelToken,
      },
    })

    const nextBilling = new Date()
    nextBilling.setDate(nextBilling.getDate() + 30)

    await supabase.from('recurring_donors').insert({
      org_id:                 orgId,
      donor_name:             donorName,
      donor_email:            donorEmail,
      donor_phone:            donorPhone || null,
      stripe_customer_id:     customer.id,
      stripe_subscription_id: subscription.id,
      amount_cents:           amountCents,
      tip_pct:                tipPct,
      tip_amount_cents:       tipCents,
      total_amount_cents:     totalCents,
      anonymous,
      cancel_token:           cancelToken,
      status:                 'active',
      total_given_cents:      0,
      next_billing_date:      nextBilling.toISOString(),
    })

    const inv = subscription.latest_invoice as any
    const clientSecret = inv?.payment_intent?.client_secret || inv?.confirmation_secret?.client_secret || null
    if (!clientSecret) return NextResponse.json({ error: 'Could not initialize subscription payment' }, { status: 500 })

    // Saved-card redisplay for the verified owner (one-click re-pay on the monthly Element too).
    let customerSessionClientSecret: string | undefined
    try {
      let verifiedEmail = ''
      const authHeader = req.headers.get('authorization') || ''
      if (authHeader.startsWith('Bearer ')) {
        const authed = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
          global: { headers: { Authorization: authHeader } },
        })
        const { data: { user } } = await authed.auth.getUser()
        verifiedEmail = (user?.email || '').trim().toLowerCase()
      }
      const owner = !!verifiedEmail && verifiedEmail === (donorEmail || '').trim().toLowerCase()
      const cs = await stripe.customerSessions.create({
        customer: customer.id,
        components: {
          payment_element: {
            enabled: true,
            features: {
              payment_method_save: 'enabled',
              payment_method_save_usage: 'off_session',
              payment_method_redisplay: owner ? 'enabled' : 'disabled',
            },
          },
        },
      })
      customerSessionClientSecret = cs.client_secret ?? undefined
    } catch { /* non-fatal — fall back to no saved-card UI */ }

    return NextResponse.json({ clientSecret, customerSessionClientSecret, subscriptionId: subscription.id, cancel_token: cancelToken })
  } catch (err: any) {
    captureError(err)
    console.error('Recurring donation error:', err)
    console.error('[recurring-donation] error:', err)
    return NextResponse.json({ error: 'Something went wrong' }, { status: 500 })
  }
}
