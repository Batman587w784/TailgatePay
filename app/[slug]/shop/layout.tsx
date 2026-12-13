// app/[slug]/shop/layout.tsx — OG metadata for the Shop tab (server component).

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const ogUrl = `${process.env.NEXT_PUBLIC_APP_URL}/api/og?slug=${slug}&type=shop`
  return {
    openGraph: { images: [{ url: ogUrl, width: 1200, height: 630 }] },
    twitter: { card: 'summary_large_image' as const, images: [ogUrl] },
  }
}

export default function ShopLayout({ children }: { children: React.ReactNode }) {
  return children
}
