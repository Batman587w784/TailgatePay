// app/api/admin/spend-check/route.ts
// Superadmin-only. Estimates monthly platform spend (Twilio / Resend) so Sean
// has visibility into what services are costing. Read-only.

import { NextResponse } from 'next/server'
import { getSuperadminUser, adminClient } from '@/lib/auth/roles'

const COST_PER_SMS = 0.0079   // Twilio per-segment

export async function GET() {
  try {
    if (!await getSuperadminUser()) return NextResponse.json({ error: 'Not authorized' }, { status: 403 })

    const svc = adminClient()
    const since30 = new Date(Date.now() - 30 * 86400000).toISOString()

    const [blastsRes, emailRes, smsRes] = await Promise.all([
      svc.from('text_blasts').select('recipient_count').gte('sent_at', since30),
      svc.from('donations').select('id', { count: 'exact', head: true }).gte('created_at', since30),
      svc.from('pool_contributors').select('id', { count: 'exact', head: true }).gte('paid_at', since30),
    ])

    const blastRecipients = (blastsRes.data ?? []).reduce((s, b: any) => s + (Number(b.recipient_count) || 0), 0)
    const email_count = emailRes.count ?? 0
    const sms_count = smsRes.count ?? 0   // confirmation texts on paid contributions

    const twilio_est = +((blastRecipients + sms_count) * COST_PER_SMS).toFixed(2)
    const total_est = twilio_est   // Resend transactional is effectively free at this volume

    return NextResponse.json({
      window_days: 30,
      blast_recipients: blastRecipients,
      sms_count,
      email_count,
      twilio_est,
      total_est,
    })
  } catch (err: any) {
    console.error('[spend-check] error:', err)
    return NextResponse.json({ error: 'Something went wrong' }, { status: 500 })
  }
}
