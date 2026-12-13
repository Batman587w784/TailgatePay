// app/api/donor/claim/route.ts
// Called right after a supporter verifies their OTP. Marks their account claimed, stores
// the verified identifier, and merges any invisible (unclaimed) shadow rows that share the
// exact same phone/email into this account. Conservative — exact matches only, all logged.
// History itself is phone/email-keyed on the transaction rows, so deleting a shadow row
// never loses anything.

import { NextRequest, NextResponse } from 'next/server'
import { createClient as createServerClient } from '@/lib/supabase/server'
import { createClient as createAdminClient } from '@supabase/supabase-js'
import { normPhone, normEmail } from '@/lib/accounts'

export async function POST(req: NextRequest) {
  const server = await createServerClient()
  const { data: { user } } = await server.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })

  const body = await req.json().catch(() => ({}))
  const admin = createAdminClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)

  // Prefer the identifiers Supabase verified on the auth user; fall back to the posted ones.
  const phone = normPhone((user as any).phone || body.phone)
  const email = normEmail(user.email || body.email)

  // Merge first: gather invisible shadow rows that share this exact phone/email.
  let merged = 0
  let sawPaymentOrigin = false
  const shadowIds = new Set<string>()
  try {
    if (phone) {
      const { data } = await admin.from('users').select('id, created_via').eq('phone', phone).neq('id', user.id).eq('claimed', false)
      for (const d of data ?? []) { shadowIds.add(d.id); if (d.created_via === 'payment') sawPaymentOrigin = true }
    }
    if (email) {
      const { data } = await admin.from('users').select('id, created_via').ilike('email', email).neq('id', user.id).eq('claimed', false)
      for (const d of data ?? []) { shadowIds.add(d.id); if (d.created_via === 'payment') sawPaymentOrigin = true }
    }
  } catch { /* columns may not exist pre-migration */ }

  const { data: existing } = await admin.from('users').select('id, created_via').eq('id', user.id).maybeSingle()
  const createdVia = existing?.created_via || (sawPaymentOrigin ? 'payment' : 'signup')

  // Upsert this auth user's profile row as claimed.
  try {
    await admin.from('users').upsert({
      id: user.id,
      ...(phone ? { phone } : {}),
      ...(email ? { email } : {}),
      claimed: true,
      created_via: createdVia,
    })
  } catch (e: any) {
    console.warn('[accounts] claim upsert non-fatal:', e?.message)
  }

  for (const id of shadowIds) {
    try { await admin.from('users').delete().eq('id', id); merged++; console.info(`[accounts] merged shadow ${id} into claimed ${user.id}`) } catch { /* ignore */ }
  }

  return NextResponse.json({ ok: true, merged })
}
