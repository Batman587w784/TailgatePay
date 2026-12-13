// app/api/referrals/route.ts
// GET referral stats for the current owner's org.

import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export async function GET() {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })

    const { data: org } = await supabase.from('orgs').select('id, referral_token').eq('owner_id', user.id).maybeSingle()
    if (!org) return NextResponse.json({ error: 'No org' }, { status: 404 })

    const [{ data: referredOrgs }, { data: earnings }] = await Promise.all([
      supabase.from('orgs').select('id, name, city, state_abbr, created_at').eq('referred_by_org_id', org.id),
      supabase.from('referral_earnings').select('referred_org_id, amount, status').eq('referring_org_id', org.id),
    ])

    const earn = earnings ?? []
    const cards_sold = earn.length
    const total_earned = earn.filter(e => e.status === 'paid').reduce((s, e) => s + Number(e.amount || 0), 0)
    const pending_earned = earn.filter(e => e.status === 'pending').reduce((s, e) => s + Number(e.amount || 0), 0)

    const referrals = (referredOrgs ?? []).map(o => {
      const rows = earn.filter(e => e.referred_org_id === o.id)
      return {
        id: o.id,
        name: o.name,
        location: o.city ? `${o.city}, ${o.state_abbr}` : '',
        joined: o.created_at,
        cards: rows.length,
        earned: rows.reduce((s, e) => s + Number(e.amount || 0), 0),
        status: rows.some(e => e.status === 'paid') ? 'paid' : (rows.length ? 'pending' : 'active'),
      }
    })

    return NextResponse.json({
      referral_token: org.referral_token || null,
      orgs_referred: (referredOrgs ?? []).length,
      cards_sold,
      total_earned,
      pending_earned,
      referrals,
    })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
