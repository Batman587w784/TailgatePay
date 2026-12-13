// lib/auth/roles.ts
// Server-side role helpers. The roles model:
//   superadmin — users.role = 'superadmin' (Sean) → /admin
//   owner      — orgs.owner_id = auth user (full org control)
//   admin      — org_members.role = 'admin' (scoped to assigned budgets/fundraisers)
//   member/distributor — org_members.role = 'member' | 'distributor' (no money access)

import { createClient as createServerClient } from '@/lib/supabase/server'
import { createClient as createAdminClient } from '@supabase/supabase-js'
import { redirect } from 'next/navigation'
import type { User } from '@supabase/supabase-js'

export function adminClient() {
  return createAdminClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
}

// Returns the signed-in user only if they are a platform superadmin, else null.
// Use in API route handlers: `if (!await getSuperadminUser()) return 403`.
export async function getSuperadminUser(): Promise<User | null> {
  const server = await createServerClient()
  const { data: { user } } = await server.auth.getUser()
  if (!user) return null
  const admin = adminClient()
  const { data: u } = await admin.from('users').select('role').eq('id', user.id).maybeSingle()
  return u?.role === 'superadmin' ? user : null
}

// Server-component / page guard: redirects non-superadmins (default → /dashboard)
// instead of dead-ending. Returns the user so the page can use it.
export async function requireSuperadmin(redirectTo = '/dashboard'): Promise<User> {
  const user = await getSuperadminUser()
  if (!user) redirect(redirectTo)
  return user
}
