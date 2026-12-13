'use client'
// app/dashboard/shop/page.tsx — org admin spirit-shop management.
// Printful integration is Phase 2; this is the activation + setup flow.

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

const Shirt = ({ size = 24, color = '#0D1F6E' }: { size?: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M15 4l6 2v5h-3v8a1 1 0 01-1 1H7a1 1 0 01-1-1v-8H3V6l6-2a3 3 0 006 0z" /></svg>
)

export default function ShopPage() {
  const supabase = createClient()
  const router = useRouter()

  const [org, setOrg] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [activating, setActivating] = useState(false)
  const [products, setProducts] = useState<any[]>([])
  const [toast, setToast] = useState('')

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) { router.push('/start'); return }
      const { data } = await supabase.from('orgs').select('*').eq('owner_id', user.id).single()
      if (data) {
        setOrg(data)
        if (data.shop_enabled) {
          try { const { data: p } = await supabase.from('shop_products').select('*').eq('org_id', data.id); if (p) setProducts(p) } catch { /* table may not exist yet */ }
        }
      }
      setLoading(false)
    })()
  }, [])

  const [generating, setGenerating] = useState(false)

  async function activate() {
    if (!org) return
    setActivating(true)
    await supabase.from('orgs').update({ shop_enabled: true }).eq('id', org.id)
    setOrg({ ...org, shop_enabled: true })
    setActivating(false)
  }
  function showToast(m: string) { setToast(m); setTimeout(() => setToast(''), 3000) }

  async function generate() {
    if (!org) return
    setGenerating(true)
    try {
      const res = await fetch('/api/shop/generate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ org_id: org.id }) })
      const data = await res.json()
      if (!res.ok) { showToast(data.error || 'Could not generate store'); setGenerating(false); return }
      setProducts(data.products || [])
      setOrg({ ...org, shop_enabled: true })
      showToast(data.printful_connected ? 'Store generated!' : 'Store generated (preview — connect Printful to fulfill).')
    } catch { showToast('Could not generate store') }
    setGenerating(false)
  }

  function shareShop() {
    if (!org) return
    navigator.clipboard?.writeText(`tailgatepay.com/${org.slug}/shop`)
    showToast('Shop link copied!')
  }

  async function toggleProduct(id: string, active: boolean) {
    setProducts(ps => ps.map(p => p.id === id ? { ...p, is_active: active } : p))
    try { await supabase.from('shop_products').update({ is_active: active }).eq('id', id) } catch { /* best-effort */ }
  }

  if (loading) return <div style={{ padding: '60px', textAlign: 'center', color: '#94A3B8', fontFamily: "'DM Sans', system-ui, sans-serif" }}>Loading…</div>
  if (!org) return null

  const card: React.CSSProperties = { background: '#fff', border: '1px solid #E8ECF4', borderRadius: 16 }

  return (
    <div style={{ padding: '24px 28px', maxWidth: 820, margin: '0 auto', fontFamily: "'DM Sans', system-ui, sans-serif" }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 22 }}>
        <Shirt size={26} />
        <h1 style={{ fontSize: 22, fontWeight: 800, color: '#0D1F6E' }}>Spirit Shop</h1>
        {org.shop_enabled && <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 9px', borderRadius: 6, background: '#ECFDF5', color: '#059669' }}>Active</span>}
      </div>

      {/* ── State 1: not activated ── */}
      {!org.shop_enabled ? (
        <div style={{ ...card, maxWidth: 520, margin: '0 auto', padding: 32, textAlign: 'center', boxShadow: '0 2px 14px rgba(13,31,110,0.05)' }}>
          <div style={{ width: 72, height: 72, borderRadius: '50%', background: '#EEF1FC', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}>
            <Shirt size={36} />
          </div>
          <h2 style={{ fontSize: 21, fontWeight: 800, color: '#0D1F6E', marginBottom: 10 }}>Launch your spirit shop</h2>
          <p style={{ fontSize: 14, color: '#64748B', lineHeight: 1.6, marginBottom: 18 }}>
            Sell custom branded gear — shirts, hoodies, hats, and more. Upload your logo and we&apos;ll generate a full store automatically. Printed and shipped by Printful. Zero inventory.
          </p>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap', marginBottom: 22 }}>
            {['Zero inventory', 'Ships in 3-5 days', 'Org earns 15%'].map(p => (
              <span key={p} style={{ fontSize: 12, fontWeight: 700, color: '#0D1F6E', background: '#F0F2F7', padding: '6px 12px', borderRadius: 999 }}>{p}</span>
            ))}
          </div>
          <button onClick={activate} disabled={activating} style={{ width: '100%', padding: '14px', borderRadius: 12, border: 'none', background: activating ? '#94A3B8' : '#0D1F6E', color: '#fff', fontSize: 15, fontWeight: 800, cursor: activating ? 'wait' : 'pointer', fontFamily: 'inherit' }}>
            {activating ? 'Activating…' : 'Activate Spirit Shop →'}
          </button>
          <div style={{ fontSize: 12, color: '#94A3B8', marginTop: 12 }}>Powered by Printful</div>
        </div>

      ) : products.length === 0 ? (
        /* ── State 2: enabled, not set up ── */
        <>
          <div style={{ ...card, padding: 24, marginBottom: 16 }}>
            <h2 style={{ fontSize: 17, fontWeight: 800, color: '#0D1F6E', marginBottom: 16 }}>Set up your store</h2>

            {[
              { n: 1, title: 'Upload your org logo', done: !!org.logo_url, sub: org.logo_url ? 'Logo uploaded' : 'We print your gear with this logo' },
              { n: 2, title: 'We generate your products', done: false, sub: 'Once your logo is uploaded, we’ll create 5 starter products automatically' },
              { n: 3, title: 'Share your shop link', done: false, sub: `tailgatepay.com/${org.slug}/shop` },
            ].map(s => (
              <div key={s.n} style={{ display: 'flex', gap: 12, alignItems: 'flex-start', marginBottom: 16 }}>
                <div style={{ width: 26, height: 26, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: s.done ? '#ECFDF5' : '#EEF1FC', color: s.done ? '#059669' : '#2B5CE6', fontSize: 12, fontWeight: 800 }}>
                  {s.done ? <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#059669" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg> : s.n}
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 700, color: '#0D1F6E' }}>{s.title}</div>
                  <div style={{ fontSize: 12.5, color: '#94A3B8', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.sub}</div>
                </div>
              </div>
            ))}

            {!org.logo_url ? (
              <Link href="/dashboard/settings" style={{ display: 'block', textAlign: 'center', background: '#0D1F6E', color: '#fff', fontSize: 14, fontWeight: 800, padding: '13px', borderRadius: 10, textDecoration: 'none' }}>Upload your logo in Settings first →</Link>
            ) : (
              <button onClick={generate} disabled={generating} style={{ width: '100%', background: generating ? '#94A3B8' : '#0D1F6E', color: '#fff', border: 'none', fontSize: 14, fontWeight: 800, padding: '13px', borderRadius: 10, cursor: generating ? 'wait' : 'pointer', fontFamily: 'inherit' }}>{generating ? 'Generating your store…' : 'Generate My Store →'}</button>
            )}
          </div>

          {/* Product preview placeholders */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
            {[0, 1, 2].map(i => (
              <div key={i} style={{ ...card, padding: 12 }}>
                <div className="shoppulse" style={{ height: 110, background: '#E2E8F0', borderRadius: 10, marginBottom: 8 }} />
                <div style={{ fontSize: 12, color: '#94A3B8', textAlign: 'center' }}>Your products will appear here</div>
              </div>
            ))}
          </div>
          <style>{`.shoppulse{animation:shp 1.5s ease-in-out infinite}@keyframes shp{0%,100%{opacity:1}50%{opacity:0.5}}`}</style>
        </>

      ) : (
        /* ── State 3: products live ── */
        <>
          <div style={{ display: 'flex', gap: 10, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
            <button onClick={shareShop} style={{ background: '#0D1F6E', color: '#fff', border: 'none', borderRadius: 10, padding: '10px 16px', fontSize: 13.5, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>Share shop link →</button>
            <Link href={`/${org.slug}/shop`} target="_blank" style={{ border: '1.5px solid #E2E8F0', color: '#0D1F6E', borderRadius: 10, padding: '10px 16px', fontSize: 13.5, fontWeight: 700, textDecoration: 'none' }}>View shop</Link>
            <button onClick={generate} disabled={generating} style={{ marginLeft: 'auto', background: 'none', color: '#64748B', border: '1.5px solid #E2E8F0', borderRadius: 10, padding: '10px 16px', fontSize: 13.5, fontWeight: 700, cursor: generating ? 'wait' : 'pointer', fontFamily: 'inherit' }}>{generating ? 'Regenerating…' : 'Regenerate products'}</button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 12 }}>
            {products.map((p, i) => (
              <div key={p.id || i} style={{ ...card, padding: 12 }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {p.image_url
                  ? <img src={p.image_url} alt={p.name || 'Product'} style={{ width: '100%', height: 130, objectFit: 'cover', borderRadius: 10, marginBottom: 8, background: '#F1F5F9' }} />
                  : <div style={{ height: 130, background: '#F1F5F9', borderRadius: 10, marginBottom: 8 }} />}
                <div style={{ fontSize: 13, fontWeight: 700, color: '#0D1F6E' }}>{p.name || 'Product'}</div>
                <div style={{ fontSize: 12.5, color: '#64748B', marginBottom: 8 }}>${Number(p.price || 0).toFixed(2)}</div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#475569', cursor: 'pointer' }}>
                  <input type="checkbox" checked={p.is_active !== false} onChange={e => toggleProduct(p.id, e.target.checked)} /> Active
                </label>
              </div>
            ))}
          </div>
        </>
      )}

      {toast && (
        <div style={{ position: 'fixed', bottom: 24, left: '50%', transform: 'translateX(-50%)', background: '#0D1F6E', color: '#fff', fontSize: 13.5, fontWeight: 600, padding: '12px 20px', borderRadius: 10, boxShadow: '0 8px 30px rgba(0,0,0,0.2)', zIndex: 1000 }}>{toast}</div>
      )}
    </div>
  )
}
