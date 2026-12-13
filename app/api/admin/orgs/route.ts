// app/api/admin/orgs/route.ts
// Superadmin-only. GET: every org with summary stats. PATCH: edit an org.

import { NextRequest, NextResponse } from 'next/server'
import { getSuperadminUser, adminClient } from '@/lib/auth/roles'

export async function GET() {
  const su = await getSuperadminUser()
  if (!su) return NextResponse.json({ error: 'Not authorized' }, { status: 403 })

  const db = adminClient()
  const [{ data: orgs }, { data: pools }, { data: members }, { data: donations }] = await Promise.all([
    db.from('orgs').select('id, name, slug, org_type, city, state_abbr, is_active, fundraising_raised, fundraising_goal_amount, stripe_account_id, owner_id, created_at, cards_enabled, shop_enabled, card_buy_link, card_buy_slug, card_status, sms_sent_this_month, sms_monthly_cap').order('created_at', { ascending: false }),
    db.from('tailgate_pools').select('org_id, collected_amount'),
    db.from('org_members').select('org_id'),
    db.from('donations').select('org_id, amount'),
  ])

  const poolCount: Record<string, number> = {}
  const collected: Record<string, number> = {}
  for (const p of pools ?? []) { poolCount[p.org_id] = (poolCount[p.org_id] || 0) + 1; collected[p.org_id] = (collected[p.org_id] || 0) + (Number(p.collected_amount) || 0) }
  const memberCount: Record<string, number> = {}
  for (const m of members ?? []) memberCount[m.org_id] = (memberCount[m.org_id] || 0) + 1
  const donated: Record<string, number> = {}
  for (const d of donations ?? []) donated[d.org_id] = (donated[d.org_id] || 0) + (Number(d.amount) || 0)

  const rows = (orgs ?? []).map(o => ({
    ...o,
    stripe_connected: !!o.stripe_account_id,
    pools: poolCount[o.id] || 0,
    members: memberCount[o.id] || 0,
    collected: collected[o.id] || 0,
    donated: donated[o.id] || 0,
  }))

  return NextResponse.json({ orgs: rows })
}

export async function PATCH(req: NextRequest) {
  const su = await getSuperadminUser()
  if (!su) return NextResponse.json({ error: 'Not authorized' }, { status: 403 })

  const { id, name, is_active, fundraising_goal_amount, card_buy_link, card_buy_slug, card_status } = await req.json()
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 })

  const update: Record<string, any> = {}
  if (typeof name === 'string') update.name = name
  if (typeof is_active === 'boolean') update.is_active = is_active
  if (fundraising_goal_amount !== undefined) update.fundraising_goal_amount = fundraising_goal_amount === null ? null : Number(fundraising_goal_amount)
  if (card_buy_link !== undefined) update.card_buy_link = card_buy_link || null
  if (typeof card_buy_slug === 'string') update.card_buy_slug = card_buy_slug || null
  if (typeof card_status === 'string') update.card_status = card_status
  if (Object.keys(update).length === 0) return NextResponse.json({ error: 'No fields' }, { status: 400 })

  const db = adminClient()
  const { error } = await db.from('orgs').update(update).eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
