// app/admin/layout.tsx
// Server-side gate for the superadmin console. Runs on every /admin request before
// the page renders — non-superadmins (and logged-out users) are redirected to
// /dashboard, never reaching the page or its data. The page's client-side 403
// handling is a belt-and-suspenders backup.

import { requireSuperadmin } from '@/lib/auth/roles'

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireSuperadmin('/dashboard')
  return <>{children}</>
}
