// app/api/support/leaderboard/route.ts
// Card-driven distributor leaderboard for the Support page — top members by dollars
// driven (donations attributed to their link + their card-sale earnings). Returns an
// empty list when no one has sold/raised yet so the UI can show a "be the first" state.

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

const CARD_ORG_EARN = 12.5  // org keeps $12.50 of each $25 card

export async function GET(req: NextRequest) {
  try {
    const slug = req.nextUrl.searchParams.get('slug')
    if (!slug) return NextResponse.json({ error: 'slug required' }, { status: 400 })

    const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)

    const { data: org } = await supabase.from('orgs').select('id').eq('slug', slug).single()
    if (!org) return NextResponse.json({ error: 'Org not found' }, { status: 404 })

    const { data: members } = await supabase
      .from('org_members')
      .select('name, distributor_link_token, cards_sold')
      .eq('org_id', org.id)
      .not('distributor_link_token', 'is', null)

    const { data: donations } = await supabase
      .from('donations')
      .select('distributor_token, amount')
      .eq('org_id', org.id)
      .eq('status', 'paid')
      .not('distributor_token', 'is', null)

    const donoByToken: Record<string, number> = {}
    for (const d of donations ?? []) {
      const t = d.distributor_token as string
      donoByToken[t] = (donoByToken[t] || 0) + (Number(d.amount) || 0)
    }

    const leaders = (members ?? [])
      .map(m => {
        const cards = Number(m.cards_sold) || 0
        const raised = (donoByToken[m.distributor_link_token as string] || 0) + cards * CARD_ORG_EARN
        return { name: m.name || 'A supporter', cards, raised }
      })
      .filter(l => l.raised > 0)
      .sort((a, b) => b.raised - a.raised)
      .slice(0, 5)

    return NextResponse.json({ leaders, totalDistributors: (members ?? []).length })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
