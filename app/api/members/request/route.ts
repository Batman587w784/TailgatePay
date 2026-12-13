// app/api/members/request/route.ts
// A logged-in user requests to join an org → creates a PENDING org_member and texts the owner.

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { randomUUID } from 'crypto'

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY!
const genToken = () => randomUUID().replace(/-/g, '').slice(0, 16)

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const slug       = body.slug
    const firstName  = (body.first_name || '').trim()
    const lastName   = (body.last_name || '').trim()
    const email      = (body.email || '').trim()
    const joinReason = (body.join_reason || '').slice(0, 100)
    if (!slug || !firstName || !lastName) return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })

    // Verify the caller (their phone-OTP session)
    const authHeader = req.headers.get('authorization') || ''
    if (!authHeader.startsWith('Bearer ')) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
    const authed = createClient(URL, ANON, { global: { headers: { Authorization: authHeader } } })
    const { data: { user } } = await authed.auth.getUser()
    if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })

    const svc = createClient(URL, SERVICE)
    const { data: org } = await svc.from('orgs').select('id, name, slug, owner_id').eq('slug', slug).single()
    if (!org) return NextResponse.json({ error: 'Organization not found' }, { status: 404 })

    // The owner is already "in" — no request needed.
    if (org.owner_id === user.id) return NextResponse.json({ status: 'active' })

    const { data: existing } = await svc.from('org_members').select('id, status').eq('org_id', org.id).eq('user_id', user.id).maybeSingle()
    if (existing?.status === 'active')  return NextResponse.json({ status: 'active' })
    if (existing?.status === 'pending') return NextResponse.json({ status: 'pending_exists' })

    const name = `${firstName} ${lastName}`.trim()
    const token = genToken()
    const fields = {
      name,
      email: email || null,
      phone: user.phone ? `+${String(user.phone).replace(/\D/g, '')}` : null,
      role: 'member',
      status: 'pending',
      join_reason: joinReason || null,
      requested_at: new Date().toISOString(),
      distributor_link_token: token,
    }

    if (existing) {
      await svc.from('org_members').update(fields).eq('id', existing.id)
    } else {
      await svc.from('org_members').insert({ org_id: org.id, user_id: user.id, ...fields })
    }

    // Notify the owner (non-fatal)
    try {
      const { data: owner } = await svc.from('users').select('phone').eq('id', org.owner_id).single()
      if (owner?.phone) {
        await fetch(`${process.env.NEXT_PUBLIC_APP_URL}/api/sms`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'member_request', to: owner.phone, data: { name, orgName: org.name, url: 'tailgatepay.com/dashboard/members' } }),
        })
      }
    } catch { /* SMS is best-effort; owner still sees the request in-app */ }

    return NextResponse.json({ status: 'requested' })
  } catch (err: any) {
    console.error('member request error:', err)
    return NextResponse.json({ error: 'Something went wrong' }, { status: 500 })
  }
}
