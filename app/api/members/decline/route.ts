// app/api/members/decline/route.ts
// Owner/admin declines a pending member → status removed.

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { requireAuth, requireOrgAccess } from '@/lib/auth/verify'

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY!

export async function POST(req: NextRequest) {
  try {
    const { member_id } = await req.json()
    if (!member_id) return NextResponse.json({ error: 'member_id required' }, { status: 400 })

    const user = await requireAuth()
    const svc = createClient(URL, SERVICE)
    const { data: member } = await svc.from('org_members').select('org_id').eq('id', member_id).single()
    if (!member) return NextResponse.json({ error: 'Member not found' }, { status: 404 })
    const { role } = await requireOrgAccess(user.id, member.org_id)
    if (role !== 'owner') return NextResponse.json({ error: 'Only the org owner can decline members' }, { status: 403 })

    await svc.from('org_members').update({ status: 'removed' }).eq('id', member_id)
    return NextResponse.json({ success: true })
  } catch (err: any) {
    if (err instanceof Response) return err
    console.error('[member-decline] error:', err)
    return NextResponse.json({ error: 'Something went wrong' }, { status: 500 })
  }
}
