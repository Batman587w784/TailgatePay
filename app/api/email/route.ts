// app/api/email/route.ts
// Transactional email via Resend (templates in lib/email.ts).
// No-ops gracefully until RESEND_API_KEY is set, so callers never fail.

import { NextRequest, NextResponse } from 'next/server'
import { sendEmail } from '@/lib/email'
import { checkRateLimit, rateLimiters } from '@/lib/ratelimit'

export async function POST(req: NextRequest) {
  try {
    const { type, to, data } = await req.json()
    if (!to || !type) return NextResponse.json({ error: 'type and to required' }, { status: 400 })
    const rlKey = String(data?.org_id || data?.slug || to)
    const rl = await checkRateLimit(rateLimiters.email, `email:${rlKey}`)
    if (!rl.allowed) return NextResponse.json({ error: 'Too many emails. Slow down.' }, { status: 429 })
    const r = await sendEmail(type, to, data || {})
    return NextResponse.json({ ok: true, sent: r.sent })
  } catch (err: any) {
    console.error('[email] error:', err)
    return NextResponse.json({ error: 'Something went wrong' }, { status: 500 })
  }
}
