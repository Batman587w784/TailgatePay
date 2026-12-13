// app/api/card-service/stats/route.ts
// Proxy card-program stats from tailgatecards.com. Returns zeroed mock data
// until CARD_SERVICE_URL is configured.

import { NextRequest, NextResponse } from 'next/server'
import axios from 'axios'
import { createClient } from '@supabase/supabase-js'

const MOCK = { cards_sold: 0, active_cardholders: 0, revenue: 0, top_distributors: [] as any[] }

export async function GET(req: NextRequest) {
  try {
    const orgId = req.nextUrl.searchParams.get('org_id')
    if (!orgId) return NextResponse.json({ error: 'org_id required' }, { status: 400 })

    const base = process.env.CARD_SERVICE_URL
    if (!base) return NextResponse.json(MOCK)

    const svc = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
    const { data: org } = await svc.from('orgs').select('card_service_org_id').eq('id', orgId).single()
    if (!org?.card_service_org_id) return NextResponse.json(MOCK)

    try {
      const resp = await axios.get(`${base}/api/orgs/${org.card_service_org_id}/stats`, {
        headers: process.env.CARD_SERVICE_SECRET ? { 'x-card-service-secret': process.env.CARD_SERVICE_SECRET } : {},
      })
      const d = resp.data || {}
      return NextResponse.json({
        cards_sold: d.cards_sold ?? 0,
        active_cardholders: d.active_cardholders ?? 0,
        revenue: d.revenue ?? 0,
        top_distributors: d.top_distributors ?? [],
      })
    } catch {
      return NextResponse.json(MOCK)
    }
  } catch (err: any) {
    console.error('[card-stats] error:', err)
    return NextResponse.json(MOCK)
  }
}
