// app/api/card-service/sync-org/route.ts
// Register an org with the external discount-card service (tailgatecards.com) and
// store the returned external id. Falls back to a local placeholder id when the
// service isn't configured yet, so the activation link still works.

import { NextRequest, NextResponse } from 'next/server'
import axios from 'axios'
import { createClient } from '@supabase/supabase-js'
import { requireAuth, requireOrgAccess } from '@/lib/auth/verify'

export async function POST(req: NextRequest) {
  try {
    const { org_id } = await req.json()
    if (!org_id) return NextResponse.json({ error: 'org_id required' }, { status: 400 })

    const user = await requireAuth()
    await requireOrgAccess(user.id, org_id)

    const svc = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
    const { data: org } = await svc.from('orgs').select('id, name, slug, cards_area').eq('id', org_id).single()
    if (!org) return NextResponse.json({ error: 'Org not found' }, { status: 404 })

    const base = process.env.CARD_SERVICE_URL
    let cardServiceOrgId = org.id   // fallback: reuse our own id until the service is wired

    if (base) {
      try {
        const resp = await axios.post(`${base}/api/orgs`, {
          org_id: org.id, org_name: org.name, org_slug: org.slug, area: org.cards_area || null,
        }, { headers: process.env.CARD_SERVICE_SECRET ? { 'x-card-service-secret': process.env.CARD_SERVICE_SECRET } : {} })
        cardServiceOrgId = String(resp.data?.id || resp.data?.card_service_org_id || org.id)
      } catch (e) {
        console.error('[card-sync] service call failed:', (e as any)?.message)
      }
    }

    await svc.from('orgs').update({ card_service_org_id: cardServiceOrgId }).eq('id', org_id)
    return NextResponse.json({ success: true, card_service_org_id: cardServiceOrgId })
  } catch (err: any) {
    if (err instanceof Response) return err
    console.error('[card-sync] error:', err)
    return NextResponse.json({ error: 'Something went wrong' }, { status: 500 })
  }
}
