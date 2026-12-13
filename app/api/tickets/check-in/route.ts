// app/api/tickets/check-in/route.ts
// Door check-in (and undo within 15 min). Auth + org access required.

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { requireAuth, requireOrgAccess } from '@/lib/auth/verify'

export async function POST(req: NextRequest) {
  try {
    const { ticket_id, org_id, undo } = await req.json()
    if (!ticket_id || !org_id) return NextResponse.json({ error: 'ticket_id and org_id required' }, { status: 400 })

    const user = await requireAuth()
    await requireOrgAccess(user.id, org_id)

    const svc = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
    const { data: ticket } = await svc.from('tickets').select('id, org_id, status, checked_in_at, ticket_number, holder_name').eq('id', ticket_id).single()
    if (!ticket || ticket.org_id !== org_id) return NextResponse.json({ error: 'Ticket not found' }, { status: 404 })

    if (undo) {
      // Only allow undo within 15 minutes of check-in.
      if (!ticket.checked_in_at || (Date.now() - new Date(ticket.checked_in_at).getTime()) > 15 * 60 * 1000) {
        return NextResponse.json({ error: 'Undo window has passed' }, { status: 400 })
      }
      await svc.from('tickets').update({ status: 'valid', checked_in_at: null }).eq('id', ticket_id)
      return NextResponse.json({ success: true, ticket_number: ticket.ticket_number, holder_name: ticket.holder_name, status: 'valid' })
    }

    if (ticket.status !== 'valid') return NextResponse.json({ error: 'Ticket already used or invalid' }, { status: 400 })
    await svc.from('tickets').update({ status: 'used', checked_in_at: new Date().toISOString() }).eq('id', ticket_id).eq('status', 'valid')
    return NextResponse.json({ success: true, ticket_number: ticket.ticket_number, holder_name: ticket.holder_name, status: 'used' })
  } catch (err: any) {
    if (err instanceof Response) return err
    console.error('[check-in] error:', err)
    return NextResponse.json({ error: 'Something went wrong' }, { status: 500 })
  }
}
