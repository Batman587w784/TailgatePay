// app/api/upload/route.ts
// Server-side image upload to Supabase Storage using the service role (bypasses
// Storage RLS, which was rejecting browser uploads). Verifies the caller owns the org.
// Body: multipart/form-data { file, kind: 'logo' | 'fundraising' }

import { NextRequest, NextResponse } from 'next/server'
import { createClient as createServerClient } from '@/lib/supabase/server'
import { createClient as createAdminClient } from '@supabase/supabase-js'

export async function POST(req: NextRequest) {
  try {
    const server = await createServerClient()
    const { data: { user } } = await server.auth.getUser()
    if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })

    const form = await req.formData()
    const file = form.get('file') as File | null
    const kind = (form.get('kind') as string) || 'logo'
    if (!file) return NextResponse.json({ error: 'No file' }, { status: 400 })
    if (!file.type.startsWith('image/')) return NextResponse.json({ error: 'Images only' }, { status: 400 })
    if (file.size > 5 * 1024 * 1024) return NextResponse.json({ error: 'Max 5MB' }, { status: 400 })

    const admin = createAdminClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)

    // Onboarding: the org doesn't exist yet — just store the logo and return its URL
    // (the client includes it in the org insert). No org lookup / column update.
    if (kind === 'onboarding') {
      const ext = (file.name.split('.').pop() || 'webp').toLowerCase()
      const path = `onboarding/${user.id}/logo-${Date.now()}.${ext}`
      const bytes = Buffer.from(await file.arrayBuffer())
      const { error: upErr } = await admin.storage.from('org-assets').upload(path, bytes, { contentType: file.type, upsert: true })
      if (upErr) return NextResponse.json({ error: upErr.message }, { status: 500 })
      const { data: pub } = admin.storage.from('org-assets').getPublicUrl(path)
      return NextResponse.json({ url: pub.publicUrl })
    }

    const { data: org } = await admin.from('orgs').select('id').eq('owner_id', user.id).single()
    if (!org) return NextResponse.json({ error: 'Org not found' }, { status: 404 })

    const ext   = (file.name.split('.').pop() || 'png').toLowerCase()
    const label = kind === 'fundraising' ? 'fundraising' : 'logo'
    const path  = `${org.id}/${label}-${Date.now()}.${ext}`
    const bytes = Buffer.from(await file.arrayBuffer())

    const { error: upErr } = await admin.storage.from('org-assets').upload(path, bytes, { contentType: file.type, upsert: true })
    if (upErr) return NextResponse.json({ error: upErr.message }, { status: 500 })

    const { data: pub } = admin.storage.from('org-assets').getPublicUrl(path)
    const url = pub.publicUrl

    const column = kind === 'fundraising' ? 'fundraising_profile_image' : 'logo_url'
    await admin.from('orgs').update({ [column]: url }).eq('id', org.id)

    return NextResponse.json({ url })
  } catch (err: any) {
    console.error('Upload error:', err)
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
