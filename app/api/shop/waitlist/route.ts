// app/api/shop/waitlist/route.ts
// Capture an email for the spirit-shop waitlist (service role → bypasses RLS).

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

export async function POST(req: NextRequest) {
  try {
    const { org_id, email } = await req.json()
    if (!org_id || !email?.trim()) return NextResponse.json({ error: 'org_id and email required' }, { status: 400 })
    const svc = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
    await svc.from('shop_waitlist').upsert({ org_id, email: email.trim().toLowerCase() }, { onConflict: 'org_id,email' })
    return NextResponse.json({ ok: true })
  } catch (err: any) {
    console.error('[shop-waitlist] error:', err)
    return NextResponse.json({ error: 'Something went wrong' }, { status: 500 })
  }
}
