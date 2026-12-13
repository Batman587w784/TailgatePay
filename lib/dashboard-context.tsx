'use client'
// lib/dashboard-context.tsx
// Shares the resolved org session (org, role, budget scope) from the dashboard
// layout down to pages, so pages no longer re-query orgs by owner_id (which broke
// for invited org_admins).

import { createContext, useContext } from 'react'

export interface DashSession {
  org: any
  role: 'owner' | 'org_admin' | 'member' | 'pending' | null
  isOwner: boolean
  budgetIds: string[] | 'all'
  member: any | null
  userId: string | null
  userEmail: string | null
}

export const DashboardContext = createContext<DashSession>({
  org: null, role: null, isOwner: false, budgetIds: 'all', member: null, userId: null, userEmail: null,
})

export const useDashboard = () => useContext(DashboardContext)
