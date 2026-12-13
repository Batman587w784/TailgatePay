// app/api/distributor/stats/route.ts
// Returns a distributor's impact (donations driven by their link) + leaderboard rank.
// Used by the donate page when a link carries ?d=[distributor_link_token].

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

export async function GET(req: NextRequest) {
  try {
    const slug  = req.nextUrl.searchParams.get('slug')
    const token = req.nextUrl.searchParams.get('token')
    if (!slug || !token) return NextResponse.json({ error: 'slug and token required' }, { status: 400 })

    const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)

    const { data: org } = await supabase.from('orgs').select('id, name').eq('slug', slug).single()
    if (!org) return NextResponse.json({ error: 'Org not found' }, { status: 404 })

    // All distributors for this org
    const { data: members } = await supabase
      .from('org_members')
      .select('id, name, distributor_link_token')
      .eq('org_id', org.id)
      .not('distributor_link_token', 'is', null)
    const distributors = members ?? []
    const me = distributors.find(m => m.distributor_link_token === token)
    if (!me) return NextResponse.json({ error: 'Distributor not found' }, { status: 404 })

    // Sum paid donations attributed to each distributor token
    const { data: donations } = await supabase
      .from('donations')
      .select('distributor_token, amount')
      .eq('org_id', org.id)
      .eq('status', 'paid')
      .not('distributor_token', 'is', null)

    const sums: Record<string, number> = {}
    for (const d of donations ?? []) {
      const t = d.distributor_token as string
      sums[t] = (sums[t] || 0) + (Number(d.amount) || 0)
    }

    // Rank distributors by raised (desc)
    const ranked = distributors
      .map(m => ({ token: m.distributor_link_token as string, raised: sums[m.distributor_link_token as string] || 0 }))
      .sort((a, b) => b.raised - a.raised)
    const rank = ranked.findIndex(r => r.token === token) + 1

    return NextResponse.json({
      name:   me.name || 'A supporter',
      raised: sums[token] || 0,
      rank:   rank || distributors.length,
      total:  distributors.length,
    })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
