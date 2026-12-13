// app/api/donor/by-token/route.ts
// Loads a recurring donor + their payment history by cancel_token (the token IS the secret).
// Service-role read so recurring_donors can stay private (no public RLS).

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

export async function POST(req: NextRequest) {
  try {
    const { token } = await req.json()
    if (!token) return NextResponse.json({ error: 'token required' }, { status: 400 })

    const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
    const { data: donor } = await supabase
      .from('recurring_donors')
      .select('*, orgs(name, slug)')
      .eq('cancel_token', token)
      .maybeSingle()
    if (!donor) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    const { data: payments } = await supabase
      .from('donations')
      .select('amount, tip_amount, created_at')
      .eq('stripe_subscription_id', donor.stripe_subscription_id)
      .order('created_at', { ascending: false })

    const org = (donor as any).orgs || {}
    return NextResponse.json({
      donor: {
        org_name:          org.name || 'this organization',
        org_slug:          org.slug || '',
        donor_name:        donor.donor_name,
        amount:            (Number(donor.amount_cents) || 0) / 100,
        total_given:       (Number(donor.total_given_cents) || 0) / 100,
        status:            donor.status,
        started_at:        donor.started_at,
        next_billing_date: donor.next_billing_date,
        cancelled_at:      donor.cancelled_at,
        cancel_token:      donor.cancel_token,
      },
      payments: (payments ?? []).map(p => ({ amount: Number(p.amount) || 0, date: p.created_at })),
    })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
