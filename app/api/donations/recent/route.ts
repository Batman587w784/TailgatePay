// app/api/donations/recent/route.ts
// Public recent-donor list for an org's support page (social proof).
// Service role → donor PII stays locked down via RLS; this returns ONLY a display
// name (or "Anonymous"), amount, note, and time — never email/phone.

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

export async function GET(req: NextRequest) {
  const orgId = new URL(req.url).searchParams.get('org_id')
  if (!orgId) return NextResponse.json({ donors: [], count: 0 })
  try {
    const svc = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
    const { data, count } = await svc
      .from('donations')
      .select('donor_name, amount, anonymous, note, created_at', { count: 'exact' })
      .eq('org_id', orgId)
      .eq('status', 'paid')
      .order('created_at', { ascending: false })
      .limit(40)
    const donors = (data || []).map((d: any) => ({
      name: d.anonymous ? 'Anonymous' : (d.donor_name || 'Anonymous'),
      amount: Number(d.amount) || 0,
      note: d.note || null,
      created_at: d.created_at,
    }))
    return NextResponse.json({ donors, count: count ?? donors.length })
  } catch {
    return NextResponse.json({ donors: [], count: 0 })
  }
}
