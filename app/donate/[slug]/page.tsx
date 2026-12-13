'use client'
// app/donate/[slug]/page.tsx
// GoFundMe-style donations in ONE seamless box, under the shared public header.
// Sports-focused copy. Tailgate keeps the tip (monetization); the org keeps the principal.

import { useState, useEffect, use, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Elements, PaymentElement, useStripe, useElements } from '@stripe/react-stripe-js'
import confetti from 'canvas-confetti'
import { capture } from '@/lib/posthog'
import { stripePromise, appearance } from '@/components/InlineCheckoutForm'
import { PublicHeader } from '@/components/PublicHeader'
import { ShareGrid, ShareButton } from '@/components/ShareModal'
import { useIsMobile } from '@/lib/useIsMobile'
import { effectiveGoal, isRollingGoal } from '@/lib/goals'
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
}

const PRESETS = ['50', '100', '200', '300', '500', '1000']
const SUGGESTED = '100'
const HIGH_MONTHLY = 300
const usd = (n: number) => `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const usd0 = (n: number) => `$${n.toLocaleString(undefined, { maximumFractionDigits: 0 })}`   // no cents (goal display)

// Social-proof percentile (estimated, GoFundMe-style)
function topPercent(amt: number) {
  if (amt >= 250) return 5
  if (amt >= 100) return 10
  if (amt >= 50)  return 15
  if (amt >= 25)  return 25
  if (amt >= 10)  return 40
  return 60
}

const Divider = () => <div style={{ height: 1, background: '#EEF1F6' }} />

// ── Inner confirm step (inside <Elements>) ─────────────────────────
function DonateConfirm({ total, name, email, onSuccess, onBack }: {
  total: number; name: string; email: string; onSuccess: () => void; onBack: () => void
}) {
  const stripe = useStripe()
  const elements = useElements()
  const [err, setErr] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!stripe || !elements) return
    setSubmitting(true); setErr('')
    const result = await stripe.confirmPayment({
      elements,
      confirmParams: { return_url: window.location.href, payment_method_data: { billing_details: { name, email } } },
      redirect: 'if_required',
    })
    if (result.error) { setErr(result.error.message || 'Payment failed'); setSubmitting(false); return }
    if (result.paymentIntent && result.paymentIntent.status === 'succeeded') onSuccess()
    else { setErr('Payment is processing — you’ll get a confirmation shortly.'); setSubmitting(false) }
  }

  return (
    <form onSubmit={submit}>
      <div style={{ margin: '4px 0 12px' }}><PaymentElement options={{ layout: 'tabs' }} /></div>
      {err && <div style={{ color: '#DC2626', fontSize: 12.5, marginBottom: 10 }}>{err}</div>}
      <button type="submit" disabled={!stripe || submitting} style={{
        width: '100%', padding: '14px', borderRadius: 10, border: 'none',
        background: submitting ? '#94A3B8' : '#0D1F6E', color: '#fff',
        fontSize: 15, fontWeight: 800, cursor: submitting ? 'wait' : 'pointer', fontFamily: 'inherit',
      }}>
        {submitting ? 'Processing…' : `Pay ${usd(total)} →`}
      </button>
      <button type="button" onClick={onBack} style={{
        width: '100%', marginTop: 8, padding: '8px', background: 'none', border: 'none',
        color: '#94A3B8', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
      }}>← Back</button>
    </form>
  )
}

export default function PublicDonatePage({ params }: { params: Promise<{ slug: string }> }) {
  return (
    <Suspense fallback={<div className="p-8 text-slate-400">Loading...</div>}>
      <PublicDonateInner params={params} />
    </Suspense>
  )
}

function PublicDonateInner({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params)
  const supabase = createClient()
  const isMobile = useIsMobile()
  const searchParams = useSearchParams()
  const ref = searchParams.get('ref') || ''
  const distToken = searchParams.get('d') || ''   // distributor link token

  const [org, setOrg] = useState<Org | null>(null)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [distStats, setDistStats] = useState<{ name: string; raised: number; rank: number; total: number } | null>(null)
  const [goalView, setGoalView] = useState(0)   // 0 = org goal, 1 = distributor impact
  const [autoRenew, setAutoRenew] = useState(true)   // supporter-mode card hero toggle
  const [upsellDismissed, setUpsellDismissed] = useState(false)   // post-donation card upsell
  const [deals, setDeals] = useState<any[]>([])      // real discount-card deals (cards_enabled orgs)
  const [cardStats, setCardStats] = useState<{ cards_sold: number; revenue: number } | null>(null)
  useEffect(() => {
    if (!org?.cards_enabled) return
    ;(async () => {
      try { const { data } = await supabase.from('discount_cards').select('*').eq('org_id', org.id).eq('is_active', true).limit(6); if (data) setDeals(data) } catch { /* table may not exist yet */ }
      try { const r = await fetch(`/api/card-service/stats?org_id=${org.id}`); if (r.ok) { const s = await r.json(); setCardStats({ cards_sold: s.cards_sold || 0, revenue: s.revenue || 0 }) } } catch { /* best-effort */ }
    })()
  }, [org?.id, org?.cards_enabled])

  // Form state
  const [mode, setMode] = useState<'once' | 'monthly'>('once')
  const [wasRecurring, setWasRecurring] = useState(false)
  const [amount, setAmount] = useState(SUGGESTED)
  const [tipPct, setTipPct] = useState(16.5)
  const [customTipOpen, setCustomTipOpen] = useState(false)
  const [customTip, setCustomTip] = useState('')
  const [anonymous, setAnonymous] = useState(false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [note, setNote] = useState('')
  const [keepMonthlyConfirmed, setKeepMonthlyConfirmed] = useState(false)
  const [showFeeInfo, setShowFeeInfo] = useState(false)

  // Payment phase
  const [phase, setPhase] = useState<'form' | 'pay' | 'success'>('form')
  const [clientSecret, setClientSecret] = useState<string | null>(null)
  const [custSessionSecret, setCustSessionSecret] = useState<string | null>(null)
  const [lockedTotal, setLockedTotal] = useState(0)
  const [creating, setCreating] = useState(false)
  const [formErr, setFormErr] = useState('')
  const [donorCount, setDonorCount] = useState(0)
  const [recentDonors, setRecentDonors] = useState<{ name: string; amount: number; note: string | null; created_at: string }[]>([])
  const [donorTotal, setDonorTotal] = useState(0)

  useEffect(() => {
    async function load() {
      const { data } = await supabase.from('orgs').select('*').eq('slug', slug).eq('is_active', true).single()
      if (!data) { setNotFound(true); setLoading(false); return }
      setOrg(data)
      // Recent supporters (service-role API: names respect the "don't display my name" toggle).
      try { const r = await fetch(`/api/donations/recent?org_id=${data.id}`); if (r.ok) { const j = await r.json(); setRecentDonors(j.donors || []); setDonorTotal(j.count || 0) } } catch { /* best-effort */ }
      setLoading(false)
    }
    load()
  }, [slug])

  // Prefill a logged-in supporter's email so their saved cards (matched to that
  // verified email) show up for one-click re-pay.
  useEffect(() => {
    ;(async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (user?.email) setEmail(prev => prev || user.email!)
    })()
  }, [])

  // If a distributor's link was used (?d=token), load their impact + leaderboard spot
  useEffect(() => {
    if (!distToken) return
    ;(async () => {
      try {
        const res = await fetch(`/api/distributor/stats?slug=${slug}&token=${encodeURIComponent(distToken)}`)
        if (res.ok) setDistStats(await res.json())
        capture('supporter_mode_viewed', { slug, token: distToken })
      } catch { /* no distributor context */ }
    })()
  }, [distToken, slug])

  // Re-ask the "are you sure" monthly confirmation whenever the amount or mode changes
  useEffect(() => { setKeepMonthlyConfirmed(false) }, [amount, mode])

  const principal = parseFloat(amount) || 0
  // Monthly giving is always a flat 5% tip (keeps the platform free) — no slider.
  const tipAmount = mode === 'monthly'
    ? principal * 0.05
    : (customTipOpen ? (parseFloat(customTip) || 0) : principal * tipPct / 100)
  const subtotal = principal + tipAmount
  // One-time donors cover the card processing fee on top (like GoFundMe). Monthly
  // uses the flat recurring fee, so no separate card fee there.
  const cardFee = mode === 'monthly' || subtotal <= 0 ? 0 : Math.round((subtotal * 100 * 0.029 + 30)) / 100
  const total = subtotal + cardFee
  const firstName = (name.trim().split(' ')[0]) || 'Friend'
  const refSlug = name ? `?ref=${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}` : ''
  const donateUrl = `tailgatepay.com/donate/${slug}${refSlug}`
  const shareUrl = `https://tailgatepay.com/${slug}/support/donate`
  const shareText = org ? `I just backed ${org.name} on Tailgate — help them reach their goal!` : ''
  const showMonthlyWarning = mode === 'monthly' && principal >= HIGH_MONTHLY && !keepMonthlyConfirmed

  async function startPayment() {
    setFormErr('')
    if (principal < 1) { setFormErr('Please choose a donation amount'); return }
    if (!name.trim()) { setFormErr('Please enter your name'); return }
    if (!email.trim()) { setFormErr('Please enter your email'); return }
    if (!org) return
    setCreating(true)
    try {
      const effectiveTipPct = mode === 'monthly' ? 5 : (customTipOpen ? (principal > 0 ? (tipAmount / principal) * 100 : 0) : tipPct)
      const endpoint = mode === 'monthly' ? '/api/stripe/recurring-donation' : '/api/stripe/checkout'
      const payload = mode === 'monthly'
        ? { org_id: org.id, donor_name: name, donor_email: email, amount_cents: Math.round(principal * 100), tip_pct: effectiveTipPct, anonymous, note, distributorToken: distToken }
        : { isDonation: true, orgId: org.id, amount: principal, tipPct: effectiveTipPct, donorName: name, donorEmail: email, note, anonymous, refDonor: ref, distributorToken: distToken }
      // Pass the supporter's login token (if any) so the server can safely enable
      // one-click re-pay with their saved cards (only when the verified email matches).
      const { data: { session } } = await supabase.auth.getSession()
      const headers: Record<string, string> = { 'Content-Type': 'application/json' }
      if (session?.access_token) headers.Authorization = `Bearer ${session.access_token}`
      const res = await fetch(endpoint, { method: 'POST', headers, body: JSON.stringify(payload) })
      const data = await res.json()
      if (!res.ok || !data.clientSecret) throw new Error(data.error || 'Could not start checkout')
      setClientSecret(data.clientSecret)
      setCustSessionSecret(data.customerSessionClientSecret || null)
      setLockedTotal(typeof data.total === 'number' ? data.total : total)
      setWasRecurring(mode === 'monthly')
      setPhase('pay')
    } catch (e: any) {
      setFormErr(e.message || 'Could not start checkout')
    } finally {
      setCreating(false)
    }
  }

  async function handleSuccess() {
    setPhase('success')
    capture('donation_completed', { amount: principal, tip_pct: mode === 'monthly' ? 5 : tipPct, is_recurring: mode === 'monthly' })
    try { confetti({ particleCount: 140, spread: 80, origin: { y: 0.5 } }) } catch {}
    if (org) {
      try {
        const { count } = await supabase.from('donations').select('id', { count: 'exact', head: true }).eq('org_id', org.id)
        setDonorCount((count ?? 0) + 1)
      } catch { setDonorCount(1) }
    }
  }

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

  // ── Success / share screen ──
  if (phase === 'success') {
    // Card upsell on the success screen (per the "card upsell on every success" rule).
    const upsellBuyBase = (org as any).card_buy_link || ((org as any).card_buy_slug ? `https://tailgatecards.com/activate/o/${(org as any).card_buy_slug}` : '')
    const upsellBuyUrl = upsellBuyBase && distToken ? upsellBuyBase + (upsellBuyBase.includes('?') ? '&' : '?') + `d=${encodeURIComponent(distToken)}` : upsellBuyBase
    return (
      <div style={{ minHeight: '100vh', background: '#fff', fontFamily: "'DM Sans', system-ui, sans-serif", padding: '40px 16px 60px' }}>
        <div style={{ maxWidth: 440, margin: '0 auto' }}>
          <div style={{ textAlign: 'center', marginBottom: 28 }}>
            {org.logo_url
              ? <img src={org.logo_url} style={{ width: 80, height: 80, borderRadius: '50%', objectFit: 'cover', margin: '0 auto 16px', display: 'block' }} />
              : <div style={{ width: 80, height: 80, borderRadius: '50%', background: '#0D1F6E', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 30, fontWeight: 800, margin: '0 auto 16px' }}>{org.name.charAt(0)}</div>}
            <div style={{ fontSize: 26, fontWeight: 800, color: '#0D1F6E', marginBottom: 6 }}>{wasRecurring ? `You're giving ${usd(principal)}/month` : `You donated ${usd(principal)}`}</div>
            <div style={{ fontSize: 14, color: '#64748B' }}>{firstName}, you&apos;re joining {donorCount.toLocaleString()} supporters backing {org.name}</div>
          </div>

          {/* Post-donation card upsell */}
          {upsellBuyUrl && !upsellDismissed && (
            <div style={{ background: '#F8FAFF', border: '1px solid #C7D0E8', borderRadius: 16, padding: '18px', marginBottom: 18 }}>
              <div style={{ fontSize: 16, fontWeight: 800, color: '#0D1F6E', marginBottom: 4 }}>Thanks for supporting {org.name}! Want to add a discount card too?</div>
              <div style={{ fontSize: 13, color: '#64748B', lineHeight: 1.55, marginBottom: 14 }}>Get ~40 local deals and help {org.name} even more — $25, they earn $12.50.</div>
              <a href={upsellBuyUrl} target="_blank" rel="noopener noreferrer" style={{ display: 'block', textAlign: 'center', background: '#2B5CE6', color: '#fff', fontSize: 15, fontWeight: 800, padding: '13px', borderRadius: 12, textDecoration: 'none', marginBottom: 6 }}>Add a discount card →</a>
              <button type="button" onClick={() => setUpsellDismissed(true)} style={{ display: 'block', width: '100%', background: 'none', border: 'none', color: '#94A3B8', fontSize: 13.5, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', padding: 6 }}>No thanks</button>
            </div>
          )}

          <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 16, boxShadow: '0 1px 3px rgba(0,0,0,0.05)', padding: '20px', marginBottom: 18 }}>
            <div style={{ fontSize: 16, fontWeight: 800, color: '#0D1F6E', marginBottom: 4 }}>Help {org.name} reach their goal</div>
            <div style={{ fontSize: 13, color: '#64748B', marginBottom: 16 }}>Every share brings them closer.</div>
            <ShareGrid url={`https://${donateUrl}`} orgName={org.name} shareText={shareText} />
          </div>

          <div style={{ textAlign: 'center' }}>
            <a href={`/donate/${slug}`} style={{ fontSize: 14, fontWeight: 700, color: '#2B5CE6', textDecoration: 'none' }}>Finished sharing? Continue →</a>
            <div style={{ fontSize: 11.5, color: '#94A3B8', marginTop: 8 }}>A receipt has been sent to {email}</div>
          </div>
        </div>
      </div>
    )
  }

  // Goal numbers + profile — goal defaults to a rolling $500 that grows with what's raised.
  const raised = org.fundraising_raised ?? 0
  const goal = effectiveGoal(org.fundraising_goal_amount, raised)
  const rollingGoalActive = isRollingGoal(org.fundraising_goal_amount)
  const goalPct = goal ? Math.min(100, Math.round((raised / goal) * 100)) : 0
  const remaining = goal ? Math.max(0, goal - raised) : 0
  const profileImg = org.logo_url || org.fundraising_profile_image
  const moSuffix = mode === 'monthly' ? <span style={{ fontSize: 16, color: '#94A3B8', fontWeight: 700 }}> /mo</span> : null

  return (
    <div style={{ minHeight: '100vh', background: '#F0F2F7', fontFamily: "'DM Sans', system-ui, sans-serif" }}>
      <style>{`
        @keyframes boostFloat { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-3px); } }
        @keyframes heartGlow { 0%, 100% { transform: scale(1); filter: drop-shadow(0 0 0 rgba(43,92,230,0)); } 50% { transform: scale(1.22); filter: drop-shadow(0 0 4px rgba(43,92,230,0.85)); } }
      `}</style>

      <div style={{ maxWidth: 560, margin: '0 auto', padding: '24px 16px 60px' }}>
        {/* Combined header: org + goal (no band) */}
        <PublicHeader org={org} active="donate" showDonate={false} />

        {/* Back + Share (left) and supporter sign-in (right), just above the form */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginTop: 12, marginBottom: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <a href={`/${slug}/support`} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#0D1F6E', fontSize: 14, fontWeight: 800, textDecoration: 'none', whiteSpace: 'nowrap' }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="19" y1="12" x2="5" y2="12" /><polyline points="12 19 5 12 12 5" /></svg>
              Back to {org.name}
            </a>
            <ShareButton url={shareUrl} orgName={org.name} shareText={shareMessages.fundraiser(org.name)} label="Share" />
          </div>
          <a href="/donor/login" style={{ fontSize: 12.5, fontWeight: 700, color: '#2B5CE6', textDecoration: 'none', whiteSpace: 'nowrap', flexShrink: 0 }}>Already a supporter? Sign in →</a>
        </div>

        {/* ════ Supporter mode — shown when a distributor link (?d=) is used ════ */}
        {distToken && (
          <>
            {/* Distributor attribution */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, background: '#EEF1FC', borderRadius: 12, padding: 12, marginTop: 8, marginBottom: 16 }}>
              <div style={{ width: 36, height: 36, borderRadius: '50%', background: '#0D1F6E', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, fontWeight: 800, flexShrink: 0 }}>
                {(distStats?.name || '?').split(' ').map(s => s[0]).slice(0, 2).join('').toUpperCase()}
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13.5, fontWeight: 700, color: '#0D1F6E' }}>Shared by {distStats?.name || 'a supporter'}</div>
                {distStats && distStats.raised > 0
                  ? <div style={{ fontSize: 12, fontWeight: 600, color: '#2B5CE6' }}>${distStats.raised.toLocaleString()} raised so far</div>
                  : <div style={{ fontSize: 12, color: '#64748B', fontStyle: 'italic' }}>Be {(distStats?.name || '').split(' ')[0] || 'their'}{(distStats?.name || '').split(' ')[0] ? "'s" : ''} first supporter!</div>}
              </div>
            </div>

            {/* Discount card hero */}
            {org.cards_enabled && (
              <div style={{ background: '#fff', border: '1px solid #C7D0E8', borderRadius: 16, padding: 16, marginBottom: 16, boxShadow: '0 2px 10px rgba(13,31,110,0.05)' }}>
                <span style={{ display: 'inline-block', background: '#2B5CE6', color: '#fff', fontSize: 10, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.5px', padding: '3px 8px', borderRadius: 5, marginBottom: 10 }}>Featured</span>
                <div style={{ fontSize: 18, fontWeight: 800, color: '#0D1F6E' }}>{org.name} Discount Card</div>
                <div style={{ fontSize: 13, color: '#64748B', marginBottom: 12 }}>$25/year &middot; {org.name} earns $12.50 per card</div>
                {cardStats && cardStats.cards_sold > 0 && (
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: '#059669', marginTop: -6, marginBottom: 12 }}>{cardStats.cards_sold} cards sold &middot; ${Number(cardStats.revenue || 0).toFixed(0)} raised for {org.name}</div>
                )}

                {deals.length > 0 ? (
                  <div style={{ display: 'flex', gap: 8, overflowX: 'auto', marginBottom: 12 }}>
                    {deals.map((d, i) => (
                      <div key={i} style={{ flex: '0 0 auto', width: 116, border: '1px solid #E8ECF4', borderRadius: 10, padding: 10 }}>
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#0D1F6E" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginBottom: 4 }}><path d="M3 21h18M5 21V7l8-4 8 4v14M10 9h.01M10 13h.01M10 17h.01" /></svg>
                        <div style={{ fontSize: 12, fontWeight: 700, color: '#0D1F6E', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.business_name || d.business || 'Local Business'}</div>
                        <div style={{ fontSize: 10.5, color: '#64748B', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.deal || d.description || 'Member discount'}</div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div style={{ background: '#F8FAFF', borderRadius: 10, padding: '12px 14px', marginBottom: 12, textAlign: 'center' }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: '#0D1F6E', marginBottom: 2 }}>Discount cards coming soon for {org.name}</div>
                    <div style={{ fontSize: 12, color: '#94A3B8' }}>Local deals are being set up for your area.</div>
                  </div>
                )}

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                  <span style={{ fontSize: 13, color: '#475569' }}>Auto-renew annually</span>
                  <button type="button" onClick={() => setAutoRenew(v => !v)} aria-label="Toggle auto-renew" style={{ width: 40, height: 24, borderRadius: 999, border: 'none', cursor: 'pointer', background: autoRenew ? '#2B5CE6' : '#CBD5E1', position: 'relative', transition: 'background 0.15s' }}>
                    <span style={{ position: 'absolute', top: 3, left: autoRenew ? 19 : 3, width: 18, height: 18, borderRadius: '50%', background: '#fff', transition: 'left 0.15s' }} />
                  </button>
                </div>

                <a href={`https://tailgatecards.com/activate?org=${(org as any).card_service_org_id || org.id}&d=${distToken || ''}`} target="_blank" rel="noopener noreferrer" style={{ display: 'block', textAlign: 'center', background: '#0D1F6E', color: '#fff', fontSize: 15, fontWeight: 800, padding: '13px', borderRadius: 12, textDecoration: 'none' }}>Get your card for $25 →</a>
                <div style={{ textAlign: 'center', fontSize: 11, color: '#94A3B8', marginTop: 8 }}>Cancel anytime &middot; {org.name} earns $12.50/card</div>
              </div>
            )}

            {/* Separator */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '16px 0' }}>
              <div style={{ flex: 1, height: 1, background: '#E2E8F0' }} />
              <span style={{ fontSize: 12, color: '#94A3B8', fontWeight: 600 }}>or make a donation</span>
              <div style={{ flex: 1, height: 1, background: '#E2E8F0' }} />
            </div>
          </>
        )}

        {/* ════ ONE connected donation box ════ */}
        <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 18, overflow: 'hidden', boxShadow: '0 2px 10px rgba(13,31,110,0.06)' }}>

          {/* Goal lives in the header now; this block only appears for a distributor's impact view. */}
          {distStats && (
            <>
              <div style={{ padding: '20px 20px 18px' }}>
                {/* Slide switcher (only when a distributor is sharing) */}
                {distStats && (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                    <button onClick={() => setGoalView(v => (v === 0 ? 1 : 0))} style={arrowBtn}>‹</button>
                    <span style={{ fontSize: 11, fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.6px' }}>
                      {goalView === 0 ? `${org.name} goal` : 'Your impact'}
                    </span>
                    <button onClick={() => setGoalView(v => (v === 0 ? 1 : 0))} style={arrowBtn}>›</button>
                  </div>
                )}

                {goalView === 0 ? (
                  /* ── Organization goal (minimal — full bar + share live in the header) ── */
                  <div style={{ textAlign: 'center', padding: '4px 0' }}>
                    <div style={{ fontSize: 22, fontWeight: 800, color: '#0D1F6E' }}>{usd0(raised)} <span style={{ fontSize: 13, color: '#94A3B8', fontWeight: 600 }}>{rollingGoalActive ? `raised · ${usd0(remaining)} to the next milestone` : `of ${usd0(goal)} goal`}</span></div>
                  </div>
                ) : (
                  /* ── Distributor impact ── */
                  <div style={{ textAlign: 'center', padding: '4px 0' }}>
                    <div style={{ fontSize: 13, color: '#64748B', marginBottom: 6 }}>{distStats!.name} is rallying support for {org.name}</div>
                    <div style={{ fontSize: 30, fontWeight: 800, color: '#0D1F6E', lineHeight: 1 }}>{usd(distStats!.raised)}</div>
                    <div style={{ fontSize: 12.5, color: '#94A3B8', marginBottom: 12 }}>raised through this link</div>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#EEF1FC', color: '#0D1F6E', fontSize: 12.5, fontWeight: 800, padding: '6px 14px', borderRadius: 999 }}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#B45309" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9H4.5a2.5 2.5 0 010-5H6M18 9h1.5a2.5 2.5 0 000-5H18M4 22h16M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22M18 2H6v7a6 6 0 0012 0V2z" /></svg>
                      Ranked #{distStats!.rank} of {distStats!.total} supporters
                    </span>
                  </div>
                )}
              </div>
              <Divider />
            </>
          )}

          {/* Give once | Monthly (fully rounded) */}
          <div style={{ padding: '16px 20px 0' }}>
            <div style={{ display: 'flex', gap: 6, background: '#F0F2F7', borderRadius: 999, padding: 5 }}>
              {([['once', 'Give once'], ['monthly', 'Monthly']] as const).map(([k, label]) => {
                const on = mode === k
                return (
                  <button key={k} type="button" onClick={() => setMode(k)} style={{
                    flex: 1, padding: '12px', borderRadius: 999, border: 'none', cursor: 'pointer', fontFamily: 'inherit',
                    fontSize: 14.5, fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                    background: on ? '#0D1F6E' : 'transparent', color: on ? '#fff' : '#64748B', transition: 'background 0.15s',
                  }}>
                    {label}
                    {k === 'monthly' && (
                      <svg width="14" height="14" viewBox="0 0 24 24" fill={on ? '#fff' : '#2B5CE6'} style={on ? undefined : { animation: 'heartGlow 1.4s ease-in-out infinite' }}>
                        <path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z" />
                      </svg>
                    )}
                  </button>
                )
              })}
            </div>
            {/* Always-on animated nudge */}
            <button type="button" onClick={() => setMode('monthly')} style={{
              display: 'block', margin: '12px auto 0', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit',
              fontSize: 13, fontWeight: 700, color: '#059669', animation: 'boostFloat 1.8s ease-in-out infinite',
            }}>
              Boost your impact by giving monthly ↗
            </button>
          </div>

          {/* Amount — one robust row + editable display */}
          <div style={{ padding: '14px 20px 18px' }}>
            <div className="amount-grid" style={{ marginBottom: 22 }}>
              {PRESETS.map(p => {
                const sel = amount === p
                return (
                  <div key={p} style={{ flex: 1, position: 'relative' }}>
                    <button type="button" onClick={() => setAmount(p)} style={{
                      width: '100%', padding: '15px 2px', borderRadius: 12, cursor: 'pointer', fontFamily: 'inherit',
                      border: `2px solid ${sel ? '#0D1F6E' : '#E2E8F0'}`,
                      background: sel ? '#0D1F6E' : '#fff', color: sel ? '#fff' : '#0D1F6E',
                      fontSize: 14, fontWeight: 800, transition: 'all 0.12s',
                    }}>
                      ${p}<span style={{ fontSize: 9.5, fontWeight: 700, opacity: 0.7 }}>{mode === 'monthly' ? '/mo' : ''}</span>
                    </button>
                    {p === SUGGESTED && (
                      <span style={{ position: 'absolute', bottom: -9, left: '50%', transform: 'translateX(-50%)', whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 8.5, fontWeight: 800, color: '#fff', background: '#059669', borderRadius: 5, padding: '2px 6px' }}>
                        <svg width="8" height="8" viewBox="0 0 24 24" fill="currentColor"><path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z" /></svg>
                        SUGGESTED
                      </span>
                    )}
                  </div>
                )
              })}
            </div>

            {/* Big editable amount */}
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', border: '1.5px solid #E2E8F0', borderRadius: 14, padding: '14px 18px' }}>
              <span style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700, alignSelf: 'center' }}>$ USD</span>
              <input
                inputMode="decimal" placeholder="0" value={amount}
                onChange={e => setAmount(e.target.value.replace(/[^0-9.]/g, ''))}
                style={{ flex: 1, minWidth: 0, border: 'none', outline: 'none', fontSize: 40, fontWeight: 800, color: '#0D1F6E', textAlign: 'right', fontFamily: 'inherit', background: 'transparent' }}
              />
              {moSuffix}
            </div>

            {/* High monthly confirmation */}
            {showMonthlyWarning && (
              <div style={{ display: 'flex', gap: 12, background: '#EAF6FF', borderRadius: 12, padding: '14px 16px', marginTop: 14 }}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#2B5CE6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><rect x="3" y="4" width="18" height="18" rx="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /></svg>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 14, fontWeight: 800, color: '#0D1F6E' }}>You&apos;re giving {usd(principal)} monthly</div>
                  <div style={{ fontSize: 12.5, color: '#475569', marginTop: 2, lineHeight: 1.45 }}>Thank you for your generosity. We want to ensure this is what you intended.</div>
                  <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                    <button type="button" onClick={() => setKeepMonthlyConfirmed(true)} style={{ background: '#0D1F6E', color: '#fff', border: 'none', borderRadius: 999, padding: '8px 16px', fontSize: 12.5, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>Keep monthly</button>
                    <button type="button" onClick={() => setMode('once')} style={{ background: '#fff', color: '#0D1F6E', border: '1.5px solid #0D1F6E', borderRadius: 999, padding: '8px 16px', fontSize: 12.5, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>Switch to one-time</button>
                  </div>
                </div>
              </div>
            )}

            {/* Social proof — static, updates with amount, hidden on monthly */}
            {mode === 'once' && principal >= 25 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: '#FFFBEB', borderRadius: 12, padding: '12px 14px', marginTop: 14 }}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#B45309" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9H4.5a2.5 2.5 0 010-5H6M18 9h1.5a2.5 2.5 0 000-5H18M4 22h16M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22M18 2H6v7a6 6 0 0012 0V2z" /></svg>
                <div style={{ fontSize: 13, color: '#92400E', lineHeight: 1.4 }}>
                  Congratulations! You&apos;re in the top <strong>{topPercent(principal)}%</strong> of donors
                </div>
              </div>
            )}
          </div>

          {/* Support Tailgate tip — one-time gifts only. Monthly uses a flat 5% recurring fee shown in the summary below. */}
          {mode === 'once' && (
            <>
              <Divider />
              <div style={{ padding: '18px 20px' }}>
                <div style={{ fontSize: 15, fontWeight: 800, color: '#0D1F6E', marginBottom: 4 }}>Support Tailgate</div>
                <p style={{ fontSize: 12.5, color: '#64748B', lineHeight: 1.5, marginBottom: 16 }}>
                  Tailgate keeps a 0% platform fee for teams, schools, and nonprofits — and relies on the generosity of fans like you to keep running.
                </p>

                {!customTipOpen && (
                  <>
                    <div style={{ position: 'relative', height: 22, marginBottom: 2 }}>
                      <span style={{ position: 'absolute', left: `${(tipPct / 25) * 100}%`, transform: 'translateX(-50%)', background: '#0D1F6E', color: '#fff', fontSize: 11, fontWeight: 800, padding: '2px 8px', borderRadius: 999, whiteSpace: 'nowrap' }}>{tipPct}%</span>
                    </div>
                    <input type="range" className="tip-slider" min={0} max={25} step={0.5} value={tipPct} onChange={e => setTipPct(Number(e.target.value))} style={{ background: `linear-gradient(to right, #2B5CE6 ${(tipPct / 25) * 100}%, #E2E8F0 ${(tipPct / 25) * 100}%)` }} />
                    <div style={{ textAlign: 'right', marginTop: 6 }}>
                      <button type="button" onClick={() => setCustomTipOpen(true)} style={{ background: 'none', border: 'none', color: '#2B5CE6', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>Enter custom tip</button>
                    </div>
                  </>
                )}

                {customTipOpen && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', flex: 1, border: '1.5px solid #E2E8F0', borderRadius: 9, padding: '8px 12px' }}>
                      <span style={{ color: '#64748B', marginRight: 6 }}>$</span>
                      <input inputMode="decimal" placeholder="0.00" value={customTip} onChange={e => setCustomTip(e.target.value.replace(/[^0-9.]/g, ''))}
                        style={{ flex: 1, border: 'none', outline: 'none', fontSize: 16, fontWeight: 700, color: '#0D1F6E', fontFamily: 'inherit', background: 'transparent' }} />
                    </div>
                    <button type="button" onClick={() => { setCustomTipOpen(false); setCustomTip('') }} style={{ background: 'none', border: 'none', color: '#94A3B8', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>Use slider</button>
                  </div>
                )}

                {tipAmount > 0 ? (
                  <div style={{ background: '#FFFBEB', borderRadius: 10, padding: '10px 14px', marginTop: 14, fontSize: 12.5, color: '#92400E', fontWeight: 600 }}>Thank you for keeping Tailgate free for teams!</div>
                ) : (
                  <div style={{ background: '#FFFBEB', borderRadius: 10, padding: '12px 14px', marginTop: 14 }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: '#92400E', marginBottom: 2 }}>Are you able to add a tip?</div>
                    <div style={{ fontSize: 12, color: '#B45309', marginBottom: 10, lineHeight: 1.45 }}>Tips keep Tailgate free for teams, schools, and nonprofits, so more groups can fundraise.</div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      {[2.5, 5, 7.5].map(t => (
                        <button key={t} type="button" onClick={() => { setCustomTipOpen(false); setTipPct(t) }}
                          style={{ flex: 1, padding: '8px', borderRadius: 999, border: '1.5px solid #FCD34D', background: '#fff', color: '#92400E', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>{t}%</button>
                      ))}
                    </div>
                    <div style={{ fontSize: 11.5, color: '#B45309', marginTop: 8 }}>Your tip: {usd(tipAmount)}</div>
                  </div>
                )}
              </div>
            </>
          )}

          <Divider />

          {/* Donor details + summary + pay */}
          <div style={{ padding: '18px 20px 20px' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', marginBottom: 16 }}>
              <input type="checkbox" checked={anonymous} onChange={e => setAnonymous(e.target.checked)} style={{ width: 16, height: 16, accentColor: '#2B5CE6' }} />
              <span style={{ fontSize: 13, color: '#0D1F6E' }}>Don&apos;t display my name publicly on this fundraiser</span>
            </label>

            <input placeholder="Your name *" value={name} onChange={e => setName(e.target.value)} style={field} />
            <input placeholder="Email (for your receipt & to access your giving) *" type="email" value={email} onChange={e => setEmail(e.target.value)} style={field} />

            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: '#0D1F6E', margin: '4px 0 6px' }}>Add a note (optional)</label>
            <textarea value={note} maxLength={200} rows={3} placeholder={`Leave a message for ${org.name}...`} onChange={e => setNote(e.target.value)}
              style={{ ...field, resize: 'vertical' as const, minHeight: 70, lineHeight: 1.5, marginBottom: 2 }} />
            <div style={{ fontSize: 11, color: '#94A3B8', textAlign: 'right', marginBottom: 8 }}>{note.length}/200</div>

            <div style={{ background: '#F8FAFF', borderRadius: 12, padding: '14px 16px', marginTop: 6 }}>
              <Row k={mode === 'monthly' ? 'Your monthly gift' : 'Your donation'} v={usd(principal)} />
              {mode === 'monthly' ? (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', padding: '3px 0' }}>
                  <span style={{ fontSize: 13, color: '#64748B', fontWeight: 500, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    Recurring fee (5%)
                    <button type="button" onClick={() => setShowFeeInfo(true)} title="What's this fee?" style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: '#94A3B8', display: 'inline-flex' }}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10" /><line x1="12" y1="16" x2="12" y2="12" /><line x1="12" y1="8" x2="12.01" y2="8" /></svg>
                    </button>
                  </span>
                  <span style={{ fontSize: 13, fontWeight: 700, color: '#0D1F6E' }}>{usd(tipAmount)}</span>
                </div>
              ) : (
                <Row k="Tailgate tip" v={usd(tipAmount)} />
              )}
              {/* Processing fee is folded into the total (hidden, GoFundMe-style) — no line item. */}
              <div style={{ height: 1, background: '#E2E8F0', margin: '8px 0' }} />
              <Row k={mode === 'monthly' ? 'Total per month' : 'Total due today'} v={usd(total)} bold />
            </div>

            {showFeeInfo && (
              <div onClick={() => setShowFeeInfo(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.5)', zIndex: 1100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
                <div onClick={e => e.stopPropagation()} style={{ position: 'relative', background: '#fff', borderRadius: 18, padding: '30px 26px', width: '100%', maxWidth: 420, textAlign: 'center', boxShadow: '0 24px 70px rgba(0,0,0,0.25)' }}>
                  <button onClick={() => setShowFeeInfo(false)} aria-label="Close" style={{ position: 'absolute', top: 14, right: 16, background: 'none', border: 'none', cursor: 'pointer', color: '#94A3B8', fontSize: 22, lineHeight: 1, fontFamily: 'inherit' }}>×</button>
                  <div style={{ width: 56, height: 56, borderRadius: '50%', background: '#ECFDF5', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', marginBottom: 14 }}>
                    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#059669" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22V12" /><path d="M12 12C12 8 9 5 4 5c0 5 3 8 8 8z" /><path d="M12 13c0-3.5 2.5-6.5 7-6.5 0 4.5-2.5 7-7 7z" /></svg>
                  </div>
                  <div style={{ fontSize: 21, fontWeight: 800, color: '#0D1F6E', marginBottom: 10 }}>What&apos;s this fee?</div>
                  <p style={{ fontSize: 14, color: '#64748B', lineHeight: 1.6, margin: 0 }}>A 5% fee applies to each recurring donation. This helps us maintain a 0% platform fee for organizers and enables the ease of automatic, recurring donations.</p>
                </div>
              </div>
            )}

            {phase === 'form' && (
              <>
                {formErr && <div style={{ color: '#DC2626', fontSize: 12.5, marginTop: 12 }}>{formErr}</div>}
                <button onClick={startPayment} disabled={creating} style={{
                  width: '100%', minHeight: 52, marginTop: 14, padding: '15px', borderRadius: 12, border: 'none',
                  background: creating ? '#94A3B8' : '#0D1F6E', color: '#fff', fontSize: 16, fontWeight: 800,
                  cursor: creating ? 'wait' : 'pointer', fontFamily: 'inherit',
                }}>
                  {creating ? 'Starting…' : `${mode === 'monthly' ? `Give ${usd(total)} monthly` : `Donate ${usd(total)}`} →`}
                </button>
                {mode === 'monthly' && (
                  <div style={{ fontSize: 11.5, color: '#64748B', textAlign: 'center', marginTop: 8, lineHeight: 1.5 }}>
                    By continuing, you agree to a recurring monthly charge of <strong style={{ color: '#0D1F6E' }}>{usd(total)}</strong> until it is canceled by you or us. Cancel anytime — a link is in every receipt.
                  </div>
                )}
                <div style={{ fontSize: 11, color: '#94A3B8', textAlign: 'center', marginTop: 10, lineHeight: 1.5 }}>
                  By clicking, you agree to Tailgate&apos;s Terms and Privacy Policy.<br />
                  Tailgate guarantees a full refund within 24 hours if there&apos;s an issue.
                </div>
              </>
            )}

            {phase === 'pay' && clientSecret && (
              <div style={{ marginTop: 16 }}>
                <div style={{ fontSize: 12.5, color: '#64748B', marginBottom: 10, textAlign: 'center' }}>
                  You&apos;ll be charged <strong style={{ color: '#0D1F6E' }}>{usd(lockedTotal)}</strong>{mode === 'monthly' ? '/mo' : ''}. Need to change it? Go back.
                </div>
                <Elements stripe={stripePromise} options={{ clientSecret, customerSessionClientSecret: custSessionSecret || undefined, appearance }}>
                  <DonateConfirm total={lockedTotal} name={name} email={email} onSuccess={handleSuccess} onBack={() => { setPhase('form'); setClientSecret(null); setCustSessionSecret(null) }} />
                </Elements>
              </div>
            )}
          </div>
        </div>

        {/* Recent supporters — momentum. Names respect the "don't display my name" toggle (server-side). */}
        {recentDonors.length > 0 && (
          <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 16, padding: '18px', marginTop: 16 }}>
            <div style={{ fontSize: 14, fontWeight: 800, color: '#0D1F6E', marginBottom: 12 }}>{donorTotal.toLocaleString()} {donorTotal === 1 ? 'person has' : 'people have'} donated</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, maxHeight: 220, overflowY: 'auto' }}>
              {recentDonors.map((d, i) => (
                <div key={i} style={{ display: 'flex', gap: 11, alignItems: 'flex-start' }}>
                  <div style={{ flexShrink: 0, width: 36, height: 36, borderRadius: '50%', background: '#EEF1FC', color: '#2B5CE6', fontSize: 12.5, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{initialsD(d.name)}</div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline' }}>
                      <span style={{ fontSize: 13.5, fontWeight: 700, color: '#0D1F6E', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.name}</span>
                      {d.amount > 0 && <span style={{ flexShrink: 0, fontSize: 13.5, fontWeight: 800, color: '#059669' }}>{usd(d.amount)}</span>}
                    </div>
                    {d.created_at && <div style={{ fontSize: 11.5, color: '#94A3B8' }}>{relTime(d.created_at)}</div>}
                    {d.note && <div style={{ fontSize: 12.5, color: '#475569', lineHeight: 1.45, marginTop: 3 }}>{d.note}</div>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div style={{ textAlign: 'center', marginTop: 20, fontSize: 12, color: '#94A3B8' }}>
          Powered by <strong style={{ color: '#0D1F6E' }}>Tailgate</strong>
        </div>
      </div>
    </div>
  )
}

function Row({ k, v, bold }: { k: string; v: string; bold?: boolean }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', padding: '3px 0' }}>
      <span style={{ fontSize: bold ? 14 : 13, color: bold ? '#0D1F6E' : '#64748B', fontWeight: bold ? 800 : 500 }}>{k}</span>
      <span style={{ fontSize: bold ? 16 : 13, fontWeight: bold ? 800 : 700, color: '#0D1F6E' }}>{v}</span>
    </div>
  )
}

function relTime(iso?: string | null): string {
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
const initialsD = (n?: string | null) => (n || 'A').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase()

const field: React.CSSProperties = { width: '100%', padding: '12px 12px', border: '1.5px solid #E2E8F0', borderRadius: 9, fontSize: 16, fontFamily: 'inherit', color: '#0F172A', background: '#fff', outline: 'none', marginBottom: 8, boxSizing: 'border-box' }   /* 16px prevents iOS zoom */
const arrowBtn: React.CSSProperties = { width: 28, height: 28, borderRadius: '50%', border: '1.5px solid #E2E8F0', background: '#fff', color: '#0D1F6E', fontSize: 16, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', display: 'flex', alignItems: 'center', justifyContent: 'center', lineHeight: 1 }
