// app/api/admin/sms-requests/route.ts
// Superadmin-only. GET: pending SMS extension requests. POST: approve (+amount, bumps
// the org's monthly cap) or deny.

import { NextRequest, NextResponse } from 'next/server'
import { getSuperadminUser, adminClient } from '@/lib/auth/roles'

export async function GET() {
  const su = await getSuperadminUser()
  if (!su) return NextResponse.json({ error: 'Not authorized' }, { status: 403 })

  const db = adminClient()
  const { data } = await db.from('sms_extension_requests').select('*').eq('status', 'pending').order('created_at', { ascending: true })
  return NextResponse.json({ requests: data ?? [] })
}

export async function POST(req: NextRequest) {
  const su = await getSuperadminUser()
  if (!su) return NextResponse.json({ error: 'Not authorized' }, { status: 403 })

  const { request_id, action, amount } = await req.json()
  if (!request_id || !['approve', 'deny'].includes(action)) {
    return NextResponse.json({ error: 'request_id and action (approve|deny) required' }, { status: 400 })
  }

  const db = adminClient()
  const { data: reqRow } = await db.from('sms_extension_requests').select('id, org_id, requested_amount, status').eq('id', request_id).single()
  if (!reqRow) return NextResponse.json({ error: 'Request not found' }, { status: 404 })
  if (reqRow.status !== 'pending') return NextResponse.json({ error: 'Already resolved' }, { status: 409 })

  if (action === 'deny') {
    await db.from('sms_extension_requests').update({ status: 'denied' }).eq('id', request_id)
    return NextResponse.json({ ok: true })
  }

  // Approve: bump the org's monthly cap by `amount` (default to what they requested).
  const add = Math.max(0, Math.round(Number(amount) || Number(reqRow.requested_amount) || 0))
  const { data: org } = await db.from('orgs').select('sms_monthly_cap').eq('id', reqRow.org_id).single()
  const newCap = (Number(org?.sms_monthly_cap ?? 1000)) + add
  await db.from('orgs').update({ sms_monthly_cap: newCap }).eq('id', reqRow.org_id)
  await db.from('sms_extension_requests').update({ status: 'approved' }).eq('id', request_id)
  return NextResponse.json({ ok: true, new_cap: newCap })
}
