// app/api/sms/blast/route.ts
// Send a text blast to a member segment. Owner/admin only, 3 per day.

import { NextRequest, NextResponse } from 'next/server'
import twilio from 'twilio'
import { createClient } from '@supabase/supabase-js'
import { checkRateLimit, rateLimiters } from '@/lib/ratelimit'
import { messageSchema, firstError } from '@/lib/validators'
import { trackAndCheckSms, MAX_PER_BLAST } from '@/lib/smsLimit'

const client = twilio(process.env.TWILIO_ACCOUNT_SID!, process.env.TWILIO_AUTH_TOKEN!)
const FROM = process.env.TWILIO_PHONE_NUMBER!
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY!
const COST_PER_SMS = 0.0079
const norm = (p: string) => (p.startsWith('+') ? p : `+1${p.replace(/\D/g, '')}`)

export async function POST(req: NextRequest) {
  try {
    const { org_id, message, segment = 'all', pool_id } = await req.json()
    if (!org_id || !message?.trim()) return NextResponse.json({ error: 'org_id and message required' }, { status: 400 })
    const msgCheck = messageSchema.safeParse(message)
    if (!msgCheck.success) return NextResponse.json({ error: firstError(msgCheck.error, 'Invalid message') }, { status: 400 })

    // Verify the requester is the owner or an active org_admin.
    const authHeader = req.headers.get('authorization') || ''
    if (!authHeader.startsWith('Bearer ')) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
    const authed = createClient(URL, ANON, { global: { headers: { Authorization: authHeader } } })
    const { data: { user } } = await authed.auth.getUser()
    if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })

    const svc = createClient(URL, SERVICE)
    const { data: org } = await svc.from('orgs').select('id, name, owner_id').eq('id', org_id).single()
    if (!org) return NextResponse.json({ error: 'Org not found' }, { status: 404 })
    let allowed = org.owner_id === user.id
    if (!allowed) {
      const { data: m } = await svc.from('org_members').select('role, status').eq('org_id', org_id).eq('user_id', user.id).maybeSingle()
      allowed = m?.status === 'active' && m?.role === 'org_admin'
    }
    if (!allowed) return NextResponse.json({ error: 'Not authorized' }, { status: 403 })

    // In-memory rate limit (library) — fast reject before the DB count below.
    const blastRl = await checkRateLimit(rateLimiters.blast, `blast:${org_id}`)
    if (!blastRl.allowed) return NextResponse.json({ error: 'Daily blast limit reached (3/day)' }, { status: 429 })

    // Rate limit: 3 blasts / 24h.
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
    const { count } = await svc.from('text_blasts').select('id', { count: 'exact', head: true }).eq('org_id', org_id).gte('sent_at', since)
    if ((count ?? 0) >= 3) return NextResponse.json({ error: 'Daily blast limit reached (3/day)' }, { status: 429 })

    // Resolve recipients by segment.
    let phones: (string | null)[] = []
    if (pool_id) {
      // Per-pool blast: recipients are this pool's contributors, filtered by segment.
      let q = svc.from('pool_contributors').select('phone').eq('pool_id', pool_id).not('phone', 'is', null)
      if (segment === 'unpaid') q = q.eq('status', 'unpaid')
      else if (segment === 'paid') q = q.eq('status', 'paid')
      const { data } = await q
      phones = (data ?? []).map(r => r.phone)
    } else if (segment === 'unpaid') {
      const { data: pools } = await svc.from('tailgate_pools').select('id').eq('org_id', org_id)
      const ids = (pools ?? []).map(p => p.id)
      if (ids.length) {
        const { data } = await svc.from('pool_contributors').select('phone').in('pool_id', ids).eq('status', 'unpaid').not('phone', 'is', null)
        phones = (data ?? []).map(r => r.phone)
      }
    } else if (segment === 'distributors') {
      const { data } = await svc.from('org_members').select('phone').eq('org_id', org_id).eq('status', 'active').not('distributor_link_token', 'is', null).not('phone', 'is', null)
      phones = (data ?? []).map(r => r.phone)
    } else {
      const { data } = await svc.from('org_members').select('phone').eq('org_id', org_id).eq('status', 'active').not('phone', 'is', null)
      phones = (data ?? []).map(r => r.phone)
    }

    const recipients = Array.from(new Set(phones.map(p => (p || '').trim()).filter(Boolean)))
    if (!recipients.length) return NextResponse.json({ sent: 0, failed: 0, cost_estimate: '$0.00' })

    // Per-blast recipient cap (abuse protection), separate from the monthly total.
    if (recipients.length > MAX_PER_BLAST) {
      return NextResponse.json({ error: `A single blast can reach at most ${MAX_PER_BLAST} people (you targeted ${recipients.length}). Narrow your segment and send again.` }, { status: 400 })
    }
    // Track usage; only ever blocked at the high runaway backstop (OTP is exempt).
    const track = await trackAndCheckSms(svc, org_id, recipients.length)
    if (!track.allowed) {
      return NextResponse.json({ error: track.reason || 'SMS safety limit reached', remaining: track.remaining }, { status: 429 })
    }

    const body = `${org.name}: ${message.trim()}`
    let sent = 0, failed = 0
    for (const to of recipients) {
      try { await client.messages.create({ body, from: FROM, to: norm(to) }); sent++ }
      catch { failed++ }
    }

    const cost = recipients.length * COST_PER_SMS
    await svc.from('text_blasts').insert({
      org_id, sent_by: user.id, message: message.trim(), segment,
      recipient_count: recipients.length, delivered_count: sent, failed_count: failed, cost_usd: cost,
    })

    return NextResponse.json({ sent, failed, cost_estimate: `$${cost.toFixed(2)}` })
  } catch (err: any) {
    console.error('blast error:', err)
    return NextResponse.json({ error: 'Something went wrong' }, { status: 500 })
  }
}
