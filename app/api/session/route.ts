// app/api/session/route.ts
// Returns the caller's org + role (server-resolved) so client components like the
// dashboard layout can route correctly without re-implementing role logic.

import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getOrgSession } from '@/lib/auth/session'
import { adminClient } from '@/lib/auth/roles'

export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ session: null })
  const session = await getOrgSession(user.id)
  // Platform role (separate from org role) so the dashboard can show the admin entry point.
  const { data: u } = await adminClient().from('users').select('role').eq('id', user.id).maybeSingle()
  return NextResponse.json({ session, user: { id: user.id, email: user.email }, isSuperadmin: u?.role === 'superadmin' })
}
