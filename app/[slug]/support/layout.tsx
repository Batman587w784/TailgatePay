// app/[slug]/support/layout.tsx — OG metadata + page title for the Support tab (server component).

import { createClient } from '@supabase/supabase-js'

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const ogUrl = `${process.env.NEXT_PUBLIC_APP_URL}/api/og?slug=${slug}&type=support`
  let title = 'Support | Tailgate'
  try {
    const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)
    const { data } = await sb.from('orgs').select('name').eq('slug', slug).maybeSingle()
    if (data?.name) title = `${data.name} — Support | Tailgate`
  } catch {}
  return {
    title,
    openGraph: { title, images: [{ url: ogUrl, width: 1200, height: 630 }] },
    twitter: { card: 'summary_large_image' as const, images: [ogUrl] },
  }
}

export default function SupportLayout({ children }: { children: React.ReactNode }) {
  return children
}
