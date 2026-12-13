// app/api/members/approve/route.ts
// Owner/admin approves a pending member → active + ensures a distributor token + texts them.

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { randomUUID } from 'crypto'
import { captureError } from '@/lib/sentry'
import { requireAuth, requireOrgAccess } from '@/lib/auth/verify'

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY!
const genToken = () => randomUUID().replace(/-/g, '').slice(0, 16)

export async function POST(req: NextRequest) {
  try {
    const { member_id } = await req.json()
    if (!member_id) return NextResponse.json({ error: 'member_id required' }, { status: 400 })

    const user = await requireAuth()
    const svc = createClient(URL, SERVICE)
    const { data: member } = await svc
      .from('org_members')
      .select('id, email, phone, distributor_link_token, org_id, orgs(name, slug)')
      .eq('id', member_id).single()
    if (!member) return NextResponse.json({ error: 'Member not found' }, { status: 404 })
    const { role } = await requireOrgAccess(user.id, member.org_id)
    if (role !== 'owner') return NextResponse.json({ error: 'Only the org owner can approve members' }, { status: 403 })

    const token = member.distributor_link_token || genToken()
    await svc.from('org_members').update({ status: 'active', distributor_link_token: token }).eq('id', member_id)

    // Notify the member (non-fatal)
    try {
      const org = member.orgs as any
      if (member.phone && org) {
        await fetch(`${process.env.NEXT_PUBLIC_APP_URL}/api/sms`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'member_approved', to: member.phone, data: { orgName: org.name, url: `tailgatepay.com/${org.slug}/pay` } }),
        })
      }
    } catch { /* best-effort */ }

    // Email the approved member (non-fatal).
    try {
      const org = member.orgs as any
      if (member.email && org) {
        fetch(`${process.env.NEXT_PUBLIC_APP_URL}/api/email`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'member_approved', to: member.email, data: { orgName: org.name, slug: org.slug, token } }),
        }).catch(() => {})
      }
    } catch { /* best-effort */ }

    return NextResponse.json({ success: true, distributor_link_token: token })
  } catch (err: any) {
    if (err instanceof Response) return err
    captureError(err)
    console.error('[member-approve] error:', err)
    return NextResponse.json({ error: 'Something went wrong' }, { status: 500 })
  }
}
