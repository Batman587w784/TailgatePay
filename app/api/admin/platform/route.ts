// app/api/admin/platform/route.ts
// Superadmin-only platform analytics: revenue, transactions, users.
// GET returns all three datasets. POST { user_id } promotes a user to superadmin.

import { NextRequest, NextResponse } from 'next/server'
import { getSuperadminUser, adminClient } from '@/lib/auth/roles'

export async function GET() {
  const su = await getSuperadminUser()
  if (!su) return NextResponse.json({ error: 'Not authorized' }, { status: 403 })

  const db = adminClient()
  const [{ data: rev }, { data: orgs }, { data: users }] = await Promise.all([
    db.from('platform_revenue').select('org_id, gross_amount_cents, platform_fee_cents, net_to_org_cents, transaction_type, created_at').order('created_at', { ascending: false }).limit(2000),
    db.from('orgs').select('id, name, owner_id, created_at'),
    db.from('users').select('id, first_name, last_name, phone, email, role, created_at').order('created_at', { ascending: false }).limit(500),
  ])

  const orgName: Record<string, string> = Object.fromEntries((orgs ?? []).map(o => [o.id, o.name]))
  const ownerOrg: Record<string, string> = Object.fromEntries((orgs ?? []).map(o => [o.owner_id, o.name]))

  const now = Date.now()
  const monthStart = (() => { const d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0); return d.getTime() })()
  const weekAgo = now - 7 * 86400000
  const rows = rev ?? []

  const feeOf = (r: any) => Number(r.platform_fee_cents) || 0
  const allTime = rows.reduce((s, r) => s + feeOf(r), 0)
  const thisMonth = rows.filter(r => new Date(r.created_at).getTime() >= monthStart).reduce((s, r) => s + feeOf(r), 0)
  const thisWeek = rows.filter(r => new Date(r.created_at).getTime() >= weekAgo).reduce((s, r) => s + feeOf(r), 0)
  const avg = rows.length ? allTime / rows.length : 0

  const byTypeMap: Record<string, { count: number; total: number }> = {}
  for (const r of rows) { const t = r.transaction_type || 'pool'; byTypeMap[t] = byTypeMap[t] || { count: 0, total: 0 }; byTypeMap[t].count++; byTypeMap[t].total += feeOf(r) }
  const byType = Object.entries(byTypeMap).map(([type, v]) => ({ type, count: v.count, total: v.total / 100, pct: allTime ? Math.round((v.total / allTime) * 100) : 0 })).sort((a, b) => b.total - a.total)

  const byOrgMap: Record<string, { revenue: number; count: number }> = {}
  for (const r of rows) { if (!r.org_id) continue; byOrgMap[r.org_id] = byOrgMap[r.org_id] || { revenue: 0, count: 0 }; byOrgMap[r.org_id].revenue += feeOf(r); byOrgMap[r.org_id].count++ }
  const topOrgs = Object.entries(byOrgMap).map(([id, v]) => ({ name: orgName[id] || 'Unknown', revenue: v.revenue / 100, count: v.count })).sort((a, b) => b.revenue - a.revenue).slice(0, 10)

  const transactions = rows.slice(0, 100).map(r => ({
    date: r.created_at, org_name: orgName[r.org_id] || 'Unknown', type: r.transaction_type || 'pool',
    gross: (Number(r.gross_amount_cents) || 0) / 100, fee: feeOf(r) / 100, net: (Number(r.net_to_org_cents) || 0) / 100,
  }))

  const u = users ?? []
  const userStats = {
    total: u.length, totalOrgs: (orgs ?? []).length,
    newWeek: u.filter(x => new Date(x.created_at).getTime() >= weekAgo).length,
    newMonth: u.filter(x => new Date(x.created_at).getTime() >= monthStart).length,
  }
  const recentUsers = u.slice(0, 50).map(x => ({
    id: x.id, name: [x.first_name, x.last_name].filter(Boolean).join(' ') || '—',
    phone: x.phone || '', email: x.email || '', org: ownerOrg[x.id] || '', role: x.role || 'user', created_at: x.created_at,
  }))

  return NextResponse.json({
    revenue: { allTime: allTime / 100, thisMonth: thisMonth / 100, thisWeek: thisWeek / 100, avg: avg / 100, byType, topOrgs },
    transactions,
    users: { stats: userStats, recent: recentUsers },
  })
}

export async function POST(req: NextRequest) {
  const su = await getSuperadminUser()
  if (!su) return NextResponse.json({ error: 'Not authorized' }, { status: 403 })
  const { user_id } = await req.json()
  if (!user_id) return NextResponse.json({ error: 'user_id required' }, { status: 400 })
  const db = adminClient()
  const { error } = await db.from('users').update({ role: 'superadmin' }).eq('id', user_id)
  if (error) return NextResponse.json({ error: 'Something went wrong' }, { status: 500 })
  return NextResponse.json({ ok: true })
}
