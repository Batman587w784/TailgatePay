// app/api/sms/usage/route.ts
// GET ?org_id= → { sent, backstop, remaining } — light SMS usage for the org-side
// "X texts sent this month" line. Informational only; there is no per-org cap.

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { getSmsUsage } from '@/lib/smsLimit'

export async function GET(req: NextRequest) {
  const orgId = req.nextUrl.searchParams.get('org_id')
  if (!orgId) return NextResponse.json({ error: 'org_id required' }, { status: 400 })
  const svc = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
  const usage = await getSmsUsage(svc, orgId)
  return NextResponse.json(usage)
}
