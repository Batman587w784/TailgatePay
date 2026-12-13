// app/api/sms/route.ts
// Twilio SMS — reminders, payment confirmations, invite notifications

import { NextRequest, NextResponse } from 'next/server'
import twilio from 'twilio'
import { createClient } from '@supabase/supabase-js'
import { checkRateLimit, rateLimiters } from '@/lib/ratelimit'
import { trackAndCheckSms } from '@/lib/smsLimit'

const client = twilio(
  process.env.TWILIO_ACCOUNT_SID!,
  process.env.TWILIO_AUTH_TOKEN!
)

const FROM = process.env.TWILIO_PHONE_NUMBER!

export async function POST(req: NextRequest) {
  try {
    const { type, to, data } = await req.json()

    if (!to || !type) {
      return NextResponse.json({ error: 'Missing to or type' }, { status: 400 })
    }

    const rl = await checkRateLimit(rateLimiters.email, `sms:${data?.org_id || to}`)
    if (!rl.allowed) return NextResponse.json({ error: 'Too many messages. Slow down.' }, { status: 429 })

    // Best-effort platform-wide daily SMS volume guard (warn only, never blocks).
    try {
      const svc = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
      const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
      const { data: recent } = await svc.from('text_blasts').select('recipient_count').gte('sent_at', since)
      const total = (recent ?? []).reduce((s, b: any) => s + (Number(b.recipient_count) || 0), 0)
      if (total > 500) console.error(`[sms] Daily SMS volume high: ${total} messages in last 24h`)
    } catch { /* non-fatal */ }

    // SMS usage tracking for org-driven reminders. Per-person manual reminders pass
    // org_id and are tracked here; the auto-nudge cron batch-tracks upfront and passes
    // skipCap so it isn't double-counted. Only ever blocks at the high runaway backstop.
    // Transactional receipts (payment_confirmed etc.) and OTP/auth texts are exempt —
    // they never hit this branch.
    if (type === 'payment_reminder' && data?.org_id && !data?.skipCap) {
      const svc = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
      const track = await trackAndCheckSms(svc, data.org_id, 1)
      if (!track.allowed) return NextResponse.json({ error: track.reason || 'SMS safety limit reached' }, { status: 429 })
    }

    // Normalize phone number
    const phone = to.startsWith('+') ? to : `+1${to.replace(/\D/g, '')}`

    let body = ''

    switch (type) {
      // ── Payment reminder ──────────────────────────────────────
      case 'payment_reminder':
        body = `Hi ${data.name}! 👋 ${data.orgName} is reminding you that "${data.poolName}" payment of $${data.amount} is due ${data.dueDate}. Pay now: ${data.payUrl}`
        break

      // ── Payment confirmed ─────────────────────────────────────
      case 'payment_confirmed':
        body = `${data.orgName || 'Tailgate'}: Payment confirmed! $${Number(data.amount || 0).toFixed(2)} received for ${data.poolName || 'your payment'}. Thanks ${data.name || 'so much'}!`
        break

      // ── Invite link ───────────────────────────────────────────
      case 'invite':
        body = `${data.senderName} invited you to join ${data.orgName} on Tailgate! ${data.inviteUrl}`
        break

      // ── Goal reached ──────────────────────────────────────────
      case 'goal_reached':
        body = `🎉 ${data.orgName} just hit their $${data.goal} fundraising goal! Thanks for being part of it.`
        break

      // ── New pool created (notify members) ─────────────────────
      case 'new_pool':
        body = `${data.orgName} created a new payment pool: "${data.poolName}" — $${data.amount} due ${data.dueDate}. Pay here: ${data.payUrl}`
        break

      // ── Distributor share reminder ─────────────────────────────
      case 'distributor_reminder':
        body = `Hey ${data.name}! Your ${data.orgName} fundraising link has ${data.daysLeft} days left. Share it to help reach the goal: ${data.shareUrl}`
        break

      // ── Member join request (to owner) ─────────────────────────
      case 'member_request':
        body = `${data.name} wants to join ${data.orgName}. Approve: ${data.url}`
        break

      // ── Member approved (to the new member) ────────────────────
      case 'member_approved':
        body = `You've been approved to join ${data.orgName}! ${data.url}`
        break

      default:
        return NextResponse.json({ error: 'Unknown type' }, { status: 400 })
    }

    const message = await client.messages.create({ body, from: FROM, to: phone })

    return NextResponse.json({ success: true, sid: message.sid })
  } catch (err: any) {
    console.error('SMS error:', err)
    return NextResponse.json({ error: 'Something went wrong' }, { status: 500 })
  }
}