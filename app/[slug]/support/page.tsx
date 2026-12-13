'use client'
// app/[slug]/support/page.tsx
// Support tab — CARD-AS-HERO. The discount card is the primary CTA (quantity
// selectable); the full donation experience lives in its own page at
// /[slug]/support/donate. Goal thermometer + card-driven leaderboard up top,
// org logo as the banner. Mobile-first.

import { useState, useEffect, use, Suspense } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { PublicHeader } from '@/components/PublicHeader'
import { shareMessages } from '@/lib/share'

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

const usd0 = (n: number) => `$${n.toLocaleString(undefined, { maximumFractionDigits: 0 })}`

export default function SupportPage({ params }: { params: Promise<{ slug: string }> }) {
  return (
    <Suspense fallback={<div style={{ padding: 32, color: '#94A3B8' }}>Loading…</div>}>
      <SupportInner params={params} />
    </Suspense>
  )
}

function SupportInner({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params)
  const supabase = createClient()
  const searchParams = useSearchParams()

  const [org, setOrg] = useState<Org | null>(null)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [dist, setDist] = useState('')
  const [leaders, setLeaders] = useState<{ name: string; raised: number; cards: number }[]>([])

  // Distributor token: prefer ?d=, else the one stashed by the Pay page.
  useEffect(() => {
    const d = searchParams.get('d') || ''
    if (d) { setDist(d); try { sessionStorage.setItem('tg_distributor', d) } catch {} ; return }
    try { setDist(sessionStorage.getItem('tg_distributor') || '') } catch {}
  }, [searchParams])

  useEffect(() => {
    async function load() {
      const { data } = await supabase.from('orgs').select('*').eq('slug', slug).eq('is_active', true).single()
      if (!data) { setNotFound(true); setLoading(false); return }
      setOrg(data)
      setLoading(false)
      try {
        const r = await fetch(`/api/support/leaderboard?slug=${encodeURIComponent(slug)}`)
        if (r.ok) { const j = await r.json(); setLeaders(j.leaders || []) }
      } catch { /* best-effort */ }
    }
    load()
  }, [slug])

  if (loading) return (
    <div style={{ minHeight: '100vh', background: '#F0F2F7', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ width: 36, height: 36, borderRadius: '50%', border: '3px solid #E2E8F0', borderTopColor: '#2B5CE6', animation: 'spin 0.7s linear infinite' }} />
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )
  if (notFound || !org) return (
    <div style={{ minHeight: '100vh', background: '#F0F2F7', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: "'DM Sans', system-ui, sans-serif" }}>
      <div style={{ fontSize: 16, fontWeight: 700, color: '#0D1F6E' }}>Page not found</div>
    </div>
  )

  // One buy link per org — prefer the full link, fall back to the legacy slug.
  const buyUrl = org.card_buy_link || (org.card_buy_slug ? `https://tailgatecards.com/activate/o/${org.card_buy_slug}` : '')
  const cardLive = !!buyUrl && (org.card_status === 'active' || !!org.card_buy_link)
  // Card buy link with distributor attribution.
  const buyHref = !buyUrl ? '' : (dist ? buyUrl + (buyUrl.includes('?') ? '&' : '?') + `d=${encodeURIComponent(dist)}` : buyUrl)

  const shareUrl = `https://tailgatepay.com/${org.slug}/support${dist ? `?d=${dist}` : ''}`
  const donateHref = `/${org.slug}/support/donate${dist ? `?d=${dist}` : ''}`

  return (
    <div style={{ minHeight: '100vh', background: '#F0F2F7', fontFamily: "'DM Sans', system-ui, sans-serif" }}>
      <div style={{ maxWidth: 560, margin: '0 auto', padding: '14px 16px 60px' }}>
        {/* 1+2. Org header card + Support|Pay|Shop tabs (unchanged) */}
        <PublicHeader org={org} active="donate" showDonate={false} shareAtGoal shareUrl={shareUrl} shareText={shareMessages.fundraiser(org.name)} />

        {/* 3. DISCOUNT CARD HERO — navy card, top of the support content */}
        <div style={{ background: '#0D1F6E', borderRadius: 16, padding: '26px 22px', marginTop: 16, textAlign: 'center' }}>
          <div style={{ width: 52, height: 52, borderRadius: 14, background: 'rgba(255,255,255,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="5" width="20" height="14" rx="2.5" /><path d="M2 10h20" /></svg>
          </div>
          <h1 style={{ fontSize: 21, fontWeight: 800, color: '#fff', marginBottom: 8, lineHeight: 1.25 }}>Get the {org.name} discount card</h1>
          <p style={{ fontSize: 14, color: 'rgba(255,255,255,0.75)', lineHeight: 1.55, marginBottom: 22, maxWidth: 360, marginLeft: 'auto', marginRight: 'auto' }}>~40 local deals all year, and it helps fund the chapter.</p>

          {cardLive ? (
            <a href={buyHref} target="_blank" rel="noopener noreferrer"
              style={{ display: 'block', textAlign: 'center', background: '#2B5CE6', color: '#fff', fontSize: 16, fontWeight: 800, padding: '15px', borderRadius: 12, textDecoration: 'none', boxShadow: '0 2px 14px rgba(43,92,230,0.4)' }}>
              Get your card — $25
            </a>
          ) : (
            <>
              <div aria-disabled style={{ background: 'rgba(255,255,255,0.16)', color: 'rgba(255,255,255,0.55)', fontSize: 16, fontWeight: 800, padding: '15px', borderRadius: 12, cursor: 'not-allowed' }}>
                Get your card — $25
              </div>
              <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.6)', marginTop: 10 }}>Coming soon for {org.name}</div>
            </>
          )}
        </div>

        {/* Small donate entry point → existing full donate page (box hugs the button) */}
        {org.donations_enabled && (
          <div style={{ textAlign: 'center', marginTop: 16 }}>
            <Link href={donateHref} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#EEF3FF', border: '1px solid #D6E0FF', color: '#2B5CE6', borderRadius: 999, padding: '12px 22px', fontSize: 14, fontWeight: 800, textDecoration: 'none' }}>
              Wanna donate instead?
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="5" y1="12" x2="19" y2="12" /><polyline points="12 5 19 12 12 19" /></svg>
            </Link>
          </div>
        )}

        {/* TOP SUPPORTERS — white card */}
        <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 16, padding: '16px 18px', marginTop: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: leaders.length ? 12 : 6 }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#0D1F6E" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9H4.5a2.5 2.5 0 010-5H6M18 9h1.5a2.5 2.5 0 000-5H18M4 22h16M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22M18 2H6v7a6 6 0 0012 0V2z" /></svg>
            <span style={{ fontSize: 15, fontWeight: 800, color: '#0D1F6E' }}>Top supporters</span>
          </div>
          {leaders.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {leaders.map((l, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <span style={{ width: 24, height: 24, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 800, background: i === 0 ? '#0D1F6E' : '#EEF1FC', color: i === 0 ? '#fff' : '#0D1F6E' }}>{i + 1}</span>
                  <span style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 700, color: '#0D1F6E', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.name}</span>
                  {l.cards > 0 && <span style={{ fontSize: 12, fontWeight: 600, color: '#94A3B8', flexShrink: 0 }}>{l.cards} {l.cards === 1 ? 'card' : 'cards'}</span>}
                  <span style={{ fontSize: 14, fontWeight: 800, color: '#059669', flexShrink: 0 }}>{usd0(l.raised)}</span>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ fontSize: 13, color: '#64748B', lineHeight: 1.5 }}>
              No sales yet — <strong style={{ color: '#0D1F6E' }}>be the first</strong> to grab a card and top the leaderboard for {org.name}.
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
