// app/api/card-service/webhook/route.ts
// Receives card activation events from tailgatecards.com.
// Verifies the shared secret, credits the org's fundraising total, attributes the
// sale to a distributor, and fires a referral credit if the org was referred.

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

const ORG_NET = 12.5   // org's cut per $25 card

export async function POST(req: NextRequest) {
  try {
    // Verify the shared secret when configured.
    const secret = req.headers.get('x-card-service-secret')
    if (process.env.CARD_SERVICE_SECRET && secret !== process.env.CARD_SERVICE_SECRET) {
      return NextResponse.json({ error: 'Invalid signature' }, { status: 401 })
    }

    const { event, org_id, card_id, distributor_token, amount } = await req.json()
    if (event !== 'card.activated' || !org_id) {
      return NextResponse.json({ received: true })   // ignore unknown events
    }

    const svc = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)

    const { data: org } = await svc.from('orgs').select('id, fundraising_raised, referred_by_org_id').eq('id', org_id).single()
    if (!org) return NextResponse.json({ error: 'Org not found' }, { status: 404 })

    // 1. Credit the org's fundraising total with its net cut.
    await svc.from('orgs').update({ fundraising_raised: (Number(org.fundraising_raised) || 0) + ORG_NET }).eq('id', org_id)

    // 2. Attribute to the distributor (member) if a token was supplied (best-effort).
    if (distributor_token) {
      try {
        const { data: m } = await svc.from('org_members').select('id, cards_sold').eq('distributor_link_token', distributor_token).maybeSingle()
        if (m) await svc.from('org_members').update({ cards_sold: (Number((m as any).cards_sold) || 0) + 1 }).eq('id', m.id)
      } catch { /* cards_sold column may not exist — non-fatal */ }
    }

    // 3. Referral credit if this org was referred by another.
    if (org.referred_by_org_id) {
      fetch(`${process.env.NEXT_PUBLIC_APP_URL}/api/referrals/credit`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ referred_org_id: org_id, sale_amount: Number(amount) || 25, source_type: 'card', source_id: card_id }),
      }).catch(() => {})
    }

    return NextResponse.json({ received: true })
  } catch (err: any) {
    console.error('[card-webhook] error:', err)
    return NextResponse.json({ error: 'Something went wrong' }, { status: 500 })
  }
}
