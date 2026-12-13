// lib/auth/session.ts
// Resolves which org + role a logged-in user has. Owner first (orgs.owner_id),
// then org_members (linked by user_id). This replaces the old "owner_id only"
// lookup so invited admins/members resolve correctly instead of bouncing to /start.

import { createClient } from '@/lib/supabase/server'

export type OrgRole = 'owner' | 'org_admin' | 'member' | 'pending' | null

export type OrgSession = {
  org: any
  member: any | null
  role: OrgRole
  isOwner: boolean
  budgetIds: string[] | 'all'
}

export async function getOrgSession(userId: string): Promise<OrgSession | null> {
  const supabase = await createClient()

  // Owner → full access
  const { data: ownedOrg } = await supabase
    .from('orgs')
    .select('*')
    .eq('owner_id', userId)
    .maybeSingle()

  if (ownedOrg) {
    return { org: ownedOrg, member: null, role: 'owner', isOwner: true, budgetIds: 'all' }
  }

  // Otherwise resolve membership (active or pending)
  const { data: membership } = await supabase
    .from('org_members')
    .select('*, orgs(*)')
    .eq('user_id', userId)
    .in('status', ['active', 'pending'])
    .maybeSingle()

  if (!membership) return null

  const isPending = membership.status === 'pending'
  const role: OrgRole = isPending ? 'pending' : membership.role

  // Owners see all budgets. An "Organization Admin (all)" sees all too; otherwise
  // org_admins/members see only the budget accounts assigned to them.
  const budgetIds = membership.all_budgets ? 'all' : await getBudgetIds(supabase, membership.id)

  return {
    org: membership.orgs,
    member: membership,
    role,
    isOwner: false,
    budgetIds,
  }
}

async function getBudgetIds(supabase: any, memberId: string): Promise<string[]> {
  // budget_account_admins columns are (account_id, member_id) in this codebase.
  const { data } = await supabase
    .from('budget_account_admins')
    .select('account_id')
    .eq('member_id', memberId)
  return data?.map((r: any) => r.account_id) ?? []
}
