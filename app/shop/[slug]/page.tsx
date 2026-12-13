'use client'
// app/shop/[slug]/page.tsx
// Public SHOP tab — discount-card focused. Spirit shop is a teaser (coming soon).
// Shell (PublicHeader, PublicGoalBar, nav tabs) is unchanged.

import { useState, useEffect, use } from 'react'
import { createClient } from '@/lib/supabase/client'
import { PublicHeader } from '@/components/PublicHeader'
import { shareMessages } from '@/lib/share'
import { ShopCheckout } from '@/components/ShopCheckout'
import { QRCodeCanvas } from 'qrcode.react'

interface Org {
  id: string
  name: string
  slug: string
  org_type: string
  city: string
  state_abbr: string
  logo_url: string | null
  fundraising_enabled: boolean
  fundraising_goal_amount: number | null
  fundraising_raised: number
  fundraising_description: string | null
  fundraising_profile_image: string | null
  donations_enabled: boolean
  shop_enabled: boolean
  cards_enabled: boolean
  card_status: string | null
  card_buy_link: string | null
  card_buy_slug: string | null
}

// Short product blurb so the mini product page tells buyers what they're getting.
function productBlurb(p: any): string {
  const id = String(p.printful_product_id || '')
  const n = (p.name || '').toLowerCase()
  if (id === '71' || /tee|shirt/.test(n)) return 'Soft, breathable unisex cotton tee printed with the team logo — an everyday staple.'
  if (id === '380' || /hoodie/.test(n)) return 'Cozy fleece-lined pullover hoodie with a bold front logo. Game-day warm.'
  if (id === '212' || /cap|hat/.test(n)) return 'Structured adjustable cap with the team logo up front. One size fits most.'
  if (id === '19' || /mug/.test(n)) return 'Ceramic 11oz mug with a wrap-around logo print. Microwave & dishwasher safe.'
  if (id === '165' || /tote/.test(n)) return 'Sturdy canvas tote with reinforced handles — great for game day or groceries.'
  return 'Officially branded merch — every purchase helps fund the team.'
}

export default function PublicShopPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params)
  const supabase = createClient()

  const [org, setOrg] = useState<Org | null>(null)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [products, setProducts] = useState<any[]>([])
  const [checkoutProduct, setCheckoutProduct] = useState<any>(null)
  const [detailProduct, setDetailProduct] = useState<any>(null)

  useEffect(() => {
    async function load() {
      const { data } = await supabase.from('orgs').select('*').eq('slug', slug).eq('is_active', true).single()
      if (!data) { setNotFound(true); setLoading(false); return }
      setOrg(data)
      try { const { data: prods } = await supabase.from('shop_products').select('*').eq('org_id', data.id).eq('is_active', true); if (prods) setProducts(prods) } catch { /* table may not exist yet */ }
      setLoading(false)
    }
    load()
  }, [slug])

  if (loading) return (
    <div style={{ minHeight: '100vh', background: '#F4F6FB', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ width: 36, height: 36, borderRadius: '50%', border: '3px solid #E2E8F0', borderTopColor: '#2B5CE6', animation: 'spin 0.7s linear infinite' }} />
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )

  if (notFound || !org) return (
    <div style={{ minHeight: '100vh', background: '#F4F6FB', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: "'DM Sans', system-ui, sans-serif" }}>
      <div style={{ fontSize: 16, fontWeight: 700, color: '#0D1F6E' }}>Page not found</div>
    </div>
  )

  const status = org.card_status || 'none'
  // One buy link per org — prefer the full link, fall back to the legacy slug.
  const buyUrl = org.card_buy_link || (org.card_buy_slug ? `https://tailgatecards.com/activate/o/${org.card_buy_slug}` : '')

  return (
    <div style={{ minHeight: '100vh', background: '#F0F2F7', fontFamily: "'DM Sans', system-ui, sans-serif" }}>
      <div style={{ maxWidth: 560, margin: '0 auto', padding: '14px 16px 60px' }}>
        {/* Combined header: org + goal + Donate now + tabs + Share this page */}
        <PublicHeader org={org} active="shop" shareUrl={`https://tailgatepay.com/${org.slug}/shop`} shareText={shareMessages.org(org.name)} />

        {/* ── SECTION 1: Discount card — compact banner (QR left, blurb + small button right) ── */}
        {status !== 'none' && (
          status === 'active' && buyUrl ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, padding: '12px 14px', marginTop: 16 }}>
              {/* Auto-generated QR from the org's buy link */}
              <a href={buyUrl} target="_blank" rel="noopener noreferrer" style={{ flexShrink: 0, background: '#fff', border: '1px solid #E8ECF4', borderRadius: 10, padding: 6, lineHeight: 0 }}>
                <QRCodeCanvas value={buyUrl} size={64} />
              </a>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13.5, fontWeight: 800, color: '#0D1F6E', lineHeight: 1.3, marginBottom: 8 }}>Get local discount cards in your area</div>
                <a href={buyUrl} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-block', background: '#0D1F6E', color: '#fff', fontSize: 12.5, fontWeight: 800, padding: '8px 14px', borderRadius: 9, textDecoration: 'none' }}>Get your card — $25 →</a>
              </div>
            </div>
          ) : (
            <div style={{ background: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: 12, padding: '10px 14px', marginTop: 16, fontSize: 12.5, fontWeight: 600, color: '#B45309' }}>
              Discount cards coming soon for {org.name}
            </div>
          )
        )}

        {/* ── SECTION 2: Spirit shop — the main event ── */}
        {(products.length > 0 || org.shop_enabled) && (
          <div style={{ marginTop: 24 }}>
            <h2 style={{ fontSize: 22, fontWeight: 800, color: '#0D1F6E', marginBottom: 3 }}>{org.name} Spirit Shop</h2>
            <p style={{ fontSize: 13.5, color: '#64748B', marginBottom: 16 }}>Officially branded gear — every purchase helps fund the team.</p>
            {products.length > 0 ? (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 12 }}>
                {products.map((p, i) => (
                  <button key={p.id || i} onClick={() => setDetailProduct(p)} style={{ textAlign: 'left', background: '#fff', border: '1px solid #E8ECF4', borderRadius: 14, padding: 12, cursor: 'pointer', fontFamily: 'inherit', display: 'block' }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {p.image_url ? <img src={p.image_url} alt={p.name} style={{ width: '100%', height: 140, objectFit: 'cover', borderRadius: 10, marginBottom: 8, background: '#F1F5F9' }} /> : <div style={{ height: 140, background: '#F1F5F9', borderRadius: 10, marginBottom: 8 }} />}
                    <div style={{ fontSize: 13.5, fontWeight: 700, color: '#0D1F6E' }}>{p.name}</div>
                    <div style={{ fontSize: 13, color: '#64748B', marginBottom: 10 }}>${Number(p.price || 0).toFixed(2)}</div>
                    <div style={{ width: '100%', textAlign: 'center', background: '#EEF1FC', color: '#2B5CE6', borderRadius: 10, padding: '9px', fontSize: 13, fontWeight: 800 }}>View item →</div>
                  </button>
                ))}
              </div>
            ) : (
              <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 14, padding: '32px 20px', textAlign: 'center', fontSize: 13.5, color: '#94A3B8' }}>
                {org.name}&apos;s spirit shop is being set up — check back soon.
              </div>
            )}
          </div>
        )}

        <div style={{ textAlign: 'center', marginTop: 24, fontSize: 12, color: '#94A3B8' }}>
          Powered by <strong style={{ color: '#0D1F6E' }}>Tailgate</strong>
        </div>

        {checkoutProduct && (
          <ShopCheckout product={checkoutProduct} org={{ id: org.id, name: org.name, slug: org.slug }} onClose={() => setCheckoutProduct(null)} />
        )}
      </div>

      {/* ── Mini product page ── */}
      {detailProduct && (
        <div onClick={() => setDetailProduct(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', zIndex: 1100, display: 'flex', alignItems: 'flex-end', justifyContent: 'center', padding: 0 }}>
          <div onClick={e => e.stopPropagation()} style={{ background: '#fff', borderRadius: '18px 18px 0 0', width: '100%', maxWidth: 480, maxHeight: '92vh', overflowY: 'auto', fontFamily: "'DM Sans', system-ui, sans-serif" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {detailProduct.image_url
              ? <img src={detailProduct.image_url} alt={detailProduct.name} style={{ width: '100%', height: 300, objectFit: 'cover', background: '#F1F5F9' }} />
              : <div style={{ height: 300, background: '#F1F5F9' }} />}
            <div style={{ padding: '18px 20px 24px' }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
                <div>
                  <div style={{ fontSize: 19, fontWeight: 800, color: '#0D1F6E' }}>{detailProduct.name}</div>
                  <div style={{ fontSize: 12.5, color: '#94A3B8', fontWeight: 600, marginTop: 2 }}>{org.name} Spirit Shop</div>
                </div>
                <div style={{ fontSize: 22, fontWeight: 800, color: '#0D1F6E', flexShrink: 0 }}>${Number(detailProduct.price || 0).toFixed(2)}</div>
              </div>

              <p style={{ fontSize: 13.5, color: '#475569', lineHeight: 1.55, margin: '12px 0 14px' }}>{productBlurb(detailProduct)}</p>

              {Array.isArray(detailProduct.variants) && detailProduct.variants.length > 0 && (
                <div style={{ marginBottom: 16 }}>
                  <div style={{ fontSize: 11.5, fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.4px', marginBottom: 8 }}>Available sizes</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {detailProduct.variants.map((v: any, idx: number) => (
                      <span key={idx} style={{ fontSize: 12.5, fontWeight: 700, color: '#0D1F6E', background: '#F0F2F7', borderRadius: 8, padding: '6px 12px' }}>{v.size || 'One size'}</span>
                    ))}
                  </div>
                  <div style={{ fontSize: 11.5, color: '#94A3B8', marginTop: 6 }}>Pick your size at checkout.</div>
                </div>
              )}

              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: '#64748B', marginBottom: 16 }}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#059669" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="1" y="3" width="15" height="13" /><path d="M16 8h4l3 3v5h-7z" /><circle cx="5.5" cy="18.5" r="2.5" /><circle cx="18.5" cy="18.5" r="2.5" /></svg>
                Printed & shipped in 3–5 days · Supports {org.name}
              </div>

              <button onClick={() => { setCheckoutProduct(detailProduct); setDetailProduct(null) }} style={{ width: '100%', background: '#0D1F6E', color: '#fff', border: 'none', borderRadius: 12, padding: '14px', fontSize: 15, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>Buy — ${Number(detailProduct.price || 0).toFixed(2)} →</button>
              <button onClick={() => setDetailProduct(null)} style={{ width: '100%', marginTop: 8, background: 'none', border: 'none', color: '#94A3B8', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', padding: 8 }}>Back to shop</button>
            </div>
          </div>
        </div>
      )}

    </div>
  )
}
