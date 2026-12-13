// app/api/stripe/checkout/route.ts
// Pool payments → Stripe PaymentIntent (inline Payment Element, NO redirect).
// Donations    → Stripe Checkout Session (redirect) until the donate page is migrated (Block B).
// TEMPORARY: charges go to Tailgate's platform account (no Connect transfer yet).
//   TODO: re-add transfer_data { destination: org.stripe_account_id } once the org's
//   Connect account has the `transfers` capability activated in test mode.

import { NextRequest, NextResponse } from 'next/server'
import Stripe from 'stripe'
import { createClient } from '@supabase/supabase-js'
import { getOrCreateCustomer } from '@/lib/stripe/customer'
import { captureError } from '@/lib/sentry'
import { checkRateLimit, rateLimiters, clientIp } from '@/lib/ratelimit'
import { amountSchema, firstError } from '@/lib/validators'

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!)

const cardFeeCents = (cents: number) => Math.round(cents * 0.029 + 30)
const achFeeCents  = (cents: number) => Math.min(Math.round(cents * 0.008), 500)

export async function POST(req: NextRequest) {
  try {
    const ip = clientIp(req)
    const rl = await checkRateLimit(rateLimiters.payment, `pay:${ip}`)
    if (!rl.allowed) return NextResponse.json({ error: `Too many payment attempts. Try again in ${rl.retryAfter} seconds.` }, { status: 429 })

    const body = await req.json()
    const isDonation = !!body.isDonation

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    )

    // A logged-in supporter (email-OTP session) may see their own saved cards.
    // Saved-card REDISPLAY is enabled only when the verified email matches the payer's —
    // otherwise typing someone else's email could expose (and charge) their saved card.
    let verifiedEmail = ''
    const authHeader = req.headers.get('authorization') || ''
    if (authHeader.startsWith('Bearer ')) {
      try {
        const authed = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
          global: { headers: { Authorization: authHeader } },
        })
        const { data: { user } } = await authed.auth.getUser()
        verifiedEmail = (user?.email || '').trim().toLowerCase()
      } catch { /* treat as guest */ }
    }

    // Customer Session powers the Payment Element's "save card" option and, for the
    // verified owner, one-click re-pay with previously saved cards.
    async function customerSessionSecret(customerId: string | undefined, payerEmail: string): Promise<string | undefined> {
      if (!customerId) return undefined
      const owner = !!verifiedEmail && verifiedEmail === (payerEmail || '').trim().toLowerCase()
      const cs = await stripe.customerSessions.create({
        customer: customerId,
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
      return cs.client_secret ?? undefined
    }

    // ───────────────────────── POOL PAYMENT → PaymentIntent ─────────────────────────
    if (!isDonation) {
      const poolId           = body.poolId || body.pool_id
      const contributorName  = body.contributorName  || body.contributor_name  || ''
      const contributorEmail = body.contributorEmail || body.contributor_email || ''
      const contributorPhone = body.contributorPhone || body.contributor_phone || ''
      const method           = body.method || body.paymentMethod || 'card'
      const amount           = body.amount

      if (!poolId) return NextResponse.json({ error: 'pool_id is required' }, { status: 400 })

      const { data: pool } = await supabase
        .from('tailgate_pools')
        .select('*, orgs(id, name, slug, stripe_account_id)')
        .eq('id', poolId)
        .single()
      if (!pool) return NextResponse.json({ error: 'Pool not found' }, { status: 404 })
      const org = pool.orgs as any

      const amountCents = Math.round(parseFloat(amount) * 100)
      const amtCheck = amountSchema.safeParse(amountCents)
      if (!amtCheck.success) {
        return NextResponse.json({ error: firstError(amtCheck.error, 'Invalid amount') }, { status: 400 })
      }
      // Hard ceiling: no single payment over $5,000.
      if (amountCents > 500000) {
        return NextResponse.json({ error: 'Amount exceeds maximum' }, { status: 400 })
      }

      const feeCents = (method === 'ach' || method === 'us_bank_account')
        ? achFeeCents(amountCents)
        : cardFeeCents(amountCents)

      // Link this supporter's email to a reusable Stripe Customer so the card can vault for one-click re-pay.
      const customer = await getOrCreateCustomer(stripe, { email: contributorEmail, name: contributorName, phone: contributorPhone })

      // Payer covers the processing fee ON TOP of the face amount (like GoFundMe).
      // Charge = face + fee; the org still nets the full face amount.
      const paymentIntentParams: Stripe.PaymentIntentCreateParams = {
        amount:   amountCents + feeCents,
        currency: 'usd',
        automatic_payment_methods: { enabled: true },
        customer: customer?.id,
        metadata: {
          type:              'pool',
          pool_id:           poolId,
          org_id:            org?.id || '',
          contributor_name:  contributorName,
          contributor_email: contributorEmail,
          contributor_phone: contributorPhone,
          transaction_type:  'pool',
          face_amount_cents: amountCents.toString(),
          fee_amount_cents:  feeCents.toString(),
        },
        receipt_email: contributorEmail || undefined,
      }

      // Pools take ZERO platform fee. When transferring to the org's Connect account,
      // keep the fee on the platform (application_fee) so it covers Stripe's cut and the
      // org receives the full face amount — payer covered the fee on top.
      if (org?.stripe_account_id) {
        paymentIntentParams.transfer_data = { destination: org.stripe_account_id }
        paymentIntentParams.application_fee_amount = feeCents
      }

      const intent = await stripe.paymentIntents.create(paymentIntentParams)

      return NextResponse.json({
        clientSecret: intent.client_secret,
        customerSessionClientSecret: await customerSessionSecret(customer?.id, contributorEmail),
        amount:       amountCents / 100,
        fee:          feeCents / 100,
      })
    }

    // ───────────────────────── DONATION → PaymentIntent (inline, with tip) ─────────────────────────
    const orgId      = body.orgId
    const donorName  = body.donorName  || body.contributorName  || 'Anonymous'
    const donorEmail = body.donorEmail || body.contributorEmail || ''
    const donorPhone = (body.donorPhone || '').replace(/\D/g, '').slice(-10) // normalized last-10 digits for donor sign-in matching
    const note       = (body.note || '').slice(0, 200)
    const distributorToken = body.distributorToken || ''
    const anonymous  = !!body.anonymous
    const refDonor   = body.refDonor || ''
    const principal  = parseFloat(body.amount)
    const tipPct     = Number(body.tipPct) || 0

    if (!orgId) return NextResponse.json({ error: 'orgId is required' }, { status: 400 })
    if (!principal || principal < 1) return NextResponse.json({ error: 'Minimum donation is $1' }, { status: 400 })

    const { data: org } = await supabase.from('orgs').select('id, name').eq('id', orgId).single()
    if (!org) return NextResponse.json({ error: 'Organization not found' }, { status: 404 })

    const principalCents = Math.round(principal * 100)
    const tipCents       = Math.round(principal * tipPct / 100 * 100)
    const totalCents     = principalCents + tipCents
    // Donor covers the card processing fee on top (like GoFundMe) so the org keeps
    // the full donation. Fee is charged on the donation + tip total.
    const donationFeeCents = cardFeeCents(totalCents)
    const chargeCents      = totalCents + donationFeeCents

    // Link this donor's email to a reusable Stripe Customer so the card can vault for one-click re-pay.
    const donorCustomer = await getOrCreateCustomer(stripe, { email: donorEmail, name: donorName !== 'Anonymous' ? donorName : undefined, phone: donorPhone })

    const intent = await stripe.paymentIntents.create({
      amount:   chargeCents,
      currency: 'usd',
      automatic_payment_methods: { enabled: true },
      customer: donorCustomer?.id,
      metadata: {
        type:             'donation',
        org_id:           orgId,
        donor_name:       donorName,
        donor_email:      donorEmail,
        donor_phone:      donorPhone,
        note,
        tip_amount:       (tipCents / 100).toFixed(2),
        principal_amount: (principalCents / 100).toFixed(2),
        fee_amount:       (donationFeeCents / 100).toFixed(2),
        anonymous:        anonymous ? 'true' : 'false',
        ref_donor:        refDonor,
        distributor_token: distributorToken,
      },
      receipt_email: donorEmail || undefined,
    })

    return NextResponse.json({
      clientSecret: intent.client_secret,
      customerSessionClientSecret: await customerSessionSecret(donorCustomer?.id, donorEmail),
      principal:    principalCents / 100,
      tip:          tipCents / 100,
      fee:          donationFeeCents / 100,
      total:        chargeCents / 100,
    })
  } catch (err: any) {
    captureError(err)
    console.error('[checkout] error:', err)
    return NextResponse.json({ error: 'Unable to start payment. Please try again.' }, { status: 500 })
  }
}
