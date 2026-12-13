// app/api/donor/summary/route.ts
// The signed-in supporter's full history across every org — matched by PHONE (primary)
// and email (secondary). Re-verifies the session server-side; reads with the service role.
// Returns lifetime total, per-org rollup, a unified recent-transactions list (donations +
// pool payments incl. tickets/concession), active monthly subscriptions, and saved info.

import { NextResponse } from 'next/server'
import { createClient as createServerClient } from '@/lib/supabase/server'
import { createClient as createAdminClient } from '@supabase/supabase-js'

function phoneFmt(ten: string): string {
  return ten.length === 10 ? `(${ten.slice(0, 3)}) ${ten.slice(3, 6)}-${ten.slice(6)}` : ten
}

export async function POST() {
  const server = await createServerClient()
  const { data: { user } } = await server.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })

  const admin = createAdminClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
  const email = (user.email || '').trim().toLowerCase() || null
  const digits = String((user as any).phone || '').replace(/\D/g, '')
  const ten = digits.length >= 10 ? digits.slice(-10) : ''
  const phoneCands = ten ? Array.from(new Set([ten, '1' + ten, '+1' + ten, digits, '+' + digits])) : []

  type Txn = { kind: 'donation' | 'payment'; org_id: string; org_name: string; org_slug: string; logo_url: string | null; amount: number; date: string | null; label: string }
  const txns: Txn[] = []
  let donorName = ''

  // ── Donations (by email and by phone) ──
  const donRows: any[] = []
  if (email) { const { data } = await admin.from('donations').select('org_id, amount, created_at, donor_name, orgs(name, slug, logo_url)').ilike('donor_email', email); donRows.push(...(data ?? [])) }
  if (phoneCands.length) { const { data } = await admin.from('donations').select('org_id, amount, created_at, donor_name, orgs(name, slug, logo_url)').in('donor_phone', phoneCands); donRows.push(...(data ?? [])) }
  const seenDon = new Set<string>()
  for (const d of donRows) {
    const k = `${d.org_id}|${d.created_at}|${d.amount}`
    if (seenDon.has(k)) continue; seenDon.add(k)
    const o = (d as any).orgs || {}
    if (!donorName && d.donor_name) donorName = d.donor_name
    txns.push({ kind: 'donation', org_id: d.org_id, org_name: o.name || 'Organization', org_slug: o.slug || '', logo_url: o.logo_url || null, amount: Number(d.amount) || 0, date: d.created_at, label: 'Donation' })
  }

  // ── Pool payments incl. tickets/concession (by email and by phone) ──
  const payRows: any[] = []
  const paySel = 'amount_paid, paid_at, name, tailgate_pools(name, org_id, orgs(name, slug, logo_url))'
  if (email) { const { data } = await admin.from('pool_contributors').select(paySel).eq('status', 'paid').ilike('email', email); payRows.push(...(data ?? [])) }
  if (phoneCands.length) { const { data } = await admin.from('pool_contributors').select(paySel).eq('status', 'paid').in('phone', phoneCands); payRows.push(...(data ?? [])) }
  const seenPay = new Set<string>()
  for (const p of payRows) {
    const pool = (p as any).tailgate_pools || {}
    const o = pool.orgs || {}
    const k = `${pool.org_id}|${p.paid_at}|${p.amount_paid}|${pool.name}`
    if (seenPay.has(k)) continue; seenPay.add(k)
    if (!donorName && p.name) donorName = p.name
    txns.push({ kind: 'payment', org_id: pool.org_id || '', org_name: o.name || 'Organization', org_slug: o.slug || '', logo_url: o.logo_url || null, amount: Number(p.amount_paid) || 0, date: p.paid_at, label: pool.name || 'Payment' })
  }

  // ── Per-org rollup + lifetime ──
  const byOrg: Record<string, { org_id: string; name: string; slug: string; logo_url: string | null; total: number; count: number; last: string | null }> = {}
  let lifetime = 0
  for (const t of txns) {
    lifetime += t.amount
    if (!byOrg[t.org_id]) byOrg[t.org_id] = { org_id: t.org_id, name: t.org_name, slug: t.org_slug, logo_url: t.logo_url, total: 0, count: 0, last: null }
    byOrg[t.org_id].total += t.amount
    byOrg[t.org_id].count += 1
    if (t.date && (!byOrg[t.org_id].last || t.date > byOrg[t.org_id].last!)) byOrg[t.org_id].last = t.date
  }

  // ── Active monthly subscriptions (by email and by phone) ──
  const subRows: any[] = []
  const subSel = 'org_id, amount_cents, total_given_cents, status, cancel_token, next_billing_date, orgs(name, slug)'
  if (email) { const { data } = await admin.from('recurring_donors').select(subSel).ilike('donor_email', email).eq('status', 'active'); subRows.push(...(data ?? [])) }
  if (phoneCands.length) { try { const { data } = await admin.from('recurring_donors').select(subSel).in('donor_phone', phoneCands).eq('status', 'active'); subRows.push(...(data ?? [])) } catch { /* donor_phone may not exist on recurring */ } }
  const seenSub = new Set<string>()
  const recurring = subRows.filter(s => { if (seenSub.has(s.cancel_token)) return false; seenSub.add(s.cancel_token); return true }).map(s => {
    const o = (s as any).orgs || {}
    return { org_name: o.name || 'Organization', org_slug: o.slug || '', amount: (Number(s.amount_cents) || 0) / 100, total_given: (Number(s.total_given_cents) || 0) / 100, cancel_token: s.cancel_token as string, next_billing_date: s.next_billing_date as string | null }
  })

  txns.sort((a, b) => (b.date || '').localeCompare(a.date || ''))

  return NextResponse.json({
    name: donorName || 'there',
    lifetime,
    orgs: Object.values(byOrg).sort((a, b) => b.total - a.total),
    recurring,
    transactions: txns.slice(0, 50),
    email,
    phone: ten ? phoneFmt(ten) : null,
  })
}
