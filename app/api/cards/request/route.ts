// app/api/cards/request/route.ts
// Records interest in a discount-card program for an org (public — supporters can
// nudge an org, and the dashboard logs its own request). Service role → bypasses RLS.

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

export async function POST(req: NextRequest) {
  try {
    const { org_id, contact_email, contact_phone, area } = await req.json()
    if (!org_id) return NextResponse.json({ error: 'org_id required' }, { status: 400 })

    const svc = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
    const { data: org } = await svc.from('orgs').select('name, city, state_abbr').eq('id', org_id).single()

    await svc.from('card_requests').insert({
      org_id,
      org_name: org?.name || null,
      contact_email: contact_email || null,
      contact_phone: contact_phone || null,
      area: area || (org ? [org.city, org.state_abbr].filter(Boolean).join(', ') : null),
      status: 'new',
    })

    return NextResponse.json({ ok: true })
  } catch (err: any) {
    console.error('[card-request] error:', err)
    return NextResponse.json({ error: 'Something went wrong' }, { status: 500 })
  }
}
