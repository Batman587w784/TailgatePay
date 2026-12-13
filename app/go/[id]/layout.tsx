// app/go/[id]/layout.tsx — OG metadata for direct pool links (server component).
// The page itself is a client component, so link previews (pool name + cover image) come from here.

import { createClient } from '@supabase/supabase-js'

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const ogUrl = `${process.env.NEXT_PUBLIC_APP_URL}/api/og?pool=${id}`
  let title = 'Pay | Tailgate'
  let description = 'Pay securely on Tailgate'
  try {
    const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)
    const { data } = await sb.from('tailgate_pools').select('name, org_id').eq('id', id).maybeSingle()
    if (data?.name) {
      title = `${data.name} | Tailgate`
      const { data: o } = await sb.from('orgs').select('name').eq('id', data.org_id).maybeSingle()
      if (o?.name) { title = `${data.name} — ${o.name}`; description = `Pay "${data.name}" for ${o.name} on Tailgate` }
    }
  } catch {}
  return {
    title,
    description,
    openGraph: { title, description, images: [{ url: ogUrl, width: 1200, height: 630 }] },
    twitter: { card: 'summary_large_image' as const, title, description, images: [ogUrl] },
  }
}

export default function GoLayout({ children }: { children: React.ReactNode }) {
  return children
}
