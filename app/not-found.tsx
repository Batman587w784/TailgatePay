// app/not-found.tsx — branded 404.

import Link from 'next/link'

export default function NotFound() {
  return (
    <div style={{ minHeight: '100vh', background: '#0D1F6E', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, fontFamily: "'DM Sans', system-ui, sans-serif" }}>
      <div style={{ textAlign: 'center', color: '#fff' }}>
        <div style={{ fontSize: 22, fontWeight: 800 }}>Tailgate</div>
        <div style={{ fontSize: 18, fontWeight: 700, marginTop: 20, marginBottom: 8 }}>Page not found</div>
        <div style={{ fontSize: 14, color: 'rgba(255,255,255,0.7)', marginBottom: 22 }}>The page you&apos;re looking for doesn&apos;t exist.</div>
        <Link href="/" style={{ display: 'inline-block', background: '#fff', color: '#0D1F6E', fontWeight: 800, padding: '12px 24px', borderRadius: 10, textDecoration: 'none' }}>Go home →</Link>
      </div>
    </div>
  )
}
