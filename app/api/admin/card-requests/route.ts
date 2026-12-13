// app/api/admin/card-requests/route.ts
// Superadmin-only. GET lists open card requests. POST activates a request by
// assigning a full card_buy_link and flipping the org to card_status='active'.

import { NextRequest, NextResponse } from 'next/server'
import { getSuperadminUser, adminClient } from '@/lib/auth/roles'

export async function GET() {
  const su = await getSuperadminUser()
  if (!su) return NextResponse.json({ error: 'Not authorized' }, { status: 403 })
  const db = adminClient()
  const { data } = await db.from('card_requests').select('*').eq('status', 'new').order('created_at', { ascending: false })
  return NextResponse.json({ requests: data || [] })
}

export async function POST(req: NextRequest) {
  const su = await getSuperadminUser()
  if (!su) return NextResponse.json({ error: 'Not authorized' }, { status: 403 })
  const { request_id, org_id, card_buy_link } = await req.json()
  if (!org_id || !card_buy_link?.trim()) return NextResponse.json({ error: 'org_id and card_buy_link required' }, { status: 400 })

  const db = adminClient()
  const { error } = await db.from('orgs').update({ card_buy_link: card_buy_link.trim(), card_status: 'active' }).eq('id', org_id)
  if (error) return NextResponse.json({ error: 'Something went wrong' }, { status: 500 })
  if (request_id) await db.from('card_requests').update({ status: 'completed' }).eq('id', request_id)
  return NextResponse.json({ ok: true })
}
