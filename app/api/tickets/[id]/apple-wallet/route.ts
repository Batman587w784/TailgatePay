// app/api/tickets/[id]/apple-wallet/route.ts
// Returns an Apple Wallet .pkpass for a ticket. Until Apple certs are configured
// (APPLE_PASS_CERT_B64), responds 503 { comingSoon: true } so the client can show
// an "Apple Wallet coming soon" tooltip.

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { generateTicketPass } from '@/lib/wallet/apple-pass'

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params

    if (!process.env.APPLE_PASS_CERT_B64) {
      return NextResponse.json({ error: 'Apple Wallet not configured yet', comingSoon: true }, { status: 503 })
    }

    const svc = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
    const { data: t } = await svc
      .from('tickets')
      .select('*, tailgate_pools(name, event_date, event_location), orgs(name)')
      .eq('id', id)
      .single()
    if (!t) return NextResponse.json({ error: 'Ticket not found' }, { status: 404 })

    const pool = (t as any).tailgate_pools || {}
    const org = (t as any).orgs || {}

    const pass = await generateTicketPass({
      ticketNumber: t.ticket_number,
      eventName: pool.name || 'Event',
      eventDate: pool.event_date ? new Date(pool.event_date).toLocaleString() : '',
      eventLocation: pool.event_location || '',
      holderName: t.holder_name || '',
      orgName: org.name || 'Tailgate',
      qrData: t.qr_code_data || t.ticket_number,
    })

    const buffer = (pass as any).getAsBuffer()
    return new NextResponse(buffer, {
      headers: {
        'Content-Type': 'application/vnd.apple.pkpass',
        'Content-Disposition': `attachment; filename="${t.ticket_number}.pkpass"`,
      },
    })
  } catch (err: any) {
    console.error('[apple-wallet] error:', err)
    return NextResponse.json({ error: 'Something went wrong' }, { status: 500 })
  }
}
