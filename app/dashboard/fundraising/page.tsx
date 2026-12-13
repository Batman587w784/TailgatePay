'use client'
// app/dashboard/fundraising/page.tsx

import { useState, useEffect, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { useIsMobile } from '@/lib/useIsMobile'
import { rollingGoal, defaultFundraisingDescription } from '@/lib/goals'
// Spirit Shop + Discount Cards are managed inline here — one fundraising hub.
import ShopManager from '../shop/page'
import CardsManager from '../cards/page'

interface Org {
  id: string
  name: string
  slug: string
  logo_url: string | null
  fundraising_enabled: boolean
  fundraising_goal_amount: number | null
  fundraising_raised: number
  fundraising_description: string | null
  fundraising_profile_image: string | null
  shop_enabled: boolean
  donations_enabled: boolean
  cards_enabled: boolean
  card_status: string | null
  card_buy_slug: string | null
}

// Quick-select goal presets (dollars)
const GOAL_PRESETS = [1000, 2500, 5000, 10000, 25000]

// One-way feature toggles — once on, they can never be turned off.
type FeatureKey = 'donations_enabled' | 'shop_enabled' | 'cards_enabled'

const FEATURES: { key: FeatureKey; label: string; sub: string; contact: boolean }[] = [
  {
    key: 'donations_enabled',
    label: 'Donations',
    sub: 'Let supporters give any amount on your public page. Goes live instantly.',
    contact: false,
  },
  {
    key: 'shop_enabled',
    label: 'Spirit Shop',
    sub: 'Sell branded merch with zero inventory — auto-fulfillment via Printful.',
    contact: true,
  },
  {
    key: 'cards_enabled',
    label: 'Discount Cards',
    sub: 'Sell digital discount cards backed by local businesses to fund your season.',
    contact: true,
  },
]

export default function FundraisingPage() {
  return (
    <Suspense fallback={
      <div className="flex items-center justify-center h-64">
        <div className="animate-pulse text-slate-400">Loading...</div>
      </div>
    }>
      <FundraisingPageInner />
    </Suspense>
  )
}

function FundraisingPageInner() {
  const supabase      = createClient()
  const router        = useRouter()
  const searchParams  = useSearchParams()
  const activateParam = searchParams.get('activate')

  const isMobile = useIsMobile()
  const [org, setOrg]         = useState<Org | null>(null)
  const [monthRaised, setMonthRaised] = useState(0)
  const [recurringDonors, setRecurringDonors] = useState(0)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving]   = useState(false)
  const [saved, setSaved]     = useState(false)
  const [editCampaign, setEditCampaign] = useState(false)
  const [cardsOpen, setCardsOpen] = useState(false)
  const [shopOpen, setShopOpen] = useState(false)
  const [toggling, setToggling]   = useState<FeatureKey | null>(null)
  const [cardBusy, setCardBusy]   = useState(false)
  const [justRequested, setJustRequested] = useState(false)
  const [cardCopied, setCardCopied] = useState(false)

  // Form fields
  const [goal, setGoal]               = useState('')
  const [customGoal, setCustomGoal]   = useState(false)
  const [description, setDescription] = useState('')

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) { router.push('/start'); return }
      const { data } = await supabase.from('orgs').select('*').eq('owner_id', user.id).single()
      if (data) {
        setOrg(data)
        const g = data.fundraising_goal_amount
        setGoal(g ? String(g) : '')
        // Default to custom input if a saved goal doesn't match a preset
        setCustomGoal(!!g && !GOAL_PRESETS.includes(g))
        setDescription(data.fundraising_description ?? defaultFundraisingDescription(data.name))
        // Lightweight stats for the mobile progress card (graceful if tables/cols differ).
        try {
          const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0)
          const { data: dons } = await supabase.from('donations').select('amount').eq('org_id', data.id).gte('created_at', monthStart.toISOString())
          setMonthRaised((dons ?? []).reduce((s: number, d: any) => s + (Number(d.amount) || 0), 0))
        } catch { /* ignore */ }
        try {
          const { count } = await supabase.from('recurring_donors').select('id', { count: 'exact', head: true }).eq('org_id', data.id)
          setRecurringDonors(count ?? 0)
        } catch { /* ignore */ }
      }
      setLoading(false)
    }
    load()
  }, [])

  // Auto-activate a feature when arriving from the "Add tools" modal (?activate=shop_enabled)
  useEffect(() => {
    if (!org || !activateParam) return
    const key = activateParam as FeatureKey
    if (FEATURES.some(f => f.key === key) && !org[key]) {
      enableFeature(key)
    }
  }, [org, activateParam])

  // Cards / Shop sections auto-expand once the org has started them.
  useEffect(() => { if (org?.card_status || org?.cards_enabled) setCardsOpen(true) }, [org?.card_status, org?.cards_enabled])
  useEffect(() => { if (org?.shop_enabled) setShopOpen(true) }, [org?.shop_enabled])

  async function saveCampaign() {
    if (!org) return
    setSaving(true)
    const goalNum = goal ? parseInt(goal.replace(/[^0-9]/g, ''), 10) : null
    const { error } = await supabase.from('orgs').update({
      fundraising_goal_amount: goalNum,
      fundraising_description: description || null,
      fundraising_enabled: true,
    }).eq('id', org.id)
    if (!error) {
      setOrg({ ...org, fundraising_goal_amount: goalNum, fundraising_description: description || null, fundraising_enabled: true })
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
    }
    setSaving(false)
  }

  // One-way: flips a feature on permanently. No off path.
  async function enableFeature(key: FeatureKey) {
    if (!org || org[key]) return
    setToggling(key)
    const update: Record<string, boolean> = { [key]: true }
    // Turning on donations implies fundraising is active.
    if (key === 'donations_enabled') update.fundraising_enabled = true
    const { error } = await supabase.from('orgs').update(update).eq('id', org.id)
    if (!error) setOrg({ ...org, ...update } as Org)
    setToggling(null)
  }

  // Discount cards are set up manually by our team — request, don't auto-toggle.
  async function startCardFundraiser() {
    if (!org) return
    setCardBusy(true)
    await supabase.from('orgs').update({ card_status: 'requested', card_requested_at: new Date().toISOString() }).eq('id', org.id)
    try { await fetch('/api/cards/request', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ org_id: org.id }) }) } catch { /* best-effort */ }
    setOrg({ ...org, card_status: 'requested' } as Org)
    setJustRequested(true)
    setCardBusy(false)
  }
  function copyCardLink() {
    if (!org?.card_buy_slug) return
    navigator.clipboard.writeText(`https://tailgatecards.com/activate/o/${org.card_buy_slug}`)
    setCardCopied(true); setTimeout(() => setCardCopied(false), 2000)
  }

  if (loading) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 300 }}>
      <div style={{ width: 32, height: 32, borderRadius: '50%', border: '3px solid #E2E8F0', borderTopColor: '#2B5CE6', animation: 'spin .7s linear infinite' }} />
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </div>
  )

  if (!org) return null

  const raised = org.fundraising_raised ?? 0
  const effGoal = org.fundraising_goal_amount || rollingGoal(raised)
  const goalPct = effGoal ? Math.min(100, Math.round((raised / effGoal) * 100)) : 0

  return (
    <>
    <div style={{ padding: isMobile ? '14px' : '28px', maxWidth: 1180, margin: '0 auto', fontFamily: "'DM Sans', system-ui, sans-serif" }}>
      <h1 style={{ fontSize: 22, fontWeight: 800, color: '#0D1F6E', marginBottom: 4 }}>Fundraising</h1>
      <p style={{ fontSize: 13.5, color: '#64748B', marginBottom: isMobile ? 14 : 24 }}>
        Set your campaign and turn on revenue tools.
      </p>

      {/* Mobile: compact goal progress strip */}
      {isMobile && (
        <div style={{ background: 'linear-gradient(135deg,#0D1F6E 0%,#2B5CE6 130%)', borderRadius: 12, padding: '11px 14px', marginBottom: 14, color: '#fff' }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
            <span style={{ fontSize: 18, fontWeight: 800 }}>${raised.toLocaleString()} raised</span>
            <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.82)' }}>of ${effGoal.toLocaleString()} · {goalPct}%</span>
          </div>
          <div style={{ height: 6, background: 'rgba(255,255,255,0.25)', borderRadius: 3, overflow: 'hidden', marginTop: 8 }}><div style={{ height: '100%', width: `${goalPct}%`, background: '#fff' }} /></div>
        </div>
      )}

      {/* Three stacked sections — Donations (always on) · Discount Cards · Spirit Shop */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: isMobile ? 14 : 16, alignItems: 'start' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: isMobile ? 14 : 16 }}>

      {/* ── Donation page (auto-configured; collapsed so the other tools stay visible) ── */}
      <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, padding: isMobile ? '16px' : '18px 20px' }}>
        <button type="button" onClick={() => setEditCampaign(v => !v)} style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left', padding: 0 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 15, fontWeight: 800, color: '#0D1F6E' }}>Donations</div>
            <div style={{ fontSize: 12.5, color: '#64748B', marginTop: 2 }}>Live · Goal ${effGoal.toLocaleString()} · supporters can give any amount</div>
          </div>
          <span style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0, color: '#2B5CE6' }}>
            <span style={{ fontSize: 12.5, fontWeight: 700 }}>{editCampaign ? 'Close' : 'Edit'}</span>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ transform: editCampaign ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }}><polyline points="6 9 12 15 18 9" /></svg>
          </span>
        </button>

        {editCampaign && (<div style={{ marginTop: 16, borderTop: '1px solid #F1F5F9', paddingTop: 16 }}>
        <div style={{ fontSize: 12, color: '#94A3B8', marginBottom: 16, lineHeight: 1.5 }}>Set up automatically when you signed up — your logo is the campaign photo. Change the goal or wording anytime.</div>

        {/* Goal amount — quick-select presets + custom */}
        <div style={{ marginBottom: 16 }}>
          <label style={lbl}>Fundraising goal</label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: customGoal ? 10 : 0 }}>
            {GOAL_PRESETS.map(preset => {
              const selected = !customGoal && goal === String(preset)
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => { setCustomGoal(false); setGoal(String(preset)) }}
                  style={{ ...pill, ...(selected ? pillOn : pillOff) }}>
                  ${preset.toLocaleString()}
                </button>
              )
            })}
            <button
              type="button"
              onClick={() => setCustomGoal(true)}
              style={{ ...pill, ...(customGoal ? pillOn : pillOff) }}>
              Custom
            </button>
          </div>
          {customGoal && (
            <div style={{ display: 'flex', alignItems: 'center', border: '1.5px solid #E2E8F0', borderRadius: 9, overflow: 'hidden' }}>
              <span style={{ padding: '10px 14px', background: '#F8FAFF', color: '#94A3B8', fontSize: 14, borderRight: '1px solid #E2E8F0' }}>$</span>
              <input
                style={{ flex: 1, padding: '10px 12px', border: 'none', outline: 'none', fontSize: 14, fontFamily: 'inherit', color: '#0D1F6E', fontWeight: 600 }}
                value={goal}
                inputMode="numeric"
                placeholder="Enter amount"
                autoFocus
                onChange={e => setGoal(e.target.value.replace(/[^0-9]/g, ''))}
              />
            </div>
          )}
        </div>

        {/* Description */}
        <div style={{ marginBottom: 18 }}>
          <label style={lbl}>Campaign description</label>
          <textarea
            style={{ ...inp, minHeight: 90, resize: 'vertical' as const, lineHeight: 1.5 }}
            value={description}
            placeholder="Tell supporters what you're raising for and why it matters."
            onChange={e => setDescription(e.target.value)}
          />
        </div>

        <button onClick={saveCampaign} disabled={saving} style={{
          padding: '10px 20px', borderRadius: 9, border: 'none',
          background: saved ? '#059669' : '#0D1F6E',
          color: '#fff', fontSize: 13, fontWeight: 700, cursor: saving ? 'not-allowed' : 'pointer', fontFamily: 'inherit',
        }}>
          {saved ? '✓ Saved' : saving ? 'Saving…' : 'Save campaign'}
        </button>
        </div>)}
      </div>

        </div>{/* end Donations section column */}

        {/* ── Discount Cards (dropdown — expands once started) ── */}
        <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, overflow: 'hidden', minWidth: 0 }}>
          <button type="button" onClick={() => setCardsOpen(v => !v)} style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left', padding: isMobile ? '16px' : '18px 20px' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 15, fontWeight: 800, color: '#0D1F6E' }}>Discount Cards</span>
              {(org.cards_enabled || org.card_status) && <span style={{ fontSize: 11, fontWeight: 700, color: '#059669', background: '#ECFDF5', padding: '2px 8px', borderRadius: 6 }}>{org.card_status === 'active' ? 'Live' : 'Setup'}</span>}
            </span>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#94A3B8" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ transform: cardsOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s', flexShrink: 0 }}><polyline points="6 9 12 15 18 9" /></svg>
          </button>
          {cardsOpen && (
            (org.cards_enabled || org.card_status) ? <CardsManager /> : (
              <div style={{ padding: isMobile ? '0 16px 18px' : '0 20px 20px' }}>
                <p style={{ fontSize: 13, color: '#475569', lineHeight: 1.6, marginBottom: 14 }}>Buyers get access to <strong style={{ color: '#0D1F6E' }}>20+ local discounts</strong> in your area — stored right in Apple Wallet. Every purchase is tracked digitally and the money goes straight to your organization. Our team sets up the local deals for you.</p>
                <button onClick={startCardFundraiser} disabled={cardBusy} style={{ fontSize: 13, fontWeight: 700, color: '#fff', background: '#0D1F6E', padding: '10px 16px', borderRadius: 8, border: 'none', cursor: cardBusy ? 'wait' : 'pointer', fontFamily: 'inherit' }}>{cardBusy ? 'Submitting…' : 'Start Discount Card Fundraiser →'}</button>
              </div>
            )
          )}
        </div>
      </div>{/* end top grid */}

      {/* ── Spirit Shop (dropdown — expands once turned on) ── */}
      <div style={{ marginTop: isMobile ? 14 : 16, background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, overflow: 'hidden' }}>
        <button type="button" onClick={() => setShopOpen(v => !v)} style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left', padding: isMobile ? '16px' : '18px 20px' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 15, fontWeight: 800, color: '#0D1F6E' }}>Spirit Shop</span>
            {org.shop_enabled && <span style={{ fontSize: 11, fontWeight: 700, color: '#059669', background: '#ECFDF5', padding: '2px 8px', borderRadius: 6 }}>Live</span>}
          </span>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#94A3B8" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ transform: shopOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s', flexShrink: 0 }}><polyline points="6 9 12 15 18 9" /></svg>
        </button>
        {shopOpen && (
          org.shop_enabled ? <ShopManager /> : (
            <div style={{ padding: isMobile ? '0 16px 18px' : '0 20px 20px' }}>
              <p style={{ fontSize: 13, color: '#475569', lineHeight: 1.6, marginBottom: 14 }}>Sell branded merch with <strong style={{ color: '#0D1F6E' }}>zero inventory</strong> — we print and ship every order for you via Printful. You&apos;ll be able to customize your products and designs.</p>
              <button onClick={() => enableFeature('shop_enabled')} disabled={toggling === 'shop_enabled'} style={{ fontSize: 13, fontWeight: 700, color: '#fff', background: '#0D1F6E', padding: '10px 16px', borderRadius: 8, border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}>{toggling === 'shop_enabled' ? 'Activating…' : 'Turn on Spirit Shop'}</button>
            </div>
          )
        )}
      </div>
    </div>
    </>
  )
}

const lbl: React.CSSProperties = { display: 'block', fontSize: 12.5, fontWeight: 600, color: '#0D1F6E', marginBottom: 6 }
const inp: React.CSSProperties = { width: '100%', padding: '10px 12px', border: '1.5px solid #E2E8F0', borderRadius: 9, fontSize: 14, fontFamily: 'inherit', color: '#0F172A', background: '#fff', outline: 'none' }
const pill: React.CSSProperties = { padding: '8px 16px', borderRadius: 999, cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, fontWeight: 700 }
const pillOn: React.CSSProperties = { border: '1.5px solid #0D1F6E', background: '#0D1F6E', color: '#fff' }
const pillOff: React.CSSProperties = { border: '1.5px solid #E2E8F0', background: '#fff', color: '#64748B' }
