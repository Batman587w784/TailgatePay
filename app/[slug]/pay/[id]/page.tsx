'use client'
// app/[slug]/pay/[id]/page.tsx
// Direct link to one pool by slug (or id) — renders the Pay view focused on that pool.

import { use } from 'react'
import { PayView } from '../page'

export default function PayPoolFocus({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = use(params)
  return <PayView slug={slug} focusSlug={id} />
}
