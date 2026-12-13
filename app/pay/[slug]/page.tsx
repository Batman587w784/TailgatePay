'use client'
// app/pay/[slug]/page.tsx
// Public POOLS page — Switch-style cards, inline detail expand, bottom-sheet checkout.
// Donations live on /donate/[slug]. No auth required.

import { useState, useEffect, use, useRef, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { motion, AnimatePresence } from 'framer-motion'
import { createClient } from '@/lib/supabase/client'
import { PoolCheckout } from '@/components/InlineCheckoutForm'
import { PublicHeader } from '@/components/PublicHeader'
import { PublicGoalBar } from '@/components/PublicGoalBar'
import { ShareButton } from '@/components/ShareModal'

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
}

interface Pool {
  id: string
  name: string
  description: string | null
  type: string
  target_amount: number | null
  collected_amount: number
  amount_per_person: number | null
  is_public: boolean
  due_date: string | null
  cover_gradient: string | null
  cover_image_url: string | null
}

interface Contributor { name: string | null; status: string; is_sample?: boolean; amount_paid?: number | null; paid_at?: string | null }

const DEFAULT_GRADIENT = 'linear-gradient(135deg, #0D1F6E 0%, #2B5CE6 100%)'
const coverBg = (pool: Pool) =>
  pool.cover_image_url ? `url(${pool.cover_image_url}) center/cover` : (pool.cover_gradient || DEFAULT_GRADIENT)
const initials = (s: string) => s.trim().charAt(0).toUpperCase()

export default function PublicPayPage({ params }: { params: Promise<{ slug: string }> }) {
  return (
    <Suspense fallback={<div className="p-8 text-slate-400">Loading...</div>}>
      <PublicPayInner params={params} />
    </Suspense>
  )
}

function PublicPayInner({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params)
  const supabase = createClient()
  const searchParams = useSearchParams()
  const highlightPool = searchParams.get('pool')

  const [org, setOrg] = useState<Org | null>(null)
  const [pools, setPools] = useState<Pool[]>([])
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)

  const [expanded, setExpanded] = useState<string | null>(highlightPool)   // detail view
  const [payOpen, setPayOpen] = useState(false)                            // inline checkout accordion
  const [contributors, setContributors] = useState<Contributor[]>([])
  const [copied, setCopied] = useState(false)
  const payRef = useRef<HTMLDivElement>(null)

  // Reset the inline checkout whenever the open pool changes.
  useEffect(() => { setPayOpen(false) }, [expanded])

  useEffect(() => {
    async function load() {
      const { data: orgData } = await supabase
        .from('orgs').select('*').eq('slug', slug).eq('is_active', true).single()
      if (!orgData) { setNotFound(true); setLoading(false); return }
      setOrg(orgData)

      const { data: poolData } = await supabase
        .from('tailgate_pools').select('*')
        .eq('org_id', orgData.id).eq('is_active', true).eq('is_public', true)
        .order('created_at', { ascending: false })
      setPools(poolData ?? [])
      setLoading(false)
    }
    load()
  }, [slug])

  // Load contributors for the expanded pool
  useEffect(() => {
    if (!expanded) { setContributors([]); return }
    let cancelled = false
    ;(async () => {
      const { data } = await supabase
        .from('pool_contributors').select('name, status, is_sample, amount_paid, paid_at')
        .eq('pool_id', expanded).order('paid_at', { ascending: false })
      if (!cancelled) setContributors(data ?? [])
    })()
    return () => { cancelled = true }
  }, [expanded])

  function copyLink(url: string) {
    navigator.clipboard.writeText(url)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  if (loading) return (
    <div style={{ minHeight: '100vh', background: '#F0F2F7', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ width: 36, height: 36, borderRadius: '50%', border: '3px solid #E2E8F0', borderTopColor: '#2B5CE6', animation: 'spin 0.7s linear infinite' }} />
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )
  if (notFound || !org) return (
    <div style={{ minHeight: '100vh', background: '#F0F2F7', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: "'DM Sans', system-ui, sans-serif" }}>
      <div style={{ textAlign: 'center' }}>
        <div style={{ fontSize: 20, fontWeight: 700, color: '#0D1F6E', marginBottom: 8 }}>Page not found</div>
        <div style={{ fontSize: 14, color: '#94A3B8' }}>This organization page doesn&apos;t exist or has been deactivated.</div>
      </div>
    </div>
  )

  const detailPool = expanded ? pools.find(p => p.id === expanded) || null : null

  // ── DETAIL VIEW (Switch-style) ──
  if (detailPool) {
    // Sample-supporter seed rows are social proof only — never counted in the tally.
    const paid = contributors.filter(c => c.status === 'paid' && !c.is_sample)
    const unpaid = contributors.filter(c => c.status !== 'paid' && !c.is_sample)
    const paidList = contributors.filter(c => c.status === 'paid')   // incl. greyed sample (recent first)
    const target = detailPool.target_amount
    const pct = target ? Math.min(100, Math.round((detailPool.collected_amount / target) * 100)) : null
    const shareUrl = `https://tailgatepay.com/pay/${org.slug}?pool=${detailPool.id}`

    return (
      <div style={{ minHeight: '100vh', background: '#fff', fontFamily: "'DM Sans', system-ui, sans-serif", paddingBottom: 84 }}>
        {/* Cover */}
        <div style={{ height: 280, background: coverBg(detailPool), position: 'relative' }}>
          <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to bottom, rgba(0,0,0,0.35) 0%, transparent 40%)' }} />
          <button onClick={() => setExpanded(null)} style={{
            position: 'absolute', top: 16, left: 16, width: 38, height: 38, borderRadius: '50%',
            background: 'rgba(0,0,0,0.4)', border: 'none', color: '#fff', cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center', backdropFilter: 'blur(4px)',
          }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="19" y1="12" x2="5" y2="12" /><polyline points="12 19 5 12 12 5" /></svg>
          </button>
        </div>

        {/* Content slides up */}
        <div style={{ maxWidth: 560, margin: '-24px auto 0', background: '#fff', borderRadius: '24px 24px 0 0', position: 'relative', padding: '24px 20px 0' }}>
          <h1 style={{ fontSize: 24, fontWeight: 800, color: '#0D1F6E', marginBottom: 10 }}>{detailPool.name}</h1>
          <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 16 }}>
            <span style={avatar(28)}>{org.logo_url ? <img src={org.logo_url} style={{ width: 28, height: 28, borderRadius: '50%', objectFit: 'cover' }} /> : initials(org.name)}</span>
            <span style={{ fontSize: 13.5, color: '#94A3B8' }}>{org.name}</span>
          </div>

          {detailPool.description && <p style={{ fontSize: 13.5, color: '#475569', lineHeight: 1.6, marginBottom: 16 }}>{detailPool.description}</p>}

          <div style={{ height: 1, background: '#F0F2F7', margin: '4px 0 16px' }} />

          {/* Contributors */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <span style={{ fontSize: 15, fontWeight: 800, color: '#0D1F6E' }}>Contributors</span>
            <span style={{ fontSize: 12.5, fontWeight: 700, color: '#2B5CE6' }}>View All</span>
          </div>
          <div style={{ fontSize: 13, color: '#64748B', marginBottom: 12 }}>
            {paid.length} Paid · {unpaid.length} Unpaid
          </div>
          {/* Who's paying — scrollable list with amount + time-ago (collection + fundraiser) */}
          {(detailPool.type === 'collection' || detailPool.type === 'fundraiser') && paidList.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, maxHeight: 240, overflowY: 'auto', marginBottom: 20 }}>
              {paidList.map((c, i) => (
                <div key={i} style={{ display: 'flex', gap: 11, alignItems: 'center', opacity: c.is_sample ? 0.6 : 1 }}>
                  <span style={{ ...avatar(36), background: c.is_sample ? '#F0F2F7' : '#EEF1FC', color: c.is_sample ? '#94A3B8' : '#0D1F6E', fontSize: 13 }}>{initials(c.name || 'A')}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline' }}>
                      <span style={{ fontSize: 13.5, fontWeight: 700, color: '#0D1F6E', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name || 'Anonymous'}{c.is_sample ? ' · example' : ''}</span>
                      {c.amount_paid != null && Number(c.amount_paid) > 0 && <span style={{ flexShrink: 0, fontSize: 13.5, fontWeight: 800, color: '#059669' }}>${Number(c.amount_paid).toLocaleString()}</span>}
                    </div>
                    {c.paid_at && <div style={{ fontSize: 11.5, color: '#94A3B8' }}>{relTime(c.paid_at)}</div>}
                  </div>
                </div>
              ))}
            </div>
          ) : contributors.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', marginBottom: 20 }}>
              {contributors.slice(0, 5).map((c, i) => (
                <span key={i} title={c.is_sample ? 'Sample supporter · example' : undefined}
                  style={{ ...avatar(36), marginLeft: i === 0 ? 0 : -10, border: '2px solid #fff',
                    background: c.is_sample ? '#F0F2F7' : '#EEF1FC', color: c.is_sample ? '#94A3B8' : '#0D1F6E',
                    opacity: c.is_sample ? 0.7 : 1 }}>
                  {initials(c.name || 'A')}
                </span>
              ))}
              {contributors.length > 5 && (
                <span style={{ ...avatar(36), marginLeft: -10, border: '2px solid #fff', background: '#0D1F6E', color: '#fff', fontSize: 12 }}>
                  +{contributors.length - 5}
                </span>
              )}
            </div>
          )}

          {/* Collected pill */}
          <div style={{ background: '#0D1F6E', color: '#fff', borderRadius: 999, padding: '14px', textAlign: 'center', marginBottom: pct !== null ? 12 : 0 }}>
            <span style={{ fontSize: 18, fontWeight: 800 }}>${detailPool.collected_amount.toLocaleString()}</span>
            <span style={{ fontSize: 13, opacity: 0.7, marginLeft: 6 }}>Collected</span>
          </div>
          {pct !== null && (
            <div>
              <div style={{ height: 6, background: '#F0F2F7', borderRadius: 3, overflow: 'hidden', marginBottom: 6 }}>
                <div style={{ height: '100%', width: `${pct}%`, background: '#2B5CE6', borderRadius: 3 }} />
              </div>
              <div style={{ fontSize: 12, color: '#94A3B8', textAlign: 'center' }}>{pct}% of ${target!.toLocaleString()} goal</div>
            </div>
          )}

          {/* Inline checkout — expands within the card (no modal overlay) */}
          <AnimatePresence initial={false}>
            {payOpen && (
              <motion.div ref={payRef} initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.28, ease: 'easeInOut' }} style={{ overflow: 'hidden' }}>
                <div style={{ paddingTop: 18 }}>
                  <PoolCheckout pool={detailPool} orgName={org.name} orgSlug={org.slug} onClose={() => setPayOpen(false)} onPaid={bumpCollected(setPools, detailPool.id)} />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Sticky bottom bar */}
        <div style={{ position: 'fixed', bottom: 0, left: 0, right: 0, background: '#fff', borderTop: '1px solid #E8ECF4', padding: '12px 16px calc(12px + env(safe-area-inset-bottom))', display: 'flex', gap: 10, maxWidth: 560, margin: '0 auto' }}>
          <button onClick={() => copyLink(shareUrl)} style={barBtn('#0D1F6E', '#fff')}>
            {copied ? '✓' : 'Share'}
          </button>
          <a href={`/pay/${org.slug}`} style={{ ...barBtn('#0D1F6E', '#fff'), textDecoration: 'none', flex: '0 0 auto', width: 52, justifyContent: 'center' }}>···</a>
          <button onClick={() => { const next = !payOpen; setPayOpen(next); if (next) setTimeout(() => payRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80) }} style={{ ...barBtn(payOpen ? '#fff' : '#2B5CE6', payOpen ? '#0D1F6E' : '#fff'), flex: 1, border: payOpen ? '1.5px solid #0D1F6E' : 'none', fontWeight: 800 }}>
            {payOpen ? 'Hide' : <>Pay {detailPool.amount_per_person != null ? `$${Number(detailPool.amount_per_person).toLocaleString()} ` : ''}→</>}
          </button>
        </div>
      </div>
    )
  }

  // ── LIST VIEW ──
  return (
    <div style={{ minHeight: '100vh', background: '#F0F2F7', fontFamily: "'DM Sans', system-ui, sans-serif" }}>
      <div style={{ maxWidth: 560, margin: '0 auto', padding: '14px 16px 60px' }}>

        {/* Shared top — identical to Support / Shop */}
        <PublicHeader org={org} active="pools" />
        <PublicGoalBar org={org} />

        <div style={{ marginTop: 14 }}>
          <ShareButton url={`https://tailgatepay.com/pay/${org.slug}`} orgName={org.name} shareText={`Support ${org.name} on Tailgate!`} label="Share this page" fullWidth />
        </div>

        {/* Pools */}
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', margin: '24px 0 14px' }}>
          <h2 style={{ fontSize: 17, fontWeight: 800, color: '#0D1F6E' }}>Payments</h2>
          <span style={{ fontSize: 13, color: '#94A3B8', fontWeight: 600 }}>{pools.length} {pools.length === 1 ? 'payment' : 'payments'}</span>
        </div>

        {pools.length === 0 ? (
          <div style={{ background: '#fff', border: '1.5px dashed #E2E8F0', borderRadius: 16, padding: '40px', textAlign: 'center' }}>
            <div style={{ fontSize: 14, color: '#94A3B8' }}>No active pools right now.</div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {pools.map(pool => {
              const perPerson = pool.amount_per_person != null ? Number(pool.amount_per_person) : null
              return (
                <div key={pool.id} onClick={() => setExpanded(pool.id)} style={{
                  position: 'relative', minHeight: 200, borderRadius: 16, overflow: 'hidden',
                  cursor: 'pointer', background: coverBg(pool), boxShadow: '0 2px 10px rgba(13,31,110,0.08)',
                }}>
                  <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.4)' }} />
                  {/* Top-right: creator avatar + amount */}
                  <div style={{ position: 'absolute', top: 14, right: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
                    {perPerson != null && <span style={{ fontSize: 16, fontWeight: 700, color: '#fff', textShadow: '0 1px 4px rgba(0,0,0,0.4)' }}>${perPerson.toLocaleString()}</span>}
                    <span style={{ ...avatar(32), background: 'rgba(255,255,255,0.25)', color: '#fff', border: '1.5px solid rgba(255,255,255,0.5)', fontSize: 13 }}>
                      {org.logo_url ? <img src={org.logo_url} style={{ width: 32, height: 32, borderRadius: '50%', objectFit: 'cover' }} /> : initials(org.name)}
                    </span>
                  </div>
                  {/* Bottom-left: name + collected */}
                  <div style={{ position: 'absolute', left: 16, right: 16, bottom: 16 }}>
                    <div style={{ fontSize: 20, fontWeight: 800, color: '#fff', textShadow: '0 1px 6px rgba(0,0,0,0.45)', marginBottom: 2 }}>{pool.name}</div>
                    <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.75)', fontWeight: 600 }}>${pool.collected_amount.toLocaleString()} collected</div>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        <div style={{ textAlign: 'center', marginTop: 28, fontSize: 12, color: '#94A3B8' }}>
          Powered by <strong style={{ color: '#0D1F6E' }}>Tailgate</strong> · <a href="/start" style={{ color: '#2B5CE6', textDecoration: 'none' }}>Start your own page →</a>
        </div>
      </div>
    </div>
  )
}

// Bump a pool's collected amount in local state after a successful payment
const bumpCollected = (setPools: React.Dispatch<React.SetStateAction<Pool[]>>, poolId: string) => (amt: number) =>
  setPools(prev => prev.map(p => p.id === poolId ? { ...p, collected_amount: (p.collected_amount || 0) + amt } : p))

function avatar(size: number): React.CSSProperties {
  return { width: size, height: size, borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, flexShrink: 0, overflow: 'hidden', background: '#EEF1FC', color: '#0D1F6E', fontSize: size * 0.4 }
}
function barBtn(bg: string, color: string): React.CSSProperties {
  return { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '13px 16px', borderRadius: 12, border: 'none', background: bg, color, fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }
}
// Short "2h ago" style relative time for the supporter list.
function relTime(iso?: string | null): string {
  if (!iso) return ''
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return ''
  const s = Math.max(0, Math.floor((Date.now() - then) / 1000))
  if (s < 60) return 'just now'
  const m = Math.floor(s / 60); if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60); if (h < 24) return `${h}h ago`
  const d = Math.floor(h / 24); if (d < 7) return `${d}d ago`
  const w = Math.floor(d / 7); if (w < 5) return `${w}w ago`
  const mo = Math.floor(d / 30); if (mo < 12) return `${mo}mo ago`
  return `${Math.floor(d / 365)}y ago`
}
