// lib/auth/verify.ts
// Server-side auth + org-access checks for mutation routes.
// Helpers THROW a Response on failure; in route handlers, catch with:
//   catch (e) { if (e instanceof Response) return e; ... }

import { createClient } from '@/lib/supabase/server'

export async function requireAuth() {
  const supabase = await createClient()
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) {
    throw new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { 'content-type': 'application/json' } })
  }
  return user
}

export async function requireOrgAccess(userId: string, orgId: string) {
  const supabase = await createClient()

  const { data: org } = await supabase
    .from('orgs')
    .select('id, owner_id, stripe_account_id')
    .eq('id', orgId)
    .single()

  if (!org) throw new Response(JSON.stringify({ error: 'Org not found' }), { status: 404, headers: { 'content-type': 'application/json' } })
  if (org.owner_id === userId) return { org, role: 'owner' as const }

  const { data: member } = await supabase
    .from('org_members')
    .select('role, status')
    .eq('org_id', orgId)
    .eq('user_id', userId)
    .eq('status', 'active')
    .single()

  if (!member || !['org_admin'].includes(member.role)) {
    throw new Response(JSON.stringify({ error: 'Forbidden' }), { status: 403, headers: { 'content-type': 'application/json' } })
  }

  return { org, role: member.role }
}
