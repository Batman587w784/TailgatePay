// app/api/tickets/[id]/qr/route.ts
// Returns a PNG of a ticket's QR code (used in the confirmation email + detail page).

import { NextResponse } from 'next/server'
import QRCode from 'qrcode'
import { createClient } from '@supabase/supabase-js'

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const svc = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
    const { data: t } = await svc.from('tickets').select('qr_code_data').eq('id', id).single()
    if (!t?.qr_code_data) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    const png = await QRCode.toBuffer(t.qr_code_data, { width: 300, margin: 1, color: { dark: '#0D1F6E', light: '#FFFFFF' } })
    return new NextResponse(png as any, {
      headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' },
    })
  } catch (err: any) {
    console.error('[ticket-qr] error:', err)
    return NextResponse.json({ error: 'Something went wrong' }, { status: 500 })
  }
}
