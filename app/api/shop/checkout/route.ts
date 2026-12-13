// app/api/shop/checkout/route.ts
// Public product checkout → Stripe PaymentIntent (inline Payment Element).
// Payer pays item subtotal + card processing fee. Org cut 15%, platform 25% (recorded).

import { NextRequest, NextResponse } from 'next/server'
import Stripe from 'stripe'
import { createClient } from '@supabase/supabase-js'
import { captureError } from '@/lib/sentry'
import { checkRateLimit, rateLimiters, clientIp } from '@/lib/ratelimit'
import { emailSchema, firstError } from '@/lib/validators'

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!)
const cardFeeCents = (cents: number) => Math.round(cents * 0.029 + 30)

export async function POST(req: NextRequest) {
  try {
    const rl = await checkRateLimit(rateLimiters.payment, `shop:${clientIp(req)}`)
    if (!rl.allowed) return NextResponse.json({ error: `Too many attempts. Try again in ${rl.retryAfter}s.` }, { status: 429 })

    const { org_id, product_id, variant_name, buyer_name, buyer_email, shipping_address, quantity } = await req.json()
    if (!org_id || !product_id) return NextResponse.json({ error: 'org_id and product_id required' }, { status: 400 })
    if (buyer_email) {
      const er = emailSchema.safeParse(buyer_email)
      if (!er.success) return NextResponse.json({ error: firstError(er.error, 'Invalid email') }, { status: 400 })
    }

    const qty = Math.max(1, Math.min(10, Math.round(Number(quantity) || 1)))

    const svc = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
    const { data: org } = await svc.from('orgs').select('id, name, stripe_account_id').eq('id', org_id).single()
    if (!org) return NextResponse.json({ error: 'Org not found' }, { status: 404 })
    const { data: product } = await svc.from('shop_products').select('*').eq('id', product_id).eq('org_id', org_id).single()
    if (!product || product.is_active === false) return NextResponse.json({ error: 'Product unavailable' }, { status: 404 })

    const unit = Number(product.price) || 0
    const subtotal = unit * qty
    if (subtotal <= 0) return NextResponse.json({ error: 'Invalid amount' }, { status: 400 })

    const subtotalCents = Math.round(subtotal * 100)
    const feeCents = cardFeeCents(subtotalCents)
    const totalCents = subtotalCents + feeCents

    const orgCut = +(subtotal * 0.15).toFixed(2)
    const platformCut = +(subtotal * 0.25).toFixed(2)

    const intent = await stripe.paymentIntents.create({
      amount: totalCents,
      currency: 'usd',
      automatic_payment_methods: { enabled: true },
      ...(org.stripe_account_id ? { transfer_data: { destination: org.stripe_account_id } } : {}),
      metadata: {
        type: 'shop', org_id, product_id, quantity: String(qty),
        variant_name: variant_name || '', buyer_name: buyer_name || '', buyer_email: buyer_email || '',
        org_cut: String(orgCut), platform_cut: String(platformCut),
      },
    })

    // Record the order (idempotency handled best-effort by the unique PI on reconcile).
    await svc.from('shop_orders').insert({
      org_id, product_id, buyer_name: buyer_name || null, buyer_email: buyer_email || null,
      quantity: qty, amount: subtotal, variant_name: variant_name || null,
      shipping_address: shipping_address || null, org_cut: orgCut, platform_cut: platformCut,
      status: 'pending', stripe_payment_intent_id: intent.id,
    })

    return NextResponse.json({
      clientSecret: intent.client_secret,
      amount: subtotal,
      fee: feeCents / 100,
      total: totalCents / 100,
    })
  } catch (err: any) {
    captureError(err)
    console.error('[shop-checkout] error:', err)
    return NextResponse.json({ error: 'Unable to start checkout. Please try again.' }, { status: 500 })
  }
}
