// app/api/shop/order/route.ts
// Creates the real Printful order for a paid shop order. Left as a DRAFT in Printful
// so Sean reviews the first orders before they go to production (confirm later /
// add an auto-confirm setting). Idempotent on stripe_payment_intent_id.

import { NextRequest, NextResponse } from 'next/server'
import axios from 'axios'
import { createClient } from '@supabase/supabase-js'

const PRINTFUL_API = 'https://api.printful.com'

export async function POST(req: NextRequest) {
  try {
    const { payment_intent_id } = await req.json()
    if (!payment_intent_id) return NextResponse.json({ error: 'payment_intent_id required' }, { status: 400 })

    const svc = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
    const { data: order } = await svc.from('shop_orders').select('*').eq('stripe_payment_intent_id', payment_intent_id).single()
    if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 })
    if (order.printful_order_id) return NextResponse.json({ ok: true, already: true })

    const key = process.env.PRINTFUL_API_KEY
    if (!key) return NextResponse.json({ ok: true, skipped: 'PRINTFUL_API_KEY not set' })

    const { data: product } = await svc.from('shop_products').select('variants').eq('id', order.product_id).single()
    const variants: any[] = (product?.variants as any[]) || []
    const syncVariantId = variants.find(v => v.size === order.variant_name)?.sync_variant_id || variants[0]?.sync_variant_id
    if (!syncVariantId) return NextResponse.json({ ok: false, error: 'No sync variant for this product' })

    const addr = (order.shipping_address as any) || {}
    const resp = await axios.post(`${PRINTFUL_API}/orders`, {
      // Default: created as a DRAFT (no confirm) so it can be reviewed first.
      recipient: { name: order.buyer_name || 'Customer', address1: addr.street, city: addr.city, state_code: addr.state, zip: addr.zip, country_code: 'US' },
      items: [{ sync_variant_id: Number(syncVariantId), quantity: order.quantity || 1 }],
    }, { headers: { Authorization: `Bearer ${key}` } })

    const pfId = resp.data?.result?.id
    const pfStatus = resp.data?.result?.status || 'draft'
    await svc.from('shop_orders').update({ printful_order_id: String(pfId), status: pfStatus === 'draft' ? 'paid' : pfStatus }).eq('id', order.id)
    return NextResponse.json({ ok: true, printful_order_id: pfId, status: pfStatus })
  } catch (err: any) {
    console.error('[shop-order] error:', err?.response?.data || err?.message)
    return NextResponse.json({ error: 'Something went wrong' }, { status: 500 })
  }
}
