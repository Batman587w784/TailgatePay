// app/api/reminders/route.ts
// Sends SMS reminders to unpaid contributors
// Call this daily via Vercel Cron or any scheduler
// Add to vercel.json: { "crons": [{ "path": "/api/reminders", "schedule": "0 10 * * *" }] }

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { trackAndCheckSms } from '@/lib/smsLimit'

export async function GET(req: NextRequest) {
  // Simple auth check for cron
  const authHeader = req.headers.get('authorization')
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )

  const today    = new Date()
  const in3days  = new Date(today); in3days.setDate(today.getDate() + 3)
  const tomorrow = new Date(today); tomorrow.setDate(today.getDate() + 1)

  // Find pools due in 3 days or tomorrow with unpaid contributors
  const { data: pools } = await supabase
    .from('tailgate_pools')
    .select('id, name, amount_per_person, due_date, org_id, orgs(name, slug)')
    .eq('is_active', true)
    .not('due_date', 'is', null)
    .lte('due_date', in3days.toISOString().split('T')[0])
    .gte('due_date', tomorrow.toISOString().split('T')[0])

  if (!pools?.length) return NextResponse.json({ sent: 0 })

  let sent = 0

  for (const pool of pools) {
    const org = pool.orgs as any

    // Get unpaid contributors with phone numbers
    const { data: unpaid } = await supabase
      .from('pool_contributors')
      .select('id, name, phone, amount_due')
      .eq('pool_id', pool.id)
      .eq('status', 'unpaid')
      .not('phone', 'is', null)

    if (!unpaid?.length) continue

    // Auto-nudges are tracked and only blocked at the high runaway backstop (OTP is
    // exempt). If this batch would cross the backstop, skip the pool — don't send.
    const track = await trackAndCheckSms(supabase, (pool as any).org_id, unpaid.length)
    if (!track.allowed) { console.warn(`reminders: skipping pool ${pool.id} — ${track.reason}`); continue }

    const dueDate  = new Date(pool.due_date!).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    const payUrl   = `${process.env.NEXT_PUBLIC_APP_URL}/pay/${org?.slug}`

    for (const contributor of unpaid) {
      try {
        await fetch(`${process.env.NEXT_PUBLIC_APP_URL}/api/sms`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type: 'payment_reminder',
            to:   contributor.phone,
            data: {
              name:     contributor.name,
              orgName:  org?.name,
              poolName: pool.name,
              amount:   contributor.amount_due || pool.amount_per_person || '?',
              dueDate,
              payUrl,
              skipCap:  true,   // already batch-counted above against the monthly cap
            },
          }),
        })
        sent++
      } catch (e) {
        console.error(`SMS failed for ${contributor.id}:`, e)
      }
    }
  }

  return NextResponse.json({ sent, pools: pools.length })
}