// app/api/tickets/[id]/route.ts
// Public ticket lookup for the holder's ticket page (id is an unguessable UUID).

import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const svc = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
    const { data: t } = await svc
      .from('tickets')
      .select('id, ticket_number, ticket_type, holder_name, qr_code_data, status, checked_in_at, tailgate_pools(name, event_date, event_location), orgs(name, slug, logo_url)')
      .eq('id', id)
      .single()
    if (!t) return NextResponse.json({ error: 'Ticket not found' }, { status: 404 })

    const pool = (t as any).tailgate_pools || {}
    const org = (t as any).orgs || {}
    return NextResponse.json({
      ticket: { id: t.id, ticket_number: t.ticket_number, ticket_type: t.ticket_type, holder_name: t.holder_name, qr_code_data: t.qr_code_data, status: t.status, checked_in_at: t.checked_in_at },
      event: { name: pool.name, event_date: pool.event_date, event_location: pool.event_location },
      org: { name: org.name, slug: org.slug, logo_url: org.logo_url },
    })
  } catch (err: any) {
    console.error('[ticket-get] error:', err)
    return NextResponse.json({ error: 'Something went wrong' }, { status: 500 })
  }
}
