'use client'
// app/[slug]/pay/page.tsx
// Pay tab. /[slug]/pay shows all pools (accordion, member-gated). /[slug]/pay/[pool-slug]
// shows ONE pool pre-expanded (public, shareable). Expanding a pool updates the URL
// silently (pushState) so the address bar reflects the open pool + back button works.

import { useState, useEffect, use } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { PublicHeader } from '@/components/PublicHeader'
import { nativeShare, shareMessages } from '@/lib/share'
import { PoolCheckout } from '@/components/InlineCheckoutForm'
import { motion, AnimatePresence } from 'framer-motion'

interface Org {
  id: string; name: string; slug: string; owner_id: string
  logo_url: string | null; org_type: string; city: string; state_abbr: string
  donations_enabled?: boolean; shop_enabled?: boolean; cards_enabled?: boolean
  fundraising_enabled?: boolean
  fundraising_goal_amount?: number | null
  fundraising_raised?: number | null
  fundraising_description?: string | null
  fundraising_profile_image?: string | null
}
interface Pool {
  id: string; name: string; description: string | null; type: string | null
  amount_per_person: number | null; target_amount: number | null; collected_amount: number | null
  cover_image_url: string | null; cover_gradient: string | null; slug: string | null
  event_date: string | null; event_location: string | null
  ticket_types: any; ticket_capacity: number | null; tickets_sold: number | null
  menu_items: any; accept_cash?: boolean | null; budget_account_id?: string | null
}
interface Contributor { id: string; name: string | null; status: string | null; message?: string | null; amount_paid?: number | null; paid_at?: string | null }
interface Budget { id: string; name: string }

// "3h ago" / "2d ago" — short relative time for the supporter list.
function timeAgo(iso?: string | null): string {
  if (!iso) return ''
  const diff = Date.now() - new Date(iso).getTime()
  if (isNaN(diff) || diff < 0) return ''
  const m = Math.floor(diff / 60000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h ago`
  const d = Math.floor(h / 24)
  if (d < 30) return `${d}d ago`
  return `${Math.floor(d / 30)}mo ago`
}

const usdC = (n: number) => `$${(Number(n) || 0).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`

// "Who's contributed" — social-proof list of paid supporters (most recent first).
// Anonymous (no display name) shows as "Anonymous". Used on collection + fundraiser pools.
function SupportersWall({ contributors }: { contributors: Contributor[] }) {
  const paid = contributors
    .filter(c => c.status === 'paid')
    .sort((a, b) => new Date(b.paid_at || 0).getTime() - new Date(a.paid_at || 0).getTime())
  const initials = (n?: string | null) => (n || 'A').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase()
  return (
    <div style={{ marginTop: 18, paddingTop: 16, borderTop: '1px solid #F1F5F9' }}>
      <div style={{ fontSize: 13, fontWeight: 800, color: '#0D1F6E', marginBottom: 10 }}>
        {paid.length === 0 ? 'Who’s contributed' : `${paid.length} ${paid.length === 1 ? 'person has' : 'people have'} contributed`}
      </div>
      {paid.length === 0 ? (
        <div style={{ fontSize: 12.5, color: '#94A3B8' }}>Be the first to contribute.</div>
      ) : (
        // Compact — ~3 visible, scroll through the rest (full list lives in the dashboard).
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 150, overflowY: 'auto' }}>
          {paid.map(s => (
            <div key={s.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
              <div style={{ flexShrink: 0, width: 34, height: 34, borderRadius: '50%', background: '#EEF1FC', color: '#2B5CE6', fontSize: 12, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{initials(s.name)}</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline' }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: '#0D1F6E', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.name || 'Anonymous'}</span>
                  {s.amount_paid != null && Number(s.amount_paid) > 0 && <span style={{ flexShrink: 0, fontSize: 13, fontWeight: 800, color: '#059669' }}>{usdC(Number(s.amount_paid))}</span>}
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
                  {s.paid_at && <span style={{ fontSize: 11.5, color: '#94A3B8' }}>{timeAgo(s.paid_at)}</span>}
                </div>
                {s.message && <div style={{ fontSize: 12.5, color: '#475569', lineHeight: 1.45, marginTop: 2 }}>{s.message}</div>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
const TYPE_LABELS: Record<string, string> = {
  collection: 'Collections', fundraiser: 'Fundraisers', event: 'Events', ticket: 'Events',
  concession: 'Concessions', dues: 'Dues', registration: 'Registration', travel: 'Travel',
  equipment: 'Equipment', tournament: 'Tournaments', other: 'Other', donation: 'Donations',
}
const typeLabel = (t: string) => TYPE_LABELS[t] || (t ? t.charAt(0).toUpperCase() + t.slice(1) : 'Payments')

const SEL = 'id,name,description,type,amount_per_person,target_amount,collected_amount,cover_image_url,cover_gradient,slug,event_date,event_location,ticket_types,ticket_capacity,tickets_sold,menu_items,accept_cash,budget_account_id'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const usd = (n: number) => `$${n.toLocaleString(undefined, { maximumFractionDigits: 0 })}`
const iconBtn = (bg: string): React.CSSProperties => ({ WebkitAppearance: 'none', appearance: 'none', boxSizing: 'border-box', padding: 0, width: 34, minWidth: 34, height: 34, borderRadius: '50%', background: bg, color: '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none', flexShrink: 0, border: 'none', cursor: 'pointer' })

export default function PayPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params)
  return <PayView slug={slug} />
}

export function PayView({ slug, focusSlug }: { slug: string; focusSlug?: string }) {
  const supabase = createClient()

  const [org, setOrg] = useState<Org | null>(null)
  const [pools, setPools] = useState<Pool[]>([])
  const [focusPool, setFocusPool] = useState<Pool | null>(null)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [access, setAccess] = useState<'granted' | 'gated'>('gated')
  const [canManage, setCanManage] = useState(false)
  const [errored, setErrored] = useState(false)

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [conts, setConts] = useState<Record<string, Contributor[]>>({})
  const [payPool, setPayPool] = useState<Pool | null>(null)
  // Inline checkout (collection/fundraiser/concession expand within the card; tickets keep the modal).
  const [inlinePayId, setInlinePayId] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [tierByPool, setTierByPool] = useState<Record<string, string>>({})
  const [qtyByPool, setQtyByPool] = useState<Record<string, number>>({})
  const [cartByPool, setCartByPool] = useState<Record<string, Record<string, number>>>({})
  // For items with choices (variants), tracks the buyer's currently-selected choice per item: poolId → itemId → choice
  const [choiceByPool, setChoiceByPool] = useState<Record<string, Record<string, string>>>({})
  // Fundraiser "give any amount" — the donor's chosen amount per fundraiser pool.
  const [fundAmtByPool, setFundAmtByPool] = useState<Record<string, number>>({})
  const [budgets, setBudgets] = useState<Budget[]>([])
  const [typeFilter, setTypeFilter] = useState<string>('all')
  const [budgetFilter, setBudgetFilter] = useState<string>('all')

  // Capture a distributor token landing on /pay?d=... — store it, then clean the URL.
  // No attribution/tracking shown here; it's carried to Support/Shop via the nav.
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search)
    const d = sp.get('d')
    if (d) {
      try { sessionStorage.setItem('tg_distributor', d) } catch {}
      window.history.replaceState({}, '', window.location.pathname)
    }
  }, [])

  useEffect(() => {
    (async () => {
     try {
      const { data: o } = await supabase.from('orgs').select('*').eq('slug', slug).eq('is_active', true).single()
      if (!o) { setNotFound(true); setLoading(false); return }
      setOrg(o)

      // ── Single-pool focus view (public, shareable — like /go/[id]) ──
      if (focusSlug) {
        let fp: Pool | null = null
        const bySlug = await supabase.from('tailgate_pools').select(SEL).eq('org_id', o.id).eq('is_active', true).eq('slug', focusSlug).maybeSingle()
        fp = bySlug.data as Pool | null
        if (!fp && UUID.test(focusSlug)) {
          const byId = await supabase.from('tailgate_pools').select(SEL).eq('org_id', o.id).eq('is_active', true).eq('id', focusSlug).maybeSingle()
          fp = byId.data as Pool | null
        }
        if (fp) {
          setFocusPool(fp); setPools([fp]); setSelectedId(fp.id); setAccess('granted'); setCanManage(false)
          // Public-safe supporters via SECURITY DEFINER RPC (RLS hides the PII columns).
          const { data: cdata } = await supabase.rpc('pool_supporters', { p_pool_id: fp.id })
          setConts({ [fp.id]: cdata ?? [] })
          setLoading(false)
          return
        }
        // not found → fall through to the gated all-pools list
      }

      // ── All-pools list (PUBLIC — anyone can see what to pay immediately; no sign-in gate) ──
      const { data: { user } } = await supabase.auth.getUser()
      if (user) {
        if (o.owner_id === user.id) setCanManage(true)
        else {
          const { data: m } = await supabase.from('org_members').select('role,status').eq('org_id', o.id).eq('user_id', user.id).maybeSingle()
          if (m && m.status === 'active') setCanManage(m.role === 'org_admin')
        }
      }
      setAccess('granted')
      const { data: p } = await supabase.from('tailgate_pools').select(SEL).eq('org_id', o.id).eq('is_active', true).order('created_at', { ascending: false })
      setPools((p ?? []) as Pool[])
      const { data: ba } = await supabase.from('budget_accounts').select('id,name').eq('org_id', o.id)
      if (ba) setBudgets(ba as Budget[])
      setLoading(false)
     } catch { setErrored(true); setLoading(false) }
    })()
  }, [slug, focusSlug])

  // Page title in focus mode
  useEffect(() => { if (focusPool && org) document.title = `${focusPool.name} — ${org.name}` }, [focusPool, org])

  // Back/forward button: keep the open pool in sync with the URL (list mode only).
  useEffect(() => {
    if (focusPool) return
    function onPop() {
      const m = window.location.pathname.match(/\/pay\/(.+)$/)
      if (m) { const seg = decodeURIComponent(m[1]); const f = pools.find(p => (p.slug || p.id) === seg); setSelectedId(f ? f.id : null) }
      else setSelectedId(null)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [pools, focusPool])

  // Clicking a pool opens its focused view (only that pool + a back link).
  async function toggle(p: Pool) {
    setFocusPool(p)
    setSelectedId(p.id)
    if (!conts[p.id]) {
      const { data } = await supabase.rpc('pool_supporters', { p_pool_id: p.id })
      setConts(prev => ({ ...prev, [p.id]: data ?? [] }))
    }
    window.history.pushState({}, '', `/${slug}/pay/${p.slug || p.id}`)
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  function exitFocus() {
    setFocusPool(null); setSelectedId(null)
    window.history.pushState({}, '', `/${slug}/pay`)
  }
  // Keep the browser back button in sync with focus.
  useEffect(() => {
    const onPop = () => {
      const m = window.location.pathname.match(new RegExp(`^/${slug}/pay/([^/]+)$`))
      if (m) { const fp = pools.find(p => p.slug === m[1] || p.id === m[1]); if (fp) { setFocusPool(fp); setSelectedId(fp.id) } }
      else if (pools.length) { setFocusPool(null); setSelectedId(null) }
      else window.location.reload()
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [slug, pools])

  // Share the readable org page for this pool: /[slug]/pay/[pool] (focuses that pool).
  const poolPath = (p: Pool) => `tailgatepay.com/${slug}/pay/${p.slug || p.id}`
  const poolUrl = (p: Pool) => `https://${poolPath(p)}`
  function copyPool(p: Pool) { navigator.clipboard.writeText(poolUrl(p)); setCopiedId(p.id); setTimeout(() => setCopiedId(null), 2000) }

  if (loading) return (
    <div style={{ minHeight: '100vh', background: '#F0F2F7', fontFamily: "'DM Sans', system-ui, sans-serif" }}>
      <div style={{ maxWidth: 560, margin: '0 auto', padding: '24px 16px 60px' }}>
        <div className="sk" style={{ height: 88, borderRadius: 16, marginBottom: 16 }} />
        {[0, 1].map(i => <div key={i} className="sk" style={{ height: 168, borderRadius: 14, marginBottom: 12 }} />)}
      </div>
      <style>{`.sk{background:linear-gradient(90deg,#E8ECF4,#F4F6FB,#E8ECF4);background-size:200% 100%;animation:skp 1.2s ease-in-out infinite}@keyframes skp{0%{background-position:200% 0}100%{background-position:-200% 0}}`}</style>
    </div>
  )
  if (errored) return (
    <div style={{ minHeight: '100vh', background: '#F0F2F7', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, fontFamily: "'DM Sans', system-ui, sans-serif" }}>
      <div style={{ textAlign: 'center' }}>
        <div style={{ fontSize: 15, fontWeight: 700, color: '#0D1F6E', marginBottom: 12 }}>Couldn&apos;t load pools. Try refreshing.</div>
        <button onClick={() => window.location.reload()} style={{ background: '#2B5CE6', color: '#fff', border: 'none', borderRadius: 10, padding: '10px 20px', fontSize: 13.5, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>Retry</button>
      </div>
    </div>
  )
  if (notFound || !org) return (
    <div style={{ minHeight: '100vh', background: '#F0F2F7', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, fontFamily: "'DM Sans', system-ui, sans-serif" }}>
      <div style={{ textAlign: 'center', maxWidth: 360 }}>
        <div style={{ fontSize: 17, fontWeight: 800, color: '#0D1F6E', marginBottom: 8 }}>&ldquo;{slug}&rdquo; doesn&apos;t exist on Tailgate</div>
        <div style={{ fontSize: 13.5, color: '#64748B', marginBottom: 18 }}>Looking to create an org?</div>
        <Link href="/start" style={{ display: 'inline-block', background: '#2B5CE6', color: '#fff', fontWeight: 700, padding: '11px 22px', borderRadius: 10, fontSize: 14, textDecoration: 'none' }}>Get started free →</Link>
      </div>
    </div>
  )

  // Filters (list mode only): by type and by budget account.
  const typesPresent = Array.from(new Set(pools.map(p => (p.type || '').toLowerCase()).filter(Boolean)))
  const budgetIdsPresent = new Set(pools.map(p => p.budget_account_id).filter(Boolean))
  const budgetChips = budgets.filter(b => budgetIdsPresent.has(b.id))
  const showFilters = !focusPool && (typesPresent.length > 1 || budgetChips.length > 1)
  const listPools = pools.filter(p =>
    (typeFilter === 'all' || (p.type || '').toLowerCase() === typeFilter) &&
    (budgetFilter === 'all' || p.budget_account_id === budgetFilter)
  )
  const visiblePools = focusPool ? [focusPool] : listPools

  const chip = (active: boolean): React.CSSProperties => ({
    flexShrink: 0, padding: '7px 14px', borderRadius: 999, fontSize: 12.5, fontWeight: 700,
    cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap',
    border: active ? '1.5px solid #2B5CE6' : '1.5px solid #E2E8F0',
    background: active ? '#2B5CE6' : '#fff', color: active ? '#fff' : '#475569',
  })

  return (
    <div style={{ minHeight: '100vh', background: '#F0F2F7', fontFamily: "'DM Sans', system-ui, sans-serif" }}>
      <div style={{ maxWidth: 560, margin: '0 auto', padding: '24px 16px 60px' }}>
        <PublicHeader org={org} active="pools" stickyNav shareUrl={focusPool ? `https://tailgatepay.com/${slug}/pay/${focusPool.slug || focusPool.id}` : `https://tailgatepay.com/${slug}/pay`} shareText={shareMessages.org(org.name)} />

        {focusPool ? (
          <div style={{ margin: '16px 0 12px' }}>
            <button onClick={exitFocus} style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, fontWeight: 700, color: '#64748B' }}>← All {org.name} payments</button>
          </div>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 18, marginBottom: 12 }}>
            <div style={{ fontSize: 15, fontWeight: 800, color: '#0D1F6E' }}>Payments &amp; events</div>
          </div>
        )}

        {showFilters && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
            {typesPresent.length > 1 && (
              <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 2 }}>
                <button onClick={() => setTypeFilter('all')} style={chip(typeFilter === 'all')}>All types</button>
                {typesPresent.map(t => <button key={t} onClick={() => setTypeFilter(t)} style={chip(typeFilter === t)}>{typeLabel(t)}</button>)}
              </div>
            )}
            {budgetChips.length > 1 && (
              <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 2 }}>
                <button onClick={() => setBudgetFilter('all')} style={chip(budgetFilter === 'all')}>Organization-wide</button>
                {budgetChips.map(b => <button key={b.id} onClick={() => setBudgetFilter(b.id)} style={chip(budgetFilter === b.id)}>{b.name}</button>)}
              </div>
            )}
          </div>
        )}

        {visiblePools.length === 0 ? (
          <div style={{ background: '#fff', border: '1.5px dashed #E2E8F0', borderRadius: 12, padding: '36px', textAlign: 'center' }}>
            {(typeFilter !== 'all' || budgetFilter !== 'all') ? (
              <>
                <div style={{ fontSize: 14, color: '#94A3B8', marginBottom: 10 }}>No payments match this filter</div>
                <button onClick={() => { setTypeFilter('all'); setBudgetFilter('all') }} style={{ background: 'none', border: 'none', fontSize: 13.5, fontWeight: 700, color: '#2B5CE6', cursor: 'pointer', fontFamily: 'inherit' }}>Clear filters</button>
              </>
            ) : (
              <div style={{ fontSize: 14, color: '#94A3B8' }}>No active payments yet</div>
            )}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {visiblePools.map((p, i) => {
              const ptype = (p.type || '').toLowerCase()
              const isTicket = ptype === 'ticket' || ptype === 'event'   // canonical type is 'event'
              const isEvent = isTicket
              const isConcession = ptype === 'concession'
              const isFundraiser = ptype === 'fundraiser' || ptype === 'donation'
              const menuItems: any[] = isConcession && Array.isArray(p.menu_items) ? p.menu_items : []
              const cart = cartByPool[p.id] || {}
              // Cart keys are the item id, or `id|choice` when the item has variant choices.
              // A chosen variant can add an add-on price on top of the base item price.
              const cartLines = Object.entries(cart).filter(([, q]) => (q || 0) > 0).map(([key, q]) => {
                const [iid, choice] = key.split('|')
                const mi = menuItems.find(x => String(x.id) === iid)
                if (!mi) return null
                const addon = (Array.isArray(mi.options) ? mi.options : []).map((o: any) => typeof o === 'string' ? { name: o, price: 0 } : { name: o?.name || '', price: Number(o?.price) || 0 }).find((o: any) => o.name === choice)?.price || 0
                return { name: choice ? `${mi.name} — ${choice}` : mi.name, price: (Number(mi.price) || 0) + addon, quantity: q }
              }).filter(Boolean) as { name: string; price: number; quantity: number }[]
              const cartTotal = cartLines.reduce((s, l) => s + l.price * l.quantity, 0)
              const cartCount = cartLines.reduce((s, l) => s + l.quantity, 0)
              const tiers: any[] = isTicket && Array.isArray(p.ticket_types) ? p.ticket_types : []
              const minPrice = tiers.length ? Math.min(...tiers.map((t: any) => Number(t.price) || 0)) : 0
              const remaining = isTicket && p.ticket_capacity ? Math.max(0, p.ticket_capacity - (p.tickets_sold || 0)) : null
              const soldOut = !!(isTicket && p.ticket_capacity && (p.tickets_sold || 0) >= p.ticket_capacity)
              const selTierName = tierByPool[p.id] || tiers[0]?.name
              const selTier = tiers.find((t: any) => t.name === selTierName) || tiers[0]
              const tQty = qtyByPool[p.id] || 1
              const ticketTotal = selTier ? (Number(selTier.price) || 0) * tQty : 0
              const collected = Number(p.collected_amount || 0)
              const target = Number(p.target_amount || 0)
              const pct = target > 0 ? Math.min(100, Math.round((collected / target) * 100)) : 0
              const expanded = selectedId === p.id
              const c = conts[p.id] ?? []
              const paidConts = c.filter(x => x.status === 'paid')
              const paid = paidConts.length
              const unpaid = c.length - paid
              const initialsOf = (n?: string | null) => (n || 'A').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase()
              const shareText = `Pay "${p.name}" for ${org.name} on Tailgate`
              const fundAmt = fundAmtByPool[p.id] || 25   // give-any-amount default if none picked
              // Inline checkout that grows within the card (no modal) for non-ticket pools.
              const inlineCheckout = (
                <AnimatePresence>
                  {inlinePayId === p.id && (
                    <motion.div key="inlinepay" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.28, ease: 'easeInOut' }} style={{ overflow: 'hidden' }}>
                      <div style={{ paddingTop: 14 }}>
                        <PoolCheckout
                          pool={isFundraiser ? ({ ...p, amount_per_person: fundAmt } as any) : (p as any)}
                          orgName={org.name}
                          orgSlug={org.slug}
                          cardsEnabled={org.cards_enabled}
                          acceptCash={!!p.accept_cash}
                          collectMessage={isFundraiser}
                          collectPhone={isConcession}
                          concession={isConcession && cartCount > 0 ? { items: cartLines, total: cartTotal } : undefined}
                          ticket={isTicket && selTier ? { type: selTier.name, unitPrice: Number(selTier.price) || 0, quantity: tQty, eventDate: p.event_date, eventLocation: p.event_location } : undefined}
                          onClose={() => setInlinePayId(null)}
                          onPaid={(a) => setPools(prev => prev.map(pl => pl.id === p.id ? { ...pl, collected_amount: (pl.collected_amount || 0) + a } : pl))}
                        />
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              )
              return (
                <motion.div key={p.id} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06, duration: 0.3 }}>
                  <button onClick={() => toggle(p)} style={{ width: '100%', textAlign: 'left', cursor: 'pointer', background: '#fff', border: '1px solid #E8ECF4', borderRadius: expanded ? '14px 14px 0 0' : 14, overflow: 'hidden', display: 'block', padding: 0, fontFamily: 'inherit' }}>
                    <div style={{ display: 'flex', alignItems: 'stretch' }}>
                      {/* Thumbnail — fixed small size on the left (badge overlaid) */}
                      <div style={{ position: 'relative', width: 96, flexShrink: 0, alignSelf: 'stretch', minHeight: 96, background: p.cover_image_url ? `center/cover no-repeat url(${p.cover_image_url})` : (p.cover_gradient || 'linear-gradient(135deg,#0D1F6E,#2B5CE6)') }}>
                        <span style={{ position: 'absolute', top: 8, left: 8, fontSize: 9.5, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.4px', color: '#fff', background: 'rgba(0,0,0,0.38)', padding: '2px 7px', borderRadius: 5 }}>{isEvent ? 'Event' : 'Pool'}</span>
                      </div>
                      {/* Goal / info on the right */}
                      <div style={{ flex: 1, minWidth: 0, padding: '11px 12px 12px 14px', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 5 }}>
                        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                          <div style={{ flex: 1, minWidth: 0, fontSize: 15.5, fontWeight: 800, color: '#0D1F6E', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</div>
                          <span style={{ flexShrink: 0, fontSize: 14.5, fontWeight: 800, color: '#0D1F6E' }}>{isTicket ? (tiers.length ? `from ${usd(minPrice)}` : usd(collected)) : (p.amount_per_person ? usd(Number(p.amount_per_person)) : usd(collected))}</span>
                        </div>
                        <div style={{ fontSize: 12.5, fontWeight: 600, color: '#64748B' }}>{usd(collected)} collected{target > 0 ? ` of ${usd(target)}` : ''}</div>
                        {target > 0 && (
                          <div style={{ height: 6, background: '#F0F2F7', borderRadius: 999, overflow: 'hidden', marginTop: 2 }}>
                            <div style={{ height: '100%', width: `${pct}%`, background: 'linear-gradient(90deg,#0D1F6E,#2B5CE6)', borderRadius: 999 }} />
                          </div>
                        )}
                      </div>
                      {/* Expand chevron */}
                      <div style={{ display: 'flex', alignItems: 'center', paddingRight: 12, flexShrink: 0 }}>
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#94A3B8" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ transform: expanded ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }}><polyline points="6 9 12 15 18 9" /></svg>
                      </div>
                    </div>
                  </button>

                  <AnimatePresence initial={false}>
                    {expanded && (
                      <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.25, ease: 'easeOut' }} style={{ overflow: 'hidden' }}>
                        <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderTop: 'none', borderRadius: '0 0 14px 14px', padding: '4px 16px 16px' }}>
                          {/* Share — link + Copy link on the left, Message + WhatsApp on the right */}
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingTop: 10, marginBottom: 10 }}>
                            <button title="Share" onClick={async () => { if (!await nativeShare({ url: poolUrl(p), text: shareMessages.pool(org.name, p.name), title: p.name })) copyPool(p) }} style={iconBtn('#2B5CE6')}>
                              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><line x1="8.59" y1="13.51" x2="15.42" y2="17.49" /><line x1="15.41" y1="6.51" x2="8.59" y2="10.49" /></svg>
                            </button>
                            <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 6, background: '#F0F4FF', border: '1px solid rgba(43,92,230,0.2)', borderRadius: 999, padding: '5px 5px 5px 12px' }}>
                              <span style={{ flex: 1, minWidth: 0, fontSize: 12, fontWeight: 600, color: '#0D1F6E', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{poolPath(p)}</span>
                              <button onClick={() => copyPool(p)} style={{ flexShrink: 0, WebkitAppearance: 'none', appearance: 'none', background: copiedId === p.id ? '#059669' : '#0D1F6E', color: '#fff', border: 'none', borderRadius: 999, padding: '6px 12px', fontSize: 11.5, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' }}>{copiedId === p.id ? 'Copied!' : 'Copy link'}</button>
                            </div>
                            <a title="Message" href={`sms:?body=${encodeURIComponent(shareText + ' ' + poolUrl(p))}`} style={iconBtn('#059669')}>
                              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 11.5a8.38 8.38 0 01-.9 3.8 8.5 8.5 0 01-7.6 4.7 8.38 8.38 0 01-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 01-.9-3.8 8.5 8.5 0 014.7-7.6 8.38 8.38 0 013.8-.9h.5a8.48 8.48 0 018 8v.5z" /></svg>
                            </a>
                            <a title="WhatsApp" href={`https://wa.me/?text=${encodeURIComponent(shareText + ' ' + poolUrl(p))}`} target="_blank" style={iconBtn('#25D366')}>
                              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 00-8.6 15L2 22l5.2-1.4A10 10 0 1012 2zm0 18a8 8 0 01-4.1-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8 8 0 1112 20zm4.4-5.6c-.2-.1-1.4-.7-1.6-.8-.2-.1-.4-.1-.5.1l-.7.9c-.1.1-.3.2-.5 0a6.6 6.6 0 01-3.2-2.8c-.1-.2 0-.4.1-.5l.4-.5.1-.4v-.4l-.8-1.9c-.2-.4-.4-.4-.6-.4h-.4a1 1 0 00-.7.3 2.8 2.8 0 00-.9 2.1c0 1.3.9 2.5 1.1 2.6.1.2 1.8 2.7 4.3 3.8 2.5 1.1 2.5.7 3 .7.4 0 1.5-.6 1.7-1.2.2-.6.2-1.1.1-1.2 0-.1-.2-.2-.4-.3z" /></svg>
                            </a>
                          </div>
                          {p.description && <p style={{ fontSize: 13, color: '#64748B', lineHeight: 1.5, marginBottom: 12 }}>{p.description}</p>}
                          {isConcession ? (
                            <>
                              {menuItems.length === 0 ? (
                                <div style={{ fontSize: 13, color: '#94A3B8', marginBottom: 12 }}>No items on the menu yet.</div>
                              ) : (
                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12, marginBottom: 12 }}>
                                  {menuItems.filter((mi: any) => mi.available !== false).map((mi: any) => {
                                    const opts: { name: string; price: number }[] = (Array.isArray(mi.options) ? mi.options : []).map((o: any) => typeof o === 'string' ? { name: o, price: 0 } : { name: o?.name || '', price: Number(o?.price) || 0 }).filter((o: any) => o.name)
                                    const hasOpts = opts.length > 0
                                    const choice = hasOpts ? (choiceByPool[p.id]?.[mi.id] ?? opts[0].name) : ''
                                    const key = hasOpts ? `${mi.id}|${choice}` : String(mi.id)
                                    const qty = cart[key] || 0
                                    const addon = hasOpts ? (opts.find(o => o.name === choice)?.price || 0) : 0
                                    const unitPrice = (Number(mi.price) || 0) + addon
                                    return (
                                    <div key={mi.id} style={{ border: '1px solid #E8ECF4', borderRadius: 14, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                                      {mi.image_url ? <div style={{ height: 116, background: `center/cover no-repeat url(${mi.image_url})` }} /> : <div style={{ height: 116, background: '#F0F2F7', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#CBD5E1" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4z" /><path d="M3 6h18" /><path d="M16 10a4 4 0 01-8 0" /></svg></div>}
                                      <div style={{ padding: 12, display: 'flex', flexDirection: 'column', flex: 1 }}>
                                        <div style={{ fontSize: 14.5, fontWeight: 800, color: '#0D1F6E', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{mi.name}</div>
                                        {mi.description && <div style={{ fontSize: 11, color: '#94A3B8', lineHeight: 1.3, marginTop: 1 }}>{mi.description}</div>}
                                        <div style={{ fontSize: 14, fontWeight: 700, color: '#64748B', margin: '4px 0 10px' }}>${unitPrice.toFixed(2)}</div>
                                        {hasOpts && (
                                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                                            {opts.map((o) => {
                                              const active = o.name === choice
                                              return (
                                                <button key={o.name} onClick={() => setChoiceByPool(s => ({ ...s, [p.id]: { ...(s[p.id] || {}), [mi.id]: o.name } }))} style={{ padding: '6px 10px', borderRadius: 999, border: `1.5px solid ${active ? '#0D1F6E' : '#E2E8F0'}`, background: active ? '#0D1F6E' : '#fff', color: active ? '#fff' : '#475569', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>{o.name}{o.price > 0 ? ` +$${Number.isInteger(o.price) ? o.price : o.price.toFixed(2)}` : ''}</button>
                                              )
                                            })}
                                          </div>
                                        )}
                                        <div style={{ marginTop: 'auto' }}>
                                        {qty > 0 ? (
                                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                            <button onClick={() => setCartByPool(s => ({ ...s, [p.id]: { ...(s[p.id] || {}), [key]: Math.max(0, ((s[p.id] || {})[key] || 0) - 1) } }))} style={{ width: 40, height: 40, borderRadius: 10, border: '1.5px solid #E2E8F0', background: '#fff', fontSize: 20, color: '#0D1F6E', cursor: 'pointer' }}>−</button>
                                            <span style={{ fontSize: 17, fontWeight: 800, color: '#0D1F6E' }}>{qty}</span>
                                            <button onClick={() => setCartByPool(s => ({ ...s, [p.id]: { ...(s[p.id] || {}), [key]: ((s[p.id] || {})[key] || 0) + 1 } }))} style={{ width: 40, height: 40, borderRadius: 10, border: '1.5px solid #E2E8F0', background: '#fff', fontSize: 20, color: '#0D1F6E', cursor: 'pointer' }}>+</button>
                                          </div>
                                        ) : (
                                          <button onClick={() => setCartByPool(s => ({ ...s, [p.id]: { ...(s[p.id] || {}), [key]: 1 } }))} style={{ width: '100%', minHeight: 44, background: '#0D1F6E', color: '#fff', border: 'none', borderRadius: 10, padding: '11px', fontSize: 14.5, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>{hasOpts ? `+ Add ${choice}` : '+ Add'}</button>
                                        )}
                                        </div>
                                      </div>
                                    </div>
                                    )
                                  })}
                                </div>
                              )}
                              <button onClick={() => setInlinePayId(inlinePayId === p.id ? null : p.id)} disabled={cartCount === 0} style={{ width: '100%', minHeight: 52, background: cartCount === 0 ? '#CBD5E1' : '#0D1F6E', color: '#fff', border: 'none', borderRadius: 12, padding: '13px', fontSize: 15, fontWeight: 800, cursor: cartCount === 0 ? 'not-allowed' : 'pointer', fontFamily: 'inherit' }}>
                                {cartCount === 0 ? 'Add items to your order' : inlinePayId === p.id ? 'Close' : `Checkout ${cartCount} item${cartCount > 1 ? 's' : ''} · ${usd(cartTotal)} →`}
                              </button>
                              {inlineCheckout}
                            </>
                          ) : isTicket ? (
                            <>
                              <div style={{ marginBottom: 12 }}>
                                {p.event_date && <div style={{ fontSize: 19, fontWeight: 800, color: '#0D1F6E', lineHeight: 1.25 }}>{new Date(p.event_date).toLocaleString(undefined, { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</div>}
                                {p.event_location && <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 14, fontWeight: 600, color: '#475569', marginTop: 5 }}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z" /><circle cx="12" cy="10" r="3" /></svg>{p.event_location}</div>}
                                {remaining != null && <div style={{ display: 'inline-block', marginTop: 8, fontSize: 12.5, fontWeight: 800, padding: '4px 11px', borderRadius: 999, background: soldOut ? '#FEF2F2' : '#FFF7ED', color: soldOut ? '#DC2626' : '#B45309' }}>{soldOut ? 'Sold out' : `Only ${remaining} ticket${remaining === 1 ? '' : 's'} left`}</div>}
                              </div>
                              {soldOut ? (
                                <div style={{ textAlign: 'center', padding: 14, background: '#FEF2F2', color: '#DC2626', fontWeight: 800, borderRadius: 10 }}>Sold out</div>
                              ) : (
                                <>
                                  {tiers.length > 0 && (
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
                                      {tiers.map((t: any) => {
                                        const sel = selTier?.name === t.name
                                        return (
                                          <button key={t.name} onClick={() => setTierByPool(s => ({ ...s, [p.id]: t.name }))} style={{ textAlign: 'left', border: '1.5px solid', borderColor: sel ? '#2B5CE6' : '#E2E8F0', background: sel ? '#EFF4FF' : '#fff', borderRadius: 10, padding: '10px 12px', cursor: 'pointer', fontFamily: 'inherit' }}>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                              <span style={{ fontSize: 14, fontWeight: 700, color: '#0D1F6E' }}>{t.name}</span>
                                              <span style={{ fontSize: 14, fontWeight: 800, color: '#0D1F6E' }}>{usd(Number(t.price) || 0)}</span>
                                            </div>
                                            {t.description && <div style={{ fontSize: 11.5, color: '#64748B', marginTop: 2 }}>{t.description}</div>}
                                          </button>
                                        )
                                      })}
                                    </div>
                                  )}
                                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                                    <span style={{ fontSize: 13, color: '#475569', fontWeight: 600 }}>Quantity</span>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                                      <button onClick={() => setQtyByPool(s => ({ ...s, [p.id]: Math.max(1, tQty - 1) }))} style={{ width: 34, height: 34, borderRadius: 8, border: '1.5px solid #E2E8F0', background: '#fff', fontSize: 18, color: '#0D1F6E', cursor: 'pointer' }}>−</button>
                                      <span style={{ fontSize: 15, fontWeight: 800, color: '#0D1F6E', minWidth: 18, textAlign: 'center' }}>{tQty}</span>
                                      <button onClick={() => setQtyByPool(s => ({ ...s, [p.id]: Math.min(10, remaining != null ? remaining : 10, tQty + 1) }))} style={{ width: 34, height: 34, borderRadius: 8, border: '1.5px solid #E2E8F0', background: '#fff', fontSize: 18, color: '#0D1F6E', cursor: 'pointer' }}>+</button>
                                    </div>
                                  </div>
                                  <button onClick={() => setInlinePayId(inlinePayId === p.id ? null : p.id)} style={{ width: '100%', minHeight: 52, background: '#0D1F6E', color: '#fff', border: 'none', borderRadius: 12, padding: '13px', fontSize: 15, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>
                                    {inlinePayId === p.id ? 'Close' : <>Get {tQty} ticket{tQty > 1 ? 's' : ''} for {usd(ticketTotal)} →</>}
                                  </button>
                                  {inlineCheckout}
                                </>
                              )}
                            </>
                          ) : isFundraiser ? (
                            <>
                              <div style={{ fontSize: 12.5, color: '#94A3B8', marginBottom: 12 }}>
                                <strong style={{ color: '#0D1F6E' }}>{paid}</strong> supporter{paid === 1 ? '' : 's'} · <strong style={{ color: '#059669' }}>{usd(collected)}</strong> raised
                              </div>
                              <SupportersWall contributors={c} />
                              {/* Give any amount — fundraisers have no fixed price */}
                              <div style={{ marginTop: 16 }}>
                                <div style={{ fontSize: 12.5, fontWeight: 700, color: '#0D1F6E', marginBottom: 8 }}>Choose an amount</div>
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                                  {[10, 25, 50, 100, 250].map(amt => {
                                    const on = fundAmt === amt
                                    return (
                                      <button key={amt} onClick={() => setFundAmtByPool(s => ({ ...s, [p.id]: amt }))} style={{ flex: '1 0 auto', minWidth: 60, padding: '10px 12px', borderRadius: 10, border: `1.5px solid ${on ? '#0D1F6E' : '#E2E8F0'}`, background: on ? '#0D1F6E' : '#fff', color: on ? '#fff' : '#0D1F6E', fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>${amt}</button>
                                    )
                                  })}
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', border: '1.5px solid #E2E8F0', borderRadius: 10, overflow: 'hidden' }}>
                                  <span style={{ padding: '12px 14px', background: '#F8FAFF', color: '#94A3B8', fontSize: 15, borderRight: '1px solid #E2E8F0' }}>$</span>
                                  <input inputMode="numeric" placeholder="Other amount" value={fundAmtByPool[p.id] ? String(fundAmtByPool[p.id]) : ''} onChange={e => { const v = parseInt(e.target.value.replace(/[^0-9]/g, ''), 10); setFundAmtByPool(s => ({ ...s, [p.id]: isNaN(v) ? 0 : v })) }} style={{ flex: 1, padding: '12px 14px', border: 'none', outline: 'none', fontSize: 16, fontFamily: 'inherit', color: '#0D1F6E', fontWeight: 700 }} />
                                </div>
                              </div>
                              <button onClick={() => setInlinePayId(inlinePayId === p.id ? null : p.id)} style={{ width: '100%', minHeight: 52, marginTop: 12, background: '#0D1F6E', color: '#fff', border: 'none', borderRadius: 12, padding: '13px', fontSize: 15, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>
                                {inlinePayId === p.id ? 'Close' : `Support with ${usd(fundAmt)} →`}
                              </button>
                              {inlineCheckout}
                            </>
                          ) : (
                            <>
                              <div style={{ fontSize: 12.5, color: '#94A3B8', marginBottom: 12 }}>
                                <strong style={{ color: '#059669' }}>{paid}</strong> paid · <strong style={{ color: '#DC2626' }}>{unpaid}</strong> unpaid · <strong style={{ color: '#0D1F6E' }}>{usd(collected)}</strong> collected
                              </div>
                              <SupportersWall contributors={c} />
                              <button onClick={() => setInlinePayId(inlinePayId === p.id ? null : p.id)} style={{ width: '100%', minHeight: 52, marginTop: 16, background: '#0D1F6E', color: '#fff', border: 'none', borderRadius: 12, padding: '13px', fontSize: 15, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>
                                {inlinePayId === p.id ? 'Close' : `Pay ${p.amount_per_person ? usd(Number(p.amount_per_person)) : ''} →`}
                              </button>
                              {inlineCheckout}
                            </>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>
              )
            })}
          </div>
        )}
      </div>

      {/* Pay bottom sheet */}
      {payPool && (
        <div onClick={() => setPayPool(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.5)', zIndex: 1000, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
          <motion.div initial={{ y: '100%' }} animate={{ y: 0 }} transition={{ duration: 0.3, ease: 'easeOut' }} onClick={e => e.stopPropagation()} style={{ background: '#fff', borderRadius: '18px 18px 0 0', padding: 20, width: '100%', maxWidth: 560, maxHeight: '88vh', overflowY: 'auto', fontFamily: "'DM Sans', system-ui, sans-serif" }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <div style={{ fontSize: 16, fontWeight: 800, color: '#0D1F6E' }}>Pay {payPool.name}</div>
              <button onClick={() => setPayPool(null)} style={{ background: '#F0F2F7', border: 'none', borderRadius: '50%', width: 30, height: 30, cursor: 'pointer', color: '#64748B', fontSize: 16 }}>×</button>
            </div>
            <PoolCheckout pool={payPool} orgName={org.name} orgSlug={org.slug} cardsEnabled={org.cards_enabled} acceptCash={!!payPool.accept_cash}
              collectMessage={['fundraiser', 'donation'].includes((payPool.type || '').toLowerCase())}
              ticket={(() => {
                const pt = (payPool.type || '').toLowerCase()
                if (pt !== 'ticket' && pt !== 'event') return undefined
                const tt = Array.isArray(payPool.ticket_types) ? payPool.ticket_types : []
                const sel = tt.find((x: any) => x.name === (tierByPool[payPool.id] || tt[0]?.name)) || tt[0]
                if (!sel) return undefined
                return { type: sel.name, unitPrice: Number(sel.price) || 0, quantity: qtyByPool[payPool.id] || 1, eventDate: payPool.event_date, eventLocation: payPool.event_location }
              })()}
              concession={(() => {
                if ((payPool.type || '').toLowerCase() !== 'concession') return undefined
                const mi = Array.isArray((payPool as any).menu_items) ? (payPool as any).menu_items : []
                const c = cartByPool[payPool.id] || {}
                const items = Object.entries(c).filter(([, q]) => (q || 0) > 0).map(([k, q]) => {
                  const [iid, choice] = k.split('|')
                  const x = mi.find((y: any) => String(y.id) === iid)
                  if (!x) return null
                  const addon = (Array.isArray(x.options) ? x.options : []).map((o: any) => typeof o === 'string' ? { name: o, price: 0 } : { name: o?.name || '', price: Number(o?.price) || 0 }).find((o: any) => o.name === choice)?.price || 0
                  return { name: choice ? `${x.name} — ${choice}` : x.name, price: (Number(x.price) || 0) + addon, quantity: q }
                }).filter(Boolean) as { name: string; price: number; quantity: number }[]
                if (!items.length) return undefined
                return { items, total: items.reduce((s: number, l: any) => s + l.price * l.quantity, 0) }
              })()}
              onClose={() => setPayPool(null)} onPaid={(a) => setPools(prev => prev.map(pl => pl.id === payPool.id ? { ...pl, collected_amount: (pl.collected_amount || 0) + a } : pl))} />
          </motion.div>
        </div>
      )}
    </div>
  )
}
