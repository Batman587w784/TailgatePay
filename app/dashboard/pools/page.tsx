'use client'
// app/dashboard/pools/page.tsx
// Square pool tiles (Switch/GoFundMe feel) + a detail panel for the selected pool.

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { useIsMobile } from '@/lib/useIsMobile'
import { ShareModal } from '@/components/ShareModal'
import { SmsUsageBar } from '@/components/SmsUsageBar'
import { nativeShare, shareMessages } from '@/lib/share'
import Link from 'next/link'

interface Pool {
  id: string; name: string; type: string
  target_amount: number | null; collected_amount: number; amount_per_person: number | null
  is_active: boolean; due_date: string | null; created_at: string
  cover_gradient: string | null; cover_image_url: string | null; slug: string | null
  ticket_capacity: number | null; tickets_sold: number | null
  budget_account_id: string | null
}
interface Contributor { id: string; name: string | null; amount_paid: number | null; amount_due: number | null; paid_at: string | null; payment_method: string | null; status: string | null; phone: string | null; form_responses: any }

const DEFAULT_GRADIENT = 'linear-gradient(135deg, #0D1F6E 0%, #2B5CE6 100%)'
const poolCover = (p: Pool) => p.cover_image_url ? `url(${p.cover_image_url}) center/cover` : (p.cover_gradient || DEFAULT_GRADIENT)

type Canon = 'collection' | 'fundraiser' | 'event' | 'concession'
function canonicalType(t: string): Canon {
  const x = (t || '').toLowerCase()
  if (/fund|donation|philanthropy/.test(x)) return 'fundraiser'
  if (/event|ticket/.test(x)) return 'event'
  if (/concession/.test(x)) return 'concession'
  return 'collection'
}
const TYPE_COLOR: Record<Canon, string> = { collection: '#2B5CE6', fundraiser: '#059669', event: '#7C3AED', concession: '#B45309' }
const TYPE_LABEL: Record<Canon, string> = { collection: 'Collection', fundraiser: 'Fundraiser', event: 'Event', concession: 'Concession' }
const FILTERS: [string, string][] = [['all', 'All'], ['collection', 'Collections'], ['fundraiser', 'Fundraisers'], ['event', 'Events'], ['concession', 'Concessions']]
const usd = (n: number) => `$${(Number(n) || 0).toLocaleString()}`

export default function PoolsPage() {
  const supabase = createClient()
  const router = useRouter()
  const isMobile = useIsMobile()
  const [pools, setPools] = useState<Pool[]>([])
  const [orgId, setOrgId] = useState('')
  const [orgSlug, setOrgSlug] = useState('')
  const [orgName, setOrgName] = useState('')
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('all')
  const [budgetAccounts, setBudgetAccounts] = useState<{ id: string; name: string }[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [contribs, setContribs] = useState<Contributor[]>([])
  const [loadingC, setLoadingC] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const [copiedDetail, setCopiedDetail] = useState(false)
  // Blast
  const [showBlast, setShowBlast] = useState(false)
  const [blastSeg, setBlastSeg] = useState<'all' | 'unpaid' | 'paid'>('all')
  const [blastMsg, setBlastMsg] = useState('')
  const [blastBusy, setBlastBusy] = useState(false)
  const [blastDone, setBlastDone] = useState('')
  // Cash confirmation
  const [cashBusy, setCashBusy] = useState<string | null>(null)
  const [cashErr, setCashErr] = useState('')

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) { router.push('/start'); return }
      const sres = await fetch('/api/session')
      const { session } = await sres.json().catch(() => ({ session: null }))
      if (!session?.org) { router.push('/start'); return }
      setOrgId(session.org.id); setOrgSlug(session.org.slug); setOrgName(session.org.name || '')
      const { data } = await supabase.from('tailgate_pools').select('id, name, type, target_amount, collected_amount, amount_per_person, is_active, due_date, created_at, cover_gradient, cover_image_url, slug, ticket_capacity, tickets_sold, budget_account_id').eq('org_id', session.org.id).order('created_at', { ascending: false })
      setPools(data ?? [])
      setLoading(false)
      const { data: accts } = await supabase.from('budget_accounts').select('id, name').eq('org_id', session.org.id).order('created_at', { ascending: true })
      setBudgetAccounts(accts ?? [])
    })()
  }, [])

  async function assignBudget(poolId: string, accountId: string) {
    setPools(prev => prev.map(p => p.id === poolId ? { ...p, budget_account_id: accountId || null } : p))
    await supabase.from('tailgate_pools').update({ budget_account_id: accountId || null }).eq('id', poolId)
  }

  useEffect(() => {
    if (!selectedId) { setContribs([]); return }
    setLoadingC(true)
    ;(async () => {
      const { data } = await supabase.from('pool_contributors').select('id, name, amount_paid, amount_due, paid_at, payment_method, status, phone, form_responses').eq('pool_id', selectedId).order('paid_at', { ascending: false, nullsFirst: false })
      setContribs(data ?? [])
      setLoadingC(false)
    })()
  }, [selectedId])

  async function resolveCash(c: Contributor, action: 'confirm' | 'reject') {
    setCashBusy(c.id); setCashErr('')
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const res = await fetch('/api/pools/confirm-cash', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}) },
        body: JSON.stringify({ contributor_id: c.id, action }),
      })
      const d = await res.json()
      if (!res.ok) throw new Error(d.error || 'Failed')
      if (action === 'reject') {
        setContribs(prev => prev.filter(x => x.id !== c.id))
      } else {
        const amt = Number(c.amount_due) || 0
        setContribs(prev => prev.map(x => x.id === c.id ? { ...x, status: 'paid', amount_paid: amt, paid_at: new Date().toISOString() } : x))
        setPools(prev => prev.map(p => p.id === selectedId ? { ...p, collected_amount: (p.collected_amount || 0) + amt } : p))
      }
    } catch (e: any) { setCashErr(e.message || 'Could not update entry') } finally { setCashBusy(null) }
  }

  function orderSummary(c: Contributor): string | null {
    const fr = c.form_responses
    if (fr?.cart && Array.isArray(fr.cart)) return fr.cart.map((l: any) => `${l.quantity}× ${l.name}`).join(', ')
    if (fr?.ticket_type) return `${fr.quantity || 1}× ${fr.ticket_type}`
    return null
  }

  async function togglePoolActive(pool: Pool, e?: React.MouseEvent) {
    e?.stopPropagation()
    const next = !pool.is_active
    setPools(prev => prev.map(p => p.id === pool.id ? { ...p, is_active: next } : p))
    await supabase.from('tailgate_pools').update({ is_active: next }).eq('id', pool.id)
  }

  async function sendBlast() {
    if (!selected || !blastMsg.trim()) return
    setBlastBusy(true); setBlastDone('')
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const res = await fetch('/api/sms/blast', {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}) },
        body: JSON.stringify({ org_id: orgId, pool_id: selected.id, segment: blastSeg, message: blastMsg }),
      })
      const d = await res.json()
      if (!res.ok) throw new Error(d.error || 'Failed')
      setBlastDone(`Sent to ${d.sent ?? 0} ${(d.sent ?? 0) === 1 ? 'person' : 'people'}.`)
      setTimeout(() => { setShowBlast(false); setBlastMsg(''); setBlastDone('') }, 2200)
    } catch (e: any) { setBlastDone(e.message) } finally { setBlastBusy(false) }
  }

  const totalCollected = pools.reduce((s, p) => s + (p.collected_amount ?? 0), 0)
  const activePools = pools.filter(p => p.is_active)
  const visible = filter === 'all' ? pools : pools.filter(p => canonicalType(p.type) === filter)
  const selected = pools.find(p => p.id === selectedId) || null
  // Share the readable org page for this pool: /[slug]/pay/[pool] (focuses that pool).
  const link = (p: Pool) => `tailgatepay.com/${orgSlug}/pay/${p.slug || p.id}`

  function shareLink(p: Pool) {
    const url = `https://${link(p)}`
    if (navigator.share) navigator.share({ title: p.name, url }).catch(() => {})
    else navigator.clipboard.writeText(url)
  }

  // Per-type stats for the detail panel
  function statsFor(p: Pool) {
    const ct = canonicalType(p.type)
    const paid = contribs.filter(c => c.status === 'paid').length
    if (ct === 'event') return [{ k: 'Tickets sold', v: `${p.tickets_sold || 0}${p.ticket_capacity ? ` / ${p.ticket_capacity}` : ''}` }, { k: 'Revenue', v: usd(p.collected_amount) }]
    if (ct === 'concession') return [{ k: 'Orders', v: String(paid) }, { k: 'Revenue', v: usd(p.collected_amount) }]
    if (ct === 'fundraiser') return [{ k: 'Donors', v: String(paid) }, { k: 'Raised', v: usd(p.collected_amount) }]
    return [{ k: 'Paid', v: String(paid) }, { k: 'Unpaid', v: String(contribs.filter(c => c.status === 'unpaid').length) }, { k: 'Collected', v: usd(p.collected_amount) }]
  }

  function methodBadge(c: Contributor) {
    const cash = c.payment_method === 'cash'
    if (cash) return <span style={{ ...badge, background: '#FFFBEB', color: '#B45309' }}>{c.status === 'paid' ? 'Cash · collected' : 'Cash · needs collection'}</span>
    if (c.status === 'paid') return <span style={{ ...badge, background: '#ECFDF5', color: '#059669' }}>Paid</span>
    return <span style={{ ...badge, background: '#FEF2F2', color: '#DC2626' }}>Unpaid</span>
  }

  const blastCount = contribs.filter(c => (blastSeg === 'all' || c.status === (blastSeg === 'unpaid' ? 'unpaid' : 'paid')) && c.phone).length
  const pendingCash = contribs.filter(c => c.status === 'cash_pending')
  const otherContribs = contribs.filter(c => c.status !== 'cash_pending')

  return (
    <div style={{ padding: isMobile ? '18px 14px' : '24px 28px', fontFamily: "'DM Sans', system-ui, sans-serif" }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20, gap: 12 }}>
        <div style={{ minWidth: 0 }}>
          <h1 style={{ fontSize: 22, fontWeight: 800, color: '#0D1F6E', marginBottom: 4 }}>Payments</h1>
          <p style={{ fontSize: 13, color: '#64748B' }}>Named money buckets for every payment need</p>
        </div>
        <Link href="/dashboard/pools/new" style={{ flexShrink: 0, background: '#0D1F6E', color: '#fff', padding: '10px 18px', borderRadius: 9, fontSize: 13.5, fontWeight: 700, textDecoration: 'none', whiteSpace: 'nowrap' }}>+ New</Link>
      </div>

      {/* Stats */}
      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(3, 1fr)' : 'repeat(3, 1fr)', gap: isMobile ? 8 : 12, marginBottom: 18 }}>
        {[
          { label: 'Collected', value: usd(totalCollected), color: '#059669' },
          { label: 'Active', value: String(activePools.length), color: '#0D1F6E' },
          { label: 'Total', value: String(pools.length), color: '#2B5CE6' },
        ].map(s => (
          <div key={s.label} style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, padding: isMobile ? '12px 10px' : 16 }}>
            <div style={{ fontSize: isMobile ? 9.5 : 11, color: '#94A3B8', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.3px', marginBottom: 6 }}>{s.label}</div>
            <div style={{ fontSize: isMobile ? 19 : 26, fontWeight: 800, color: s.color }}>{s.value}</div>
          </div>
        ))}
      </div>

      {/* Filter pills — horizontal scroll on mobile */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 18, flexWrap: isMobile ? 'nowrap' : 'wrap', overflowX: isMobile ? 'auto' : 'visible', WebkitOverflowScrolling: 'touch' }}>
        {FILTERS.map(([id, lbl]) => (
          <button key={id} onClick={() => setFilter(id)} style={{ flexShrink: 0, padding: '8px 14px', borderRadius: 999, border: 'none', cursor: 'pointer', fontSize: 12.5, fontWeight: 700, fontFamily: 'inherit', background: filter === id ? '#0D1F6E' : '#fff', color: filter === id ? '#fff' : '#64748B', boxShadow: filter === id ? 'none' : '0 0 0 1px #E8ECF4' }}>{lbl}</button>
        ))}
      </div>

      {loading ? (
        <div style={{ textAlign: 'center', padding: '60px 0', color: '#94A3B8' }}>Loading pools…</div>
      ) : pools.length === 0 ? (
        <div style={{ background: '#fff', border: '1.5px dashed #E2E8F0', borderRadius: 12, padding: 48, textAlign: 'center' }}>
          <div style={{ fontSize: 16, fontWeight: 700, color: '#0D1F6E', marginBottom: 6 }}>No payments yet</div>
          <div style={{ fontSize: 13, color: '#94A3B8', marginBottom: 20 }}>Create a payment to start collecting from your members.</div>
          <Link href="/dashboard/pools/new" style={{ background: '#0D1F6E', color: '#fff', padding: '10px 20px', borderRadius: 9, fontSize: 13.5, fontWeight: 700, textDecoration: 'none' }}>Create your first payment →</Link>
        </div>
      ) : (
        <div style={{ display: 'flex', gap: 18, alignItems: 'flex-start', flexWrap: 'wrap' }}>
          {/* Tile grid */}
          <div style={{ flex: '1 1 420px', display: 'grid', gridTemplateColumns: isMobile ? 'repeat(2, 1fr)' : 'repeat(auto-fill, minmax(190px, 1fr))', gap: isMobile ? 12 : 14 }}>
            {visible.map(p => {
              const ct = canonicalType(p.type)
              return (
                <button key={p.id} onClick={() => setSelectedId(p.id)} style={{ position: 'relative', aspectRatio: '1 / 1', borderRadius: 14, overflow: 'hidden', cursor: 'pointer', border: selectedId === p.id ? '2.5px solid #0D1F6E' : 'none', padding: 0, background: poolCover(p), fontFamily: 'inherit', boxShadow: '0 2px 8px rgba(13,31,110,0.1)', filter: p.is_active ? 'none' : 'grayscale(0.9)', opacity: p.is_active ? 1 : 0.55, transition: 'filter 0.2s, opacity 0.2s' }}>
                  <span style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(0,0,0,0.72) 0%, rgba(0,0,0,0.05) 55%, transparent 100%)' }} />
                  <span onClick={(e) => togglePoolActive(p, e)} title={p.is_active ? 'Active — tap to pause' : 'Paused — tap to activate'} style={{ position: 'absolute', top: 8, left: 8, width: 30, height: 18, borderRadius: 999, background: p.is_active ? '#059669' : 'rgba(255,255,255,0.7)', display: 'inline-block' }}>
                    <span style={{ position: 'absolute', top: 2, left: p.is_active ? 14 : 2, width: 14, height: 14, borderRadius: '50%', background: '#fff', transition: 'left 0.15s', boxShadow: '0 1px 2px rgba(0,0,0,0.25)' }} />
                  </span>
                  <span style={{ position: 'absolute', top: 8, right: 8, fontSize: 9.5, fontWeight: 800, padding: '2px 7px', borderRadius: 5, background: 'rgba(255,255,255,0.9)', color: TYPE_COLOR[ct], textTransform: 'uppercase' }}>{TYPE_LABEL[ct]}</span>
                  <span style={{ position: 'absolute', left: 10, right: 10, bottom: 10, textAlign: 'left' }}>
                    <span style={{ display: 'block', fontSize: 14, fontWeight: 800, color: '#fff', textShadow: '0 1px 4px rgba(0,0,0,0.5)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
                    <span style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'rgba(255,255,255,0.85)' }}>{usd(p.collected_amount)} collected</span>
                  </span>
                </button>
              )
            })}
          </div>

          {/* Detail panel — sticky side panel on desktop, full-screen slide-over on mobile */}
          {(!isMobile || selected) && (
          <div style={isMobile
            ? { position: 'fixed', inset: 0, zIndex: 1300, background: '#fff', overflowY: 'auto', WebkitOverflowScrolling: 'touch' }
            : { flex: '1 1 460px', maxWidth: 680, position: 'sticky', top: 16, background: '#fff', border: '1px solid #E8ECF4', borderRadius: 18, padding: 30, minHeight: 420 }}>
            {isMobile && (
              <div style={{ position: 'sticky', top: 0, background: '#fff', borderBottom: '1px solid #E8ECF4', padding: '8px 12px', display: 'flex', alignItems: 'center', zIndex: 2 }}>
                <button onClick={() => setSelectedId(null)} style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: 14, fontWeight: 700, color: '#0D1F6E', padding: '8px 4px', minHeight: 44 }}>← Back to payments</button>
              </div>
            )}
            <div style={{ padding: isMobile ? '16px 14px 48px' : 0 }}>
            {!selected ? (
              <div style={{ textAlign: 'center', padding: '90px 16px', color: '#94A3B8' }}>
                <svg width="50" height="50" viewBox="0 0 24 24" fill="none" stroke="#CBD5E1" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={{ margin: '0 auto 14px', display: 'block' }}><circle cx="12" cy="12" r="9" /><path d="M12 8v8M8 12h8" /></svg>
                <div style={{ fontSize: 15.5, fontWeight: 600 }}>Select a pool to see details</div>
              </div>
            ) : (
              <>
                <div style={{ display: 'flex', gap: 14, alignItems: 'center', marginBottom: 16 }}>
                  <div style={{ width: 64, height: 64, borderRadius: 12, flexShrink: 0, background: poolCover(selected) }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 20, fontWeight: 800, color: '#0D1F6E', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{selected.name}</div>
                    <span style={{ fontSize: 10.5, fontWeight: 800, padding: '2px 7px', borderRadius: 5, background: '#F0F2F7', color: TYPE_COLOR[canonicalType(selected.type)], textTransform: 'uppercase' }}>{TYPE_LABEL[canonicalType(selected.type)]}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                    {/* Text blast — tucked into the top-right as an icon */}
                    <button title="Text blast all contributors" onClick={() => { setBlastSeg('all'); setBlastMsg(''); setShowBlast(true); setBlastDone('') }} style={{ WebkitAppearance: 'none', appearance: 'none', boxSizing: 'border-box', padding: 0, flexShrink: 0, background: '#EEF3FF', border: 'none', borderRadius: '50%', width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: '#2B5CE6' }}>
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m3 11 18-5v12L3 14v-3z" /><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" /></svg>
                    </button>
                    <button onClick={() => setSelectedId(null)} style={{ WebkitAppearance: 'none', appearance: 'none', boxSizing: 'border-box', padding: 0, flexShrink: 0, background: '#F0F2F7', border: 'none', borderRadius: '50%', width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center', lineHeight: 1, cursor: 'pointer', color: '#64748B', fontSize: 19 }}>×</button>
                  </div>
                </div>

                {selected.target_amount && (
                  <div style={{ marginBottom: 14 }}>
                    <div style={{ height: 8, background: '#F0F2F7', borderRadius: 4, overflow: 'hidden' }}><div style={{ height: '100%', width: `${Math.min(100, Math.round((selected.collected_amount / selected.target_amount) * 100))}%`, background: 'linear-gradient(90deg,#0D1F6E,#2B5CE6)' }} /></div>
                    <div style={{ fontSize: 12, color: '#94A3B8', marginTop: 5 }}>{usd(selected.collected_amount)} of {usd(selected.target_amount)} goal</div>
                  </div>
                )}

                <div style={{ display: 'flex', gap: 30, marginBottom: 22, flexWrap: 'wrap' }}>
                  {statsFor(selected).map(s => (
                    <div key={s.k}><div style={{ fontSize: 11, color: '#94A3B8', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.3px' }}>{s.k}</div><div style={{ fontSize: 28, fontWeight: 800, color: '#0D1F6E' }}>{s.v}</div></div>
                  ))}
                </div>

                {budgetAccounts.length > 0 && (
                  <div style={{ marginBottom: 16 }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.3px', marginBottom: 6 }}>Budget account</div>
                    <select value={selected.budget_account_id || ''} onChange={e => assignBudget(selected.id, e.target.value)} style={{ width: '100%', padding: '10px 12px', border: '1.5px solid #E2E8F0', borderRadius: 10, fontSize: 14, fontFamily: 'inherit', color: '#0F172A', background: '#fff', outline: 'none' }}>
                      <option value="">General balance</option>
                      {budgetAccounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                    </select>
                  </div>
                )}

                {/* Primary actions — Share + Copy are front-and-center */}
                <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                  <button onClick={async () => { if (selected && !await nativeShare({ url: `https://${link(selected)}`, text: shareMessages.pool(orgName || selected.name, selected.name), title: selected.name })) setShareOpen(true) }} style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, background: '#2B5CE6', color: '#fff', border: 'none', borderRadius: 10, padding: '11px', fontSize: 13.5, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><line x1="8.59" y1="13.51" x2="15.42" y2="17.49" /><line x1="15.41" y1="6.51" x2="8.59" y2="10.49" /></svg>
                    Share
                  </button>
                  <button onClick={() => { navigator.clipboard.writeText(`https://${link(selected)}`); setCopiedDetail(true); setTimeout(() => setCopiedDetail(false), 2000) }} style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, background: copiedDetail ? '#ECFDF5' : '#fff', color: copiedDetail ? '#059669' : '#0D1F6E', border: `1.5px solid ${copiedDetail ? '#A7F3D0' : '#2B5CE6'}`, borderRadius: 10, padding: '11px', fontSize: 13.5, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>
                    {copiedDetail ? 'Copied!' : 'Copy link'}
                  </button>
                </div>
                <Link href={`/dashboard/pools/${selected.id}`} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, background: '#0D1F6E', color: '#fff', borderRadius: 10, padding: '11px', fontSize: 13.5, fontWeight: 800, textDecoration: 'none', marginBottom: 12 }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" /></svg>
                  Edit payment
                </Link>

                {/* Secondary actions */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
                  <a href={`/${orgSlug}/pay/${selected.slug || selected.id}`} target="_blank" style={{ ...actBtn, textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}>View page →</a>
                  <button onClick={() => { setBlastSeg('unpaid'); setBlastMsg(`Reminder: your payment for ${selected.name} is due.`); setShowBlast(true); setBlastDone('') }} style={{ ...actBtn, display: 'inline-flex', alignItems: 'center' }}>Send reminder</button>
                </div>

                {/* Open / closed — a switch, like the toggles elsewhere */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '12px 14px', background: '#F8FAFF', border: '1px solid #E8ECF4', borderRadius: 12, marginBottom: 16 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 700, color: '#0D1F6E' }}>{selected.is_active ? 'Payment is open' : 'Payment is closed'}</div>
                    <div style={{ fontSize: 11.5, color: '#94A3B8' }}>{selected.is_active ? 'Accepting payments now' : 'No longer accepting payments'}</div>
                  </div>
                  <button onClick={() => togglePoolActive(selected)} title={selected.is_active ? 'Close payment' : 'Reopen payment'} aria-label="Toggle payment open" style={{ WebkitAppearance: 'none', appearance: 'none', boxSizing: 'border-box', padding: 0, position: 'relative', flexShrink: 0, width: 46, minWidth: 46, height: 28, borderRadius: 999, border: 'none', cursor: 'pointer', background: selected.is_active ? '#059669' : '#CBD5E1', transition: 'background 0.15s' }}>
                    <span style={{ position: 'absolute', top: 3, left: selected.is_active ? 21 : 3, width: 22, height: 22, borderRadius: '50%', background: '#fff', transition: 'left 0.15s' }} />
                  </button>
                </div>

                {/* Unconfirmed cash — a cashier confirms collection or rejects duplicates */}
                {pendingCash.length > 0 && (
                  <div style={{ background: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: 12, padding: 14, marginBottom: 16 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 10 }}>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#B45309" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="6" width="20" height="12" rx="2" /><circle cx="12" cy="12" r="2.5" /></svg>
                      <span style={{ fontSize: 11.5, fontWeight: 800, color: '#B45309', textTransform: 'uppercase', letterSpacing: '0.4px' }}>Unconfirmed cash · {pendingCash.length}</span>
                    </div>
                    <div style={{ fontSize: 12, color: '#92400E', marginBottom: 10, lineHeight: 1.4 }}>Confirm once you&apos;ve collected the cash, or reject duplicates. Only confirmed cash counts toward totals.</div>
                    {cashErr && <div style={{ fontSize: 12, color: '#DC2626', marginBottom: 8 }}>{cashErr}</div>}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {pendingCash.map(c => {
                        const summ = orderSummary(c)
                        return (
                          <div key={c.id} style={{ background: '#fff', border: '1px solid #FDE68A', borderRadius: 10, padding: '10px 12px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontSize: 13.5, fontWeight: 700, color: '#0D1F6E', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name || 'Someone'}</div>
                                {summ && <div style={{ fontSize: 11.5, color: '#92400E', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{summ}</div>}
                              </div>
                              <div style={{ fontSize: 14, fontWeight: 800, color: '#B45309', flexShrink: 0 }}>{usd(c.amount_due ?? 0)}</div>
                            </div>
                            <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                              <button disabled={cashBusy === c.id} onClick={() => resolveCash(c, 'confirm')} style={{ flex: 1, background: cashBusy === c.id ? '#86EFAC' : '#059669', color: '#fff', border: 'none', borderRadius: 8, padding: '8px', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>{cashBusy === c.id ? '…' : 'Confirm collected'}</button>
                              <button disabled={cashBusy === c.id} onClick={() => resolveCash(c, 'reject')} style={{ flex: '0 0 auto', background: '#fff', color: '#DC2626', border: '1.5px solid #FECACA', borderRadius: 8, padding: '8px 14px', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>Reject</button>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}

                {/* Contributors */}
                <div style={{ fontSize: 11.5, fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.4px', marginBottom: 8 }}>Payments</div>
                {loadingC ? <div style={{ fontSize: 12.5, color: '#94A3B8' }}>Loading…</div> : otherContribs.length === 0 ? <div style={{ fontSize: 12.5, color: '#94A3B8' }}>No payments yet.</div> : (
                  <div style={{ maxHeight: 320, overflowY: 'auto' }}>
                    {otherContribs.map(c => (
                      <div key={c.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '8px 0', borderBottom: '1px solid #F1F5F9' }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 600, color: '#0D1F6E', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name || 'Someone'}</div>
                          <div style={{ fontSize: 11, color: '#94A3B8' }}>{c.paid_at ? new Date(c.paid_at).toLocaleDateString() : '—'}</div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontSize: 13, fontWeight: 700, color: '#0D1F6E' }}>{usd(c.amount_paid ?? c.amount_due ?? 0)}</div>
                          {methodBadge(c)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
            </div>
          </div>
          )}
        </div>
      )}

      {/* Share sheet — QR banner + link preview + native "More" */}
      {selected && <ShareModal open={shareOpen} onClose={() => setShareOpen(false)} url={`https://${link(selected)}`} orgName={orgName || selected.name} headline={selected.name} imageUrl={selected.cover_image_url || undefined} shareText={shareMessages.pool(orgName || selected.name, selected.name)} title="Share this pool" />}

      {/* Per-pool blast modal */}
      {showBlast && selected && (
        <div onClick={() => setShowBlast(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.5)', zIndex: 1100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div onClick={e => e.stopPropagation()} style={{ background: '#fff', borderRadius: 16, padding: 22, width: '100%', maxWidth: 420 }}>
            <div style={{ fontSize: 16, fontWeight: 800, color: '#0D1F6E', marginBottom: 4 }}>Message contributors of {selected.name}</div>
            <div style={{ fontSize: 12.5, color: '#64748B', marginBottom: 14 }}>Sending to {blastCount} {blastCount === 1 ? 'person' : 'people'}</div>
            {orgId && <SmsUsageBar orgId={orgId} />}
            <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
              {(['all', 'unpaid', 'paid'] as const).map(s => (
                <button key={s} onClick={() => setBlastSeg(s)} style={{ flex: 1, padding: '8px', borderRadius: 8, border: 'none', cursor: 'pointer', fontSize: 12.5, fontWeight: 700, fontFamily: 'inherit', textTransform: 'capitalize', background: blastSeg === s ? '#0D1F6E' : '#F0F2F7', color: blastSeg === s ? '#fff' : '#64748B' }}>{s === 'all' ? 'All' : s === 'unpaid' ? 'Unpaid only' : 'Paid only'}</button>
              ))}
            </div>
            <textarea value={blastMsg} maxLength={160} onChange={e => setBlastMsg(e.target.value)} placeholder="Your message…" style={{ width: '100%', height: 90, padding: '12px 14px', border: '1.5px solid #E2E8F0', borderRadius: 10, fontSize: 14, fontFamily: 'inherit', color: '#0F172A', outline: 'none', boxSizing: 'border-box', resize: 'vertical' }} />
            <div style={{ fontSize: 11, color: '#94A3B8', textAlign: 'right', marginBottom: 12 }}>{blastMsg.length}/160</div>
            {blastDone && <div style={{ fontSize: 12.5, color: blastDone.startsWith('Sent') ? '#059669' : '#DC2626', marginBottom: 10 }}>{blastDone}</div>}
            <button onClick={sendBlast} disabled={blastBusy || !blastMsg.trim() || blastCount === 0} style={{ width: '100%', padding: '12px', borderRadius: 10, border: 'none', background: blastBusy || !blastMsg.trim() || blastCount === 0 ? '#94A3B8' : '#0D1F6E', color: '#fff', fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>{blastBusy ? 'Sending…' : 'Send blast →'}</button>
          </div>
        </div>
      )}
    </div>
  )
}

const actBtn: React.CSSProperties = { WebkitAppearance: 'none', appearance: 'none', boxSizing: 'border-box', fontSize: 12, fontWeight: 700, color: '#0D1F6E', background: '#F0F2F7', border: 'none', borderRadius: 8, padding: '7px 11px', cursor: 'pointer', fontFamily: 'inherit', lineHeight: 1.4 }
const badge: React.CSSProperties = { display: 'inline-block', fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 5, marginTop: 2 }
