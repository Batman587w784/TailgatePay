'use client'
// components/PoolDetailView.tsx
// Full pool/event detail shown on /go/[id] (direct pool links).
// Header + progress + contributor list (or empty state) + Pay (inline Stripe) + Log cash.

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { motion } from 'framer-motion'
import { PoolCheckout } from './InlineCheckoutForm'

export interface DetailOrg {
  id: string; name: string; slug: string
  shop_enabled?: boolean; cards_enabled?: boolean
}
export interface DetailPool {
  id: string; org_id: string; name: string; description: string | null; type: string | null
  amount_per_person: number | null; target_amount: number | null; collected_amount: number | null
  cover_image_url: string | null; cover_gradient: string | null; accept_cash?: boolean
}
interface Contributor { id: string; name: string | null; status: string | null; amount_paid: number | null; payment_method: string | null }

const usd = (n: number) => `$${n.toLocaleString(undefined, { maximumFractionDigits: 0 })}`
const METHOD = (m: string | null): { label: string; color: string; bg: string } => {
  if (m === 'cash') return { label: 'Cash', color: '#B45309', bg: '#FFFBEB' }
  if (m === 'us_bank_account' || m === 'ach' || m === 'bank') return { label: 'Bank', color: '#475569', bg: '#F1F5F9' }
  return { label: 'Card', color: '#2B5CE6', bg: '#EEF1FC' }
}

export function PoolDetailView({ org, pool, backHref, backLabel = 'Back' }: { org: DetailOrg; pool: DetailPool; backHref: string; backLabel?: string }) {
  const supabase = createClient()
  const [contributors, setContributors] = useState<Contributor[]>([])
  const [collected, setCollected] = useState(Number(pool.collected_amount || 0))
  const [showPay, setShowPay] = useState(false)
  const [showCash, setShowCash] = useState(false)
  const [copied, setCopied] = useState(false)

  const directLink = `tailgatepay.com/go/${pool.id}`
  const isEvent = (pool.type || '').toLowerCase() === 'event'
  const target = Number(pool.target_amount || 0)
  const pct = target > 0 ? Math.min(100, Math.round((collected / target) * 100)) : 0
  const paid = contributors.filter(c => c.status === 'paid')

  async function loadContributors() {
    const { data } = await supabase
      .from('pool_contributors')
      .select('id,name,status,amount_paid,payment_method')
      .eq('pool_id', pool.id).order('paid_at', { ascending: false })
    setContributors(data ?? [])
  }
  useEffect(() => { loadContributors() }, [pool.id])

  const copyDirect = () => { navigator.clipboard.writeText(`https://${directLink}`); setCopied(true); setTimeout(() => setCopied(false), 2000) }

  return (
    <div style={{ minHeight: '100vh', background: '#F0F2F7', fontFamily: "'DM Sans', system-ui, sans-serif" }}>
      <div style={{ maxWidth: 560, margin: '0 auto', padding: '18px 16px 90px' }}>
        <Link href={backHref} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 700, color: '#64748B', textDecoration: 'none', marginBottom: 14 }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6" /></svg>
          {backLabel}
        </Link>

        <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 16, overflow: 'hidden' }}>
          <div style={{ height: 130, background: pool.cover_image_url ? `center/cover no-repeat url(${pool.cover_image_url})` : (pool.cover_gradient || 'linear-gradient(135deg,#0D1F6E,#2B5CE6)') }} />
          <div style={{ padding: '18px 20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <span style={{ fontSize: 10.5, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.4px', color: isEvent ? '#B45309' : '#2B5CE6', background: isEvent ? '#FFFBEB' : '#EEF1FC', padding: '2px 8px', borderRadius: 5 }}>{isEvent ? 'Event' : 'Collection'}</span>
            </div>
            <h1 style={{ fontSize: 21, fontWeight: 800, color: '#0D1F6E', marginBottom: 4 }}>{pool.name}</h1>
            {pool.description && <p style={{ fontSize: 13.5, color: '#64748B', lineHeight: 1.5, marginBottom: 12 }}>{pool.description}</p>}

            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 8 }}>
              <span style={{ fontSize: 22, fontWeight: 800, color: '#0D1F6E' }}>{usd(collected)}</span>
              {pool.amount_per_person ? <span style={{ fontSize: 13, color: '#94A3B8' }}>{usd(Number(pool.amount_per_person))} per person</span>
                : target > 0 && <span style={{ fontSize: 13, color: '#94A3B8' }}>of {usd(target)} goal</span>}
            </div>
            {target > 0 && (
              <div style={{ height: 10, background: '#F0F2F7', borderRadius: 5, overflow: 'hidden', marginTop: 8 }}>
                <div style={{ height: '100%', width: `${pct}%`, background: 'linear-gradient(90deg,#0D1F6E,#2B5CE6)', borderRadius: 5 }} />
              </div>
            )}
          </div>
        </div>

        {/* Contributors */}
        <div style={{ marginTop: 16, background: '#fff', border: '1px solid #E8ECF4', borderRadius: 16, padding: '18px 20px' }}>
          {paid.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '14px 0' }}>
              <div style={{ width: 40, height: 40, borderRadius: '50%', background: '#F0F2F7', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', marginBottom: 10 }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" /><circle cx="9" cy="7" r="4" /></svg>
              </div>
              <div style={{ fontSize: 14, fontWeight: 700, color: '#0D1F6E', marginBottom: 4 }}>No payments yet</div>
              <div style={{ fontSize: 12.5, color: '#94A3B8', marginBottom: 12 }}>Share this collection to start collecting</div>
              <button onClick={copyDirect} style={{ fontSize: 12.5, fontWeight: 700, color: '#2B5CE6', background: '#EEF3FF', border: 'none', padding: '8px 14px', borderRadius: 8, cursor: 'pointer', fontFamily: 'inherit' }}>{copied ? 'Link copied!' : 'Copy direct link'}</button>
            </div>
          ) : (
            <>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                <div style={{ fontSize: 14, fontWeight: 800, color: '#0D1F6E' }}>{paid.length} payment{paid.length === 1 ? '' : 's'}</div>
                <button onClick={copyDirect} style={{ fontSize: 12, fontWeight: 700, color: '#2B5CE6', background: 'none', border: 'none', cursor: 'pointer' }}>{copied ? 'Copied!' : 'Copy link'}</button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {paid.map(c => {
                  const m = METHOD(c.payment_method)
                  return (
                    <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div style={{ width: 30, height: 30, borderRadius: '50%', background: '#EEF1FC', color: '#0D1F6E', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700, flexShrink: 0 }}>{(c.name || '?').charAt(0).toUpperCase()}</div>
                      <div style={{ flex: 1, fontSize: 13, fontWeight: 600, color: '#0D1F6E' }}>{c.name || 'Anonymous'}</div>
                      <span style={{ fontSize: 10.5, fontWeight: 700, padding: '2px 7px', borderRadius: 5, background: m.bg, color: m.color }}>{m.label}</span>
                      <span style={{ fontSize: 13, fontWeight: 700, color: '#059669', minWidth: 52, textAlign: 'right' }}>{usd(Number(c.amount_paid || 0))}</span>
                    </div>
                  )
                })}
              </div>
            </>
          )}
        </div>

        {/* Secondary nav */}
        <div style={{ display: 'flex', gap: 16, justifyContent: 'center', marginTop: 18 }}>
          <Link href={`/${org.slug}/support`} style={{ fontSize: 13, fontWeight: 700, color: '#64748B', textDecoration: 'none' }}>Support</Link>
          {org.shop_enabled && <Link href={`/${org.slug}/shop`} style={{ fontSize: 13, fontWeight: 700, color: '#64748B', textDecoration: 'none' }}>Shop</Link>}
        </div>
      </div>

      {/* Sticky bottom bar */}
      <div style={{ position: 'fixed', bottom: 0, left: 0, right: 0, background: '#fff', borderTop: '1px solid #E8ECF4', padding: '12px 16px', display: 'flex', gap: 10, maxWidth: 560, margin: '0 auto' }}>
        {pool.accept_cash && (
          <button onClick={() => setShowCash(true)} style={{ flex: '0 0 auto', padding: '13px 16px', borderRadius: 10, border: '1.5px solid #E2E8F0', background: '#fff', color: '#0D1F6E', fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>Log cash</button>
        )}
        <button onClick={() => setShowPay(true)} style={{ flex: 1, padding: '13px', borderRadius: 10, border: 'none', background: '#0D1F6E', color: '#fff', fontSize: 15, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>
          Pay {pool.amount_per_person ? usd(Number(pool.amount_per_person)) : ''} →
        </button>
      </div>

      {showPay && (
        <Sheet onClose={() => setShowPay(false)} title={`Pay ${pool.name}`}>
          <PoolCheckout pool={pool} orgName={org.name} orgSlug={org.slug} cardsEnabled={org.cards_enabled} onClose={() => setShowPay(false)} onPaid={(a) => { setCollected(c => c + a); loadContributors() }} />
        </Sheet>
      )}
      {showCash && (
        <CashSheet poolId={pool.id} defaultAmount={pool.amount_per_person ? Number(pool.amount_per_person) : 0} onClose={() => setShowCash(false)} onRecorded={(a) => { setCollected(c => c + a); loadContributors(); setShowCash(false) }} />
      )}
    </div>
  )
}

function Sheet({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.5)', zIndex: 1000, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <motion.div initial={{ y: '100%' }} animate={{ y: 0 }} transition={{ duration: 0.3, ease: 'easeOut' }} onClick={e => e.stopPropagation()} style={{ background: '#fff', borderRadius: '18px 18px 0 0', padding: 20, width: '100%', maxWidth: 560, maxHeight: '88vh', overflowY: 'auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <div style={{ fontSize: 16, fontWeight: 800, color: '#0D1F6E' }}>{title}</div>
          <button onClick={onClose} style={{ background: '#F0F2F7', border: 'none', borderRadius: '50%', width: 30, height: 30, cursor: 'pointer', color: '#64748B', fontSize: 16 }}>×</button>
        </div>
        {children}
      </motion.div>
    </div>
  )
}

function CashSheet({ poolId, defaultAmount, onClose, onRecorded }: { poolId: string; defaultAmount: number; onClose: () => void; onRecorded: (amount: number) => void }) {
  const [name, setName] = useState('')
  const [amount, setAmount] = useState(defaultAmount ? String(defaultAmount) : '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const fld: React.CSSProperties = { width: '100%', padding: '12px 14px', border: '1.5px solid #E2E8F0', borderRadius: 10, fontSize: 15, fontFamily: 'inherit', color: '#0F172A', background: '#fff', outline: 'none', marginBottom: 10, boxSizing: 'border-box' }

  async function record() {
    const amt = parseFloat(amount) || 0
    if (amt <= 0) { setErr('Enter an amount'); return }
    setBusy(true); setErr('')
    try {
      const res = await fetch('/api/pools/contribute', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pool_id: poolId, name: name || 'Cash', amount_paid: amt, payment_method: 'cash' }),
      })
      if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || 'Could not record') }
      onRecorded(amt)
    } catch (e: any) { setErr(e.message || 'Could not record'); setBusy(false) }
  }

  return (
    <Sheet title="Record cash payment" onClose={onClose}>
      <input style={fld} placeholder="Payer name (optional)" value={name} onChange={e => setName(e.target.value)} />
      <div style={{ display: 'flex', alignItems: 'center', border: '1.5px solid #E2E8F0', borderRadius: 10, padding: '0 14px', marginBottom: 10 }}>
        <span style={{ color: '#64748B', fontSize: 16 }}>$</span>
        <input style={{ ...fld, border: 'none', marginBottom: 0 }} inputMode="decimal" placeholder="0.00" value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} />
      </div>
      {err && <div style={{ color: '#DC2626', fontSize: 12.5, marginBottom: 10 }}>{err}</div>}
      <button onClick={record} disabled={busy} style={{ width: '100%', padding: '13px', borderRadius: 10, border: '1.5px solid #0D1F6E', background: '#fff', color: '#0D1F6E', fontSize: 15, fontWeight: 800, cursor: busy ? 'wait' : 'pointer', fontFamily: 'inherit' }}>{busy ? 'Recording…' : 'Record payment'}</button>
    </Sheet>
  )
}
