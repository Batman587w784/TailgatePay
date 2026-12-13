// lib/smsLimit.ts
// Light SMS usage tracking + a single high runaway backstop — NOT a per-org cap.
// Every non-auth SMS path (manual blasts, auto-nudge reminders, per-person reminders)
// calls trackAndCheckSms() before sending, which records usage and only ever blocks at
// the high SMS_MONTHLY_BACKSTOP (genuine runaway/abuse). OTP/login texts and
// transactional payment receipts are EXEMPT — they use a separate, non-tracked path.
// Rolling monthly reset: when the stored period start is a past month, usage resets.

type SupabaseLike = any

// Hard runaway backstop (per org, per month). This is a code constant, not a per-org
// column — orgs basically never hit it; it just stops a giant accidental/abusive loop.
export const SMS_MONTHLY_BACKSTOP = 5000

// Heavy-sender flag for the admin view — well below the backstop so Sean notices early.
export const SMS_HEAVY_THRESHOLD = 2000

// Per-blast recipient guard (one giant accidental send), separate from the backstop.
export const MAX_PER_BLAST = 500

export interface SmsTrack {
  allowed: boolean
  sent: number        // sent this month (after any reset), before this send
  remaining: number   // texts left before the backstop (clamped ≥ 0)
  reason?: string
}

function currentMonthStartISO(): string {
  const now = new Date()
  // First day of the current month (UTC), formatted YYYY-MM-DD for a DATE column.
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString().slice(0, 10)
}

function isPastMonth(periodStart: string | null): boolean {
  if (!periodStart) return true
  return String(periodStart).slice(0, 10) < currentMonthStartISO()
}

// Track usage and, when under the backstop, increment sms_sent_this_month by `count`.
// Only blocks at the high backstop. Does NOT send anything itself.
export async function trackAndCheckSms(supabase: SupabaseLike, orgId: string, count: number): Promise<SmsTrack> {
  if (!orgId) return { allowed: false, sent: 0, remaining: 0, reason: 'Missing org' }
  if (count <= 0) return { allowed: true, sent: 0, remaining: SMS_MONTHLY_BACKSTOP }

  const { data: org } = await supabase
    .from('orgs')
    .select('sms_sent_this_month, sms_period_start')
    .eq('id', orgId)
    .single()
  if (!org) return { allowed: false, sent: 0, remaining: 0, reason: 'Org not found' }

  let sent = Number(org.sms_sent_this_month ?? 0)

  // Rolling monthly reset.
  if (isPastMonth(org.sms_period_start)) {
    sent = 0
    await supabase.from('orgs').update({ sms_sent_this_month: 0, sms_period_start: currentMonthStartISO() }).eq('id', orgId)
  }

  const remaining = Math.max(0, SMS_MONTHLY_BACKSTOP - sent)
  if (sent + count > SMS_MONTHLY_BACKSTOP) {
    return { allowed: false, sent, remaining, reason: `SMS safety limit reached (${SMS_MONTHLY_BACKSTOP}/month). Contact support if you need more.` }
  }

  await supabase.from('orgs').update({ sms_sent_this_month: sent + count }).eq('id', orgId)
  return { allowed: true, sent, remaining: remaining - count }
}

// Read-only usage for display ("X texts sent this month"). Applies the rolling-reset
// logic in-memory (no write) so the number is accurate even before the next send.
export async function getSmsUsage(supabase: SupabaseLike, orgId: string): Promise<{ sent: number; backstop: number; remaining: number }> {
  if (!orgId) return { sent: 0, backstop: SMS_MONTHLY_BACKSTOP, remaining: SMS_MONTHLY_BACKSTOP }
  const { data: org } = await supabase
    .from('orgs').select('sms_sent_this_month, sms_period_start').eq('id', orgId).single()
  if (!org) return { sent: 0, backstop: SMS_MONTHLY_BACKSTOP, remaining: SMS_MONTHLY_BACKSTOP }
  const sent = isPastMonth(org.sms_period_start) ? 0 : Number(org.sms_sent_this_month ?? 0)
  return { sent, backstop: SMS_MONTHLY_BACKSTOP, remaining: Math.max(0, SMS_MONTHLY_BACKSTOP - sent) }
}
