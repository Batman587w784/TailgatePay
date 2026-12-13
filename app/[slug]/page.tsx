// app/[slug]/page.tsx
// Org home — Manage is the default tab.

import { redirect } from 'next/navigation'

export default async function OrgRoot({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  redirect(`/${slug}/pay`)
}
