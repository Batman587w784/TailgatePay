'use client'
// app/dashboard/page.tsx

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { rollingGoal } from '@/lib/goals'
import { useIsMobile } from '@/lib/useIsMobile'
import { ShareModal } from '@/components/ShareModal'
import { nativeShare, shareMessages } from '@/lib/share'
import Link from 'next/link'

// ── Types ──────────────────────────────────────────────────────────
interface Org {
  id: string
  name: string
  slug: string
  org_type: string
  city: string
  state_abbr: string
  logo_url: string | null
  stripe_account_id: string | null
  fundraising_enabled: boolean
  shop_enabled: boolean
  donations_enabled: boolean
  cards_enabled: boolean
  fundraising_raised: number
  fundraising_goal_amount: number | null
}

interface ProfileTask {
  id: string
  label: string
  sub: string
  points: number
  done: boolean
  action: string
  actionLabel: string
  unlocks: string
}

// ── Helpers ────────────────────────────────────────────────────────
function getProfileTasks(org: Org, emailVerified: boolean, memberCount: number, poolCount: number): ProfileTask[] {
  return [
    {
      id: 'logo',
      label: 'Add your logo',
      sub: 'Upload your org photo or logo',
      points: 20,
      done: !!org.logo_url,
      action: '/dashboard/settings',
      actionLabel: 'Upload logo',
      unlocks: 'Custom public page',
    },
    {
      id: 'stripe',
      label: 'Connect bank account',
      sub: 'Link Stripe to collect payments',
      points: 25,
      done: !!org.stripe_account_id,
      action: '/dashboard/settings',
      actionLabel: 'Connect Stripe',
      unlocks: 'Payment collection',
    },
    {
      id: 'member',
      label: 'Add your first member',
      sub: 'Invite someone to your org',
      points: 15,
      done: memberCount > 0,
      action: '/dashboard/members',
      actionLabel: 'Add members',
      unlocks: 'Member management',
    },
    {
      id: 'pool',
      label: 'Create a payment',
      sub: 'Set up your first payment',
      points: 25,
      done: poolCount > 0,
      action: '/dashboard/pools',
      actionLabel: 'Create payment',
      unlocks: 'Payments',
    },
    {
      id: 'goal',
      label: 'Set a fundraising goal',
      sub: 'Give your org something to work toward',
      points: 15,
      done: !!org.fundraising_goal_amount,
      action: '/dashboard/fundraising',
      actionLabel: 'Set goal',
      unlocks: 'Public progress bar',
    },
  ]
}

function getScore(tasks: ProfileTask[]) {
  return tasks.filter(t => t.done).reduce((sum, t) => sum + t.points, 0)
}

function getDeploymentSuggestions(org: Org) {
  const suggestions = []
  if (!org.fundraising_enabled)
    suggestions.push({ label: 'Launch a fundraiser', sub: 'Accept donations and track your goal publicly', href: '/dashboard/fundraising', color: '#2B5CE6' })
  if (!org.shop_enabled)
    suggestions.push({ label: 'Open your Spirit Shop', sub: 'Sell branded gear — zero inventory needed', href: '/dashboard/shop', color: '#059669' })
  if (!org.cards_enabled)
    suggestions.push({ label: 'Enable Discount Cards', sub: 'Sell cards to fund your entire season', href: '/dashboard/cards', color: '#7C3AED' })
  if (!org.donations_enabled && org.fundraising_enabled)
    suggestions.push({ label: 'Turn on donations', sub: 'Let supporters contribute any amount', href: '/dashboard/fundraising', color: '#B45309' })
  return suggestions.slice(0, 3)
}

// ── Component ──────────────────────────────────────────────────────
export default function DashboardHome() {
  const router = useRouter()
  const supabase = createClient()
  const isMobile = useIsMobile()

  const [org, setOrg] = useState<Org | null>(null)
  const [pageIsOwner, setPageIsOwner] = useState(true)
  const [memberCount, setMemberCount] = useState(0)
  const [poolCount, setPoolCount] = useState(0)           // total pools (profile completion)
  const [activePoolCount, setActivePoolCount] = useState(0) // active pools (headline metric)
  const [firstName, setFirstName] = useState('')
  const [loading, setLoading] = useState(true)
  const [emailBanner, setEmailBanner] = useState(false)
  const [emailVerified, setEmailVerified] = useState(false)

  // Real Stripe Connect balance — loaded separately so the page renders first
  const [balance, setBalance] = useState<number | null>(null)
  const [balanceConnected, setBalanceConnected] = useState(false)
  const [balanceLoading, setBalanceLoading] = useState(true)
  const [balanceError, setBalanceError] = useState(false)

  // Monthly recurring revenue
  const [mrr, setMrr] = useState(0)
  const [mrrDonors, setMrrDonors] = useState(0)

  // Budget (money) accounts
  const [budgetAccounts, setBudgetAccounts] = useState<{ id: string; name: string; color: string; allocated: number; spent: number }[]>([])

  // One-time "how your money is organized" intro
  const [showIntro, setShowIntro] = useState(false)

  // Money in over the last 6 weeks (chart)
  const [weeklyIn, setWeeklyIn] = useState<number[]>([0, 0, 0, 0, 0, 0])
  const [refStats, setRefStats] = useState<{ referral_token: string | null; orgs_referred: number; cards_sold: number; total_earned: number } | null>(null)
  const [refCopied, setRefCopied] = useState(false)
  const [linkCopied, setLinkCopied] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  // After-setup analytics
  const [activePools, setActivePools] = useState<{ id: string; name: string; type: string; collected_amount: number; slug: string | null; cover_image_url?: string | null; cover_gradient?: string | null }[]>([])
  const [totalCollected, setTotalCollected] = useState(0)
  const [recentPayments, setRecentPayments] = useState<{ name: string; pool: string; amount: number; date: string }[]>([])
  const [donationsThisMonth, setDonationsThisMonth] = useState(0)
  const [topDistributors, setTopDistributors] = useState<{ name: string; amt: number }[]>([])
  const [recentMembers, setRecentMembers] = useState<{ name: string; role: string; status: string }[]>([])
  const [activeMemberCount, setActiveMemberCount] = useState(0)
  const [pendingCount, setPendingCount] = useState(0)
  const [showGoal, setShowGoal] = useState(false)
  const [goalInput, setGoalInput] = useState('')
  useEffect(() => {
    if (!org) return
    ;(async () => { try { const r = await fetch('/api/referrals'); if (r.ok) setRefStats(await r.json()) } catch {} })()
  }, [org?.id])

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) { router.push('/start'); return }

      // Check email verified — present AND confirmed
      const confirmed = !!(user.email && (user as any).email_confirmed_at)
      setEmailVerified(confirmed)
      if (!user.email) setEmailBanner(true)

      // Load user profile
      const { data: profile } = await supabase
        .from('users').select('*').eq('id', user.id).single()
      if (profile?.first_name) setFirstName(profile.first_name)

      // Load org via session (resolves owner OR invited org_admin — not just owner_id)
      const sres = await fetch('/api/session')
      const { session } = await sres.json().catch(() => ({ session: null }))
      const orgData = session?.org
      if (!orgData) { router.push('/start'); return }
      setOrg(orgData)
      setPageIsOwner(!!session.isOwner)
      if (typeof window !== 'undefined' && !localStorage.getItem(`tg_intro_${orgData.id}`)) setShowIntro(true)

      // Load counts — total pools (for profile) and active pools (for the metric)
      const [{ count: mCount }, { count: totalPools }, { count: activePools }] = await Promise.all([
        supabase.from('org_members').select('*', { count: 'exact', head: true }).eq('org_id', orgData.id),
        supabase.from('tailgate_pools').select('*', { count: 'exact', head: true }).eq('org_id', orgData.id),
        supabase.from('tailgate_pools').select('*', { count: 'exact', head: true }).eq('org_id', orgData.id).eq('is_active', true),
      ])
      setMemberCount(mCount ?? 0)
      setPoolCount(totalPools ?? 0)
      setActivePoolCount(activePools ?? 0)

      // Monthly recurring — active subscriptions (RLS lets owners read their own)
      const { data: subs } = await supabase
        .from('recurring_donors')
        .select('amount_cents')
        .eq('org_id', orgData.id)
        .eq('status', 'active')
      setMrr((subs ?? []).reduce((sum, r) => sum + (r.amount_cents || 0), 0) / 100)
      setMrrDonors((subs ?? []).length)

      // Budget accounts
      const { data: accts } = await supabase
        .from('budget_accounts')
        .select('id, name, color, allocated, spent')
        .eq('org_id', orgData.id)
        .order('created_at', { ascending: true })
      setBudgetAccounts(accts ?? [])

      // Money in over the last 6 weeks (donations + paid pool contributions)
      const since = new Date(); since.setDate(since.getDate() - 42)
      const sinceISO = since.toISOString()
      const now = Date.now()
      const wkIdx = (iso: string) => Math.min(5, Math.max(0, 5 - Math.floor((now - new Date(iso).getTime()) / (7 * 24 * 3600 * 1000))))
      const [{ data: donoRows }, { data: poolIdRows }] = await Promise.all([
        supabase.from('donations').select('amount, created_at').eq('org_id', orgData.id).gte('created_at', sinceISO),
        supabase.from('tailgate_pools').select('id, name, type, collected_amount, is_active, slug, cover_image_url, cover_gradient').eq('org_id', orgData.id),
      ])
      const buckets = [0, 0, 0, 0, 0, 0]
      for (const d of donoRows ?? []) buckets[wkIdx(d.created_at)] += Number(d.amount) || 0
      const poolIds = (poolIdRows ?? []).map(p => p.id)
      if (poolIds.length) {
        const { data: contribRows } = await supabase.from('pool_contributors').select('amount_paid, paid_at').in('pool_id', poolIds).eq('status', 'paid').gte('paid_at', sinceISO)
        for (const c of contribRows ?? []) if (c.paid_at) buckets[wkIdx(c.paid_at)] += Number(c.amount_paid) || 0
      }
      setWeeklyIn(buckets)

      // After-setup analytics
      const allPools: any[] = poolIdRows ?? []
      setActivePools(allPools.filter(p => p.is_active).map(p => ({ id: p.id, name: p.name, type: p.type, collected_amount: Number(p.collected_amount) || 0, slug: p.slug, cover_image_url: p.cover_image_url, cover_gradient: p.cover_gradient })))
      setTotalCollected(allPools.reduce((s, p) => s + (Number(p.collected_amount) || 0), 0))
      const poolName: Record<string, string> = Object.fromEntries(allPools.map(p => [p.id, p.name]))
      if (poolIds.length) {
        const { data: pay } = await supabase.from('pool_contributors').select('name, amount_paid, paid_at, pool_id').in('pool_id', poolIds).eq('status', 'paid').order('paid_at', { ascending: false }).limit(5)
        setRecentPayments((pay ?? []).map(p => ({ name: p.name || 'Someone', pool: poolName[p.pool_id] || 'Pool', amount: Number(p.amount_paid) || 0, date: p.paid_at })))
      }
      const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0)
      const { data: allDonos } = await supabase.from('donations').select('amount, created_at, distributor_token').eq('org_id', orgData.id)
      setDonationsThisMonth((allDonos ?? []).filter(d => new Date(d.created_at).getTime() >= monthStart.getTime()).reduce((s, d) => s + (Number(d.amount) || 0), 0))
      const byTok: Record<string, number> = {}
      for (const d of allDonos ?? []) if (d.distributor_token) byTok[d.distributor_token] = (byTok[d.distributor_token] || 0) + (Number(d.amount) || 0)
      const { data: memRows } = await supabase.from('org_members').select('name, role, status, distributor_link_token, created_at').eq('org_id', orgData.id).order('created_at', { ascending: false })
      const mems: any[] = memRows ?? []
      setRecentMembers(mems.slice(0, 5).map(m => ({ name: m.name || 'Member', role: m.role, status: m.status })))
      setActiveMemberCount(mems.filter(m => m.status === 'active').length)
      setPendingCount(mems.filter(m => m.status === 'pending').length)
      const tokName: Record<string, string> = Object.fromEntries(mems.map(m => [m.distributor_link_token, m.name]))
      setTopDistributors(Object.entries(byTok).map(([tok, amt]) => ({ name: tokName[tok] || 'Member', amt })).sort((a, b) => b.amt - a.amt).slice(0, 3))

      setLoading(false)

      // Real Stripe balance — fetched after first paint so Stripe latency doesn't block the dashboard
      try {
        const res = await fetch(`/api/stripe/balance?org_id=${orgData.id}`)
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || 'Failed to load balance')
        setBalance(data.available ?? 0)
        setBalanceConnected(!!data.connected)
      } catch {
        setBalanceError(true)
      } finally {
        setBalanceLoading(false)
      }
    }
    load()
  }, [])

  if (loading || !org) {
    return (
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh' }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ width: 40, height: 40, borderRadius: '50%', border: '3px solid #E2E8F0', borderTopColor: '#2B5CE6', animation: 'spin 0.7s linear infinite', margin: '0 auto 12px' }} />
          <div style={{ fontSize: 13, color: '#94A3B8' }}>Loading your dashboard...</div>
        </div>
      </div>
    )
  }

  const tasks = getProfileTasks(org, emailVerified, memberCount, poolCount)
  const score = getScore(tasks)
  const maxScore = tasks.reduce((s, t) => s + t.points, 0)
  const pct = Math.round((score / maxScore) * 100)
  const suggestions = getDeploymentSuggestions(org)
  const nextTask = tasks.find(t => !t.done)
  const totalAllocated = budgetAccounts.reduce((s, a) => s + (a.allocated || 0), 0)
  const primaryBalance = Math.max(0, (balance ?? 0) - totalAllocated)

  // Setup is "complete" when logo + Stripe + ≥1 member + ≥1 pool (goal is automatic).
  const setupComplete = !!(org as any).logo_url && !!(org as any).stripe_account_id && memberCount >= 1 && poolCount >= 1
  const raisedAmt = org.fundraising_raised ?? 0
  const goalAmt = org.fundraising_goal_amount || rollingGoal(raisedAmt)
  const goalPct = goalAmt ? Math.min(100, Math.round((raisedAmt / goalAmt) * 100)) : 0
  async function saveGoal() {
    const amt = parseInt(goalInput.replace(/[^0-9]/g, ''), 10)
    if (!amt || !org) return
    await supabase.from('orgs').update({ fundraising_goal_amount: amt }).eq('id', org.id)
    setOrg({ ...org, fundraising_goal_amount: amt })
    setShowGoal(false)
  }
  // One-click add-on opt-ins
  async function optIn(field: 'shop_enabled' | 'sponsors_enabled') {
    if (!org) return
    await supabase.from('orgs').update({ [field]: true }).eq('id', org.id)
    setOrg({ ...org, [field]: true } as any)
  }
  async function startCardsOptIn() {
    if (!org) return
    await supabase.from('orgs').update({ card_status: 'requested', card_requested_at: new Date().toISOString() }).eq('id', org.id)
    try { await fetch('/api/cards/request', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ org_id: org.id }) }) } catch { /* best-effort */ }
    setOrg({ ...org, card_status: 'requested' } as any)
  }

  // ── Switch-style MOBILE home ──────────────────────────────────────
  if (isMobile) {
    const chev = <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6" /></svg>
    const balCard: React.CSSProperties = { flexShrink: 0, width: 158, minHeight: 112, scrollSnapAlign: 'start', borderRadius: 16, padding: 14, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', textDecoration: 'none', boxShadow: '0 6px 18px rgba(13,31,110,0.14)' }
    const pill: React.CSSProperties = { flexShrink: 0, display: 'flex', alignItems: 'center', gap: 6, padding: '10px 14px', borderRadius: 999, border: '1.5px solid #E2E8F0', background: '#fff', color: '#0D1F6E', fontSize: 13, fontWeight: 700, textDecoration: 'none', whiteSpace: 'nowrap', minHeight: 44 }
    const cover = (p: any) => p.cover_image_url ? `center/cover no-repeat url(${p.cover_image_url})` : (p.cover_gradient || 'linear-gradient(135deg,#0D1F6E,#2B5CE6)')
    const publicUrl = `https://tailgatepay.com/${org.slug}`
    const sharePublic = async () => {
      try {
        if (typeof navigator !== 'undefined' && (navigator as any).share) {
          await (navigator as any).share({ title: org.name, text: `Support ${org.name} on Tailgate`, url: publicUrl })
        } else {
          navigator.clipboard.writeText(publicUrl); setLinkCopied(true); setTimeout(() => setLinkCopied(false), 2000)
        }
      } catch { /* user dismissed the share sheet */ }
    }
    return (
      <div style={{ padding: '14px 14px 24px', fontFamily: "'DM Sans', system-ui, sans-serif" }}>
        {/* One-time intro */}
        {showIntro && org && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(13,31,110,0.45)', zIndex: 1400, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
            <div style={{ background: '#fff', borderRadius: '18px 18px 0 0', padding: 22, width: '100%', maxHeight: '88vh', overflowY: 'auto' }}>
              <h2 style={{ fontSize: 19, fontWeight: 800, color: '#0D1F6E', marginBottom: 14 }}>How your money is organized</h2>
              <p style={{ fontSize: 13.5, color: '#64748B', lineHeight: 1.55, marginBottom: 18 }}>Everything you raise sits in your <strong style={{ color: '#0D1F6E' }}>Primary Balance</strong>. Split it into budgets for your groups, and assign admins to each. Money an admin raises without a budget lands in your Primary Balance.</p>
              <button onClick={() => { localStorage.setItem(`tg_intro_${org.id}`, '1'); setShowIntro(false) }} style={{ width: '100%', padding: 14, borderRadius: 12, background: '#0D1F6E', color: '#fff', fontSize: 15, fontWeight: 800, border: 'none', fontFamily: 'inherit' }}>Got it</button>
            </div>
          </div>
        )}

        <div style={{ marginBottom: 16 }}>
          <h1 style={{ fontSize: 23, fontWeight: 800, color: '#0D1F6E' }}>{firstName ? `Hey, ${firstName}` : 'Welcome'}</h1>
          <p style={{ fontSize: 13, color: '#64748B', marginTop: 2 }}>Here&apos;s {org.name}</p>
        </div>

        {/* Budgets — horizontal scroll row */}
        {pageIsOwner && (
          <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <div style={{ fontSize: 17, fontWeight: 800, color: '#0D1F6E' }}>Budgets</div>
              <Link href="/dashboard/budget" style={{ background: '#EEF3FF', color: '#2B5CE6', padding: '7px 13px', borderRadius: 999, fontSize: 12.5, fontWeight: 700, textDecoration: 'none' }}>View budgets →</Link>
            </div>
            <div style={{ display: 'flex', gap: 12, overflowX: 'auto', scrollSnapType: 'x mandatory', margin: '0 -14px', padding: '0 14px 8px' }}>
              <Link href="/dashboard/budget" style={{ ...balCard, background: 'linear-gradient(135deg,#0D1F6E 0%,#2B5CE6 130%)' }}>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: 'rgba(255,255,255,0.8)' }}>Primary Balance</div>
                <div style={{ fontSize: 25, fontWeight: 800, color: '#fff', marginTop: 6 }}>{balanceLoading ? '—' : `$${primaryBalance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}</div>
                <div style={{ marginTop: 'auto', alignSelf: 'stretch', display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: 'rgba(255,255,255,0.75)' }}><span style={{ fontSize: 11 }}>Unassigned</span>{chev}</div>
              </Link>
              {budgetAccounts.map(a => (
                <Link key={a.id} href="/dashboard/budget" style={{ ...balCard, background: '#15214F' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, maxWidth: '100%' }}>
                    <span style={{ width: 9, height: 9, borderRadius: '50%', background: a.color, flexShrink: 0 }} />
                    <span style={{ fontSize: 12, fontWeight: 700, color: 'rgba(255,255,255,0.85)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.name}</span>
                  </div>
                  <div style={{ fontSize: 23, fontWeight: 800, color: '#fff', marginTop: 6 }}>${Math.max(0, (a.allocated || 0) - (a.spent || 0)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
                  <div style={{ marginTop: 'auto', alignSelf: 'stretch', display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: 'rgba(255,255,255,0.55)' }}><span style={{ fontSize: 10.5 }}>of ${(a.allocated || 0).toLocaleString()}</span>{chev}</div>
                </Link>
              ))}
              <Link href="/dashboard/budget" style={{ ...balCard, boxShadow: 'none', border: '1.5px dashed #CBD5E1', background: '#FAFBFF', justifyContent: 'center', color: '#94A3B8', fontSize: 13, fontWeight: 700 }}>+ Add account</Link>
            </div>

            {/* Action pills */}
            <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4, marginTop: 12 }}>
              <Link href="/dashboard/budget" style={pill}>Move money</Link>
              <Link href="/dashboard/budget" style={pill}>Add account</Link>
              <Link href="/dashboard/budget" style={pill}>Withdraw</Link>
            </div>

            {/* Access the public link — opens the share sheet (Copy link = link only; Message/WhatsApp add the sentence) */}
            <button onClick={async () => { if (!await nativeShare({ url: publicUrl, text: shareMessages.org(org.name), title: org.name })) setShareOpen(true) }} style={{ width: '100%', marginTop: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, background: '#0D1F6E', color: '#fff', border: 'none', borderRadius: 12, padding: '13px', fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', WebkitAppearance: 'none', appearance: 'none' }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><line x1="8.6" y1="13.5" x2="15.4" y2="17.5" /><line x1="15.4" y1="6.5" x2="8.6" y2="10.5" /></svg>
              Access your organization&apos;s public link
            </button>
            <ShareModal open={shareOpen} onClose={() => setShareOpen(false)} url={publicUrl} orgName={org.name} shareText={shareMessages.org(org.name)} title="Share your public page" />
          </>
        )}

        {/* Money Pools */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '24px 0 12px' }}>
          <div style={{ fontSize: 17, fontWeight: 800, color: '#0D1F6E' }}>Money Pools</div>
          <Link href="/dashboard/pools/new" style={{ background: '#0D1F6E', color: '#fff', padding: '8px 14px', borderRadius: 999, fontSize: 13, fontWeight: 700, textDecoration: 'none' }}>+ Create</Link>
        </div>
        {activePools.length === 0 ? (
          <Link href="/dashboard/pools/new" style={{ display: 'block', background: '#fff', border: '1.5px dashed #E2E8F0', borderRadius: 14, padding: '32px 16px', textAlign: 'center', color: '#2B5CE6', fontSize: 14, fontWeight: 700, textDecoration: 'none' }}>Create your first payment →</Link>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {activePools.map(p => (
              <Link key={p.id} href={`/dashboard/pools/${p.id}`} style={{ position: 'relative', display: 'block', height: 180, borderRadius: 16, overflow: 'hidden', background: cover(p), boxShadow: '0 4px 14px rgba(13,31,110,0.12)', textDecoration: 'none' }}>
                <span style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(0,0,0,0.72) 0%, rgba(0,0,0,0.05) 55%, transparent 100%)' }} />
                <span style={{ position: 'absolute', top: 12, right: 12, fontSize: 16, fontWeight: 800, color: '#fff', textShadow: '0 1px 4px rgba(0,0,0,0.4)' }}>${p.collected_amount.toLocaleString()}</span>
                <span style={{ position: 'absolute', top: 12, left: 12, fontSize: 9.5, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.4px', color: '#fff', background: 'rgba(255,255,255,0.22)', padding: '3px 8px', borderRadius: 6 }}>{p.type}</span>
                <span style={{ position: 'absolute', left: 14, right: 14, bottom: 12 }}>
                  <span style={{ display: 'block', fontSize: 17, fontWeight: 800, color: '#fff', textShadow: '0 1px 4px rgba(0,0,0,0.5)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
                  <span style={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: 'rgba(255,255,255,0.85)' }}>${p.collected_amount.toLocaleString()} collected</span>
                </span>
              </Link>
            ))}
            <Link href="/dashboard/pools" style={{ textAlign: 'center', color: '#2B5CE6', fontSize: 13.5, fontWeight: 700, textDecoration: 'none', padding: 8 }}>View all payments →</Link>
          </div>
        )}

        {/* Referral — tap into the full referral page */}
        <Link href="/dashboard/referrals" style={{ display: 'block', background: '#fff', border: '1px solid #E8ECF4', borderRadius: 14, padding: 16, marginTop: 22, textDecoration: 'none' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <div style={{ fontSize: 14, fontWeight: 800, color: '#0D1F6E' }}>Refer another org, earn 20%</div>
            <span style={{ color: '#CBD5E1', display: 'flex' }}>{chev}</span>
          </div>
          <div style={{ fontSize: 12.5, color: '#64748B', lineHeight: 1.5, marginTop: 6 }}>
            Earn <strong style={{ color: '#0D1F6E' }}>20%</strong> of what every org you refer makes on their Spirit Shop and discount cards — not donations. The more they sell, the more you earn.
          </div>
          <div style={{ display: 'flex', gap: 22, marginTop: 14 }}>
            <div>
              <div style={{ fontSize: 10.5, color: '#94A3B8', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.3px' }}>Referred</div>
              <div style={{ fontSize: 22, fontWeight: 800, color: '#0D1F6E' }}>{refStats?.orgs_referred ?? 0}</div>
            </div>
            <div>
              <div style={{ fontSize: 10.5, color: '#94A3B8', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.3px' }}>Earned</div>
              <div style={{ fontSize: 22, fontWeight: 800, color: '#059669' }}>${(refStats?.total_earned ?? 0).toLocaleString()}</div>
            </div>
          </div>
          <div style={{ fontSize: 12.5, fontWeight: 700, color: '#2B5CE6', marginTop: 14 }}>View your referral page →</div>
        </Link>
      </div>
    )
  }

  return (
    <div style={{ padding: isMobile ? '18px 14px' : '24px 28px', maxWidth: 1100, margin: '0 auto' }}>

      {/* ── One-time intro: how money is organized ── */}
      {showIntro && org && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(13,31,110,0.45)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ background: '#fff', borderRadius: 18, padding: 26, width: '100%', maxWidth: 460, boxShadow: '0 24px 70px rgba(0,0,0,0.25)' }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: '#2B5CE6', textTransform: 'uppercase', letterSpacing: '0.6px', marginBottom: 6 }}>Welcome to Tailgate</div>
            <h2 style={{ fontSize: 20, fontWeight: 800, color: '#0D1F6E', marginBottom: 16 }}>How your money is organized</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginBottom: 22 }}>
              {[
                { icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0110 0v4" /></svg>, title: 'Primary Balance is private', body: "Everything you raise that isn't assigned to a group sits in your Primary Balance - only you, the owner, can see it." },
                { icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z" /></svg>, title: 'Create budgets for your groups', body: "Split money into budgets (Travel, Teams, Concessions...) so every group is tracked separately." },
                { icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" /></svg>, title: 'Assign admins to budgets', body: "Admins manage only the budgets you give them. An admin with no budget can still fundraise for the org - that money lands in your Primary Balance." },
              ].map((p, i) => (
                <div key={i} style={{ display: 'flex', gap: 12 }}>
                  <span style={{ width: 34, height: 34, borderRadius: 9, background: '#EEF1FC', color: '#2B5CE6', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{p.icon}</span>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 700, color: '#0D1F6E' }}>{p.title}</div>
                    <div style={{ fontSize: 12.5, color: '#64748B', lineHeight: 1.5, marginTop: 2 }}>{p.body}</div>
                  </div>
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <Link href="/dashboard/budget" onClick={() => { localStorage.setItem(`tg_intro_${org.id}`, '1'); setShowIntro(false) }}
                style={{ flex: 1, textAlign: 'center', padding: '12px', borderRadius: 10, background: '#0D1F6E', color: '#fff', fontSize: 14, fontWeight: 800, textDecoration: 'none' }}>
                Create a budget
              </Link>
              <button onClick={() => { localStorage.setItem(`tg_intro_${org.id}`, '1'); setShowIntro(false) }}
                style={{ flex: '0 0 auto', padding: '12px 18px', borderRadius: 10, border: '1.5px solid #E2E8F0', background: '#fff', color: '#64748B', fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
                Got it
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Header ── */}
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ fontSize: 22, fontWeight: 800, color: '#0D1F6E', marginBottom: 4 }}>
          {firstName ? `Welcome back, ${firstName}.` : `Welcome to Tailgate.`}
        </h1>
        <p style={{ fontSize: 14, color: '#64748B' }}>
          Here's what's happening with <strong style={{ color: '#0D1F6E' }}>{org.name}</strong>
        </p>
      </div>

      {/* ── Your accounts (budgets) — front and center ── */}
      <div style={{ marginBottom: 22 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ fontSize: 15, fontWeight: 800, color: '#0D1F6E' }}>Your accounts</div>
            {!pageIsOwner && <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 6, background: '#EEF1FC', color: '#2B5CE6' }}>Admin</span>}
          </div>
          <Link href="/dashboard/budget" style={{ fontSize: 12.5, fontWeight: 700, color: '#2B5CE6', textDecoration: 'none' }}>Manage budgets →</Link>
        </div>
        {/* Budget summary — balance + allocated/unassigned readily visible */}
        {pageIsOwner && balanceConnected && (
          <div style={{ display: 'flex', gap: 22, marginBottom: 12, flexWrap: 'wrap' }}>
            {[
              { k: 'Balance', v: balance ?? 0 },
              { k: 'Allocated', v: totalAllocated },
              { k: 'Unassigned', v: primaryBalance },
            ].map(s => (
              <div key={s.k}>
                <div style={{ fontSize: 10.5, color: '#94A3B8', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.3px' }}>{s.k}</div>
                <div style={{ fontSize: 16, fontWeight: 800, color: '#0D1F6E' }}>${s.v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
              </div>
            ))}
          </div>
        )}
        <div style={{ display: 'flex', gap: 12, overflowX: 'auto', paddingBottom: 4 }}>
          {/* Primary Balance — owner only */}
          {pageIsOwner && (
          <Link href="/dashboard/budget" style={{ ...acctCard, background: 'linear-gradient(135deg, #0D1F6E 0%, #2B5CE6 100%)', color: '#fff', textDecoration: 'none' }}>
            <div style={{ fontSize: 12.5, fontWeight: 700, opacity: 0.85 }}>Primary Balance</div>
            <div style={{ fontSize: 24, fontWeight: 800, marginTop: 8 }}>
              {balanceLoading ? '—' : `$${primaryBalance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
            </div>
            <div style={{ fontSize: 11, opacity: 0.75, marginTop: 2 }}>Unassigned</div>
          </Link>
          )}
          {/* Named budgets */}
          {budgetAccounts.map(a => (
            <Link key={a.id} href="/dashboard/budget" style={{ ...acctCard, background: '#fff', border: '1px solid #E8ECF4', textDecoration: 'none' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ width: 9, height: 9, borderRadius: '50%', background: a.color, flexShrink: 0 }} />
                <span style={{ fontSize: 12.5, fontWeight: 700, color: '#64748B', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.name}</span>
              </div>
              <div style={{ fontSize: 24, fontWeight: 800, color: '#0D1F6E', marginTop: 8 }}>
                ${Math.max(0, (a.allocated || 0) - (a.spent || 0)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
              <div style={{ fontSize: 11, color: '#94A3B8', marginTop: 2 }}>of ${(a.allocated || 0).toLocaleString()} allocated</div>
            </Link>
          ))}
          {/* Add budget */}
          <Link href="/dashboard/budget" style={{ ...acctCard, border: '1.5px dashed #CBD5E1', background: '#FAFBFF', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94A3B8', fontWeight: 700, fontSize: 13, textDecoration: 'none', minWidth: 124 }}>
            + Add budget
          </Link>
        </div>
      </div>

      {/* ════ BEFORE SETUP: metrics + getting-started (hidden once complete) ════ */}
      {!setupComplete && (<>
      {/* ── Top metrics row — all real data ── */}
      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(2, 1fr)' : 'repeat(5, 1fr)', gap: isMobile ? 10 : 12, marginBottom: 20 }}>

        {/* Account balance — real Stripe Connect balance */}
        <div style={metricCard}>
          <div style={metricLabel}>Account balance</div>
          {balanceLoading ? (
            <>
              <div style={{ ...skelBar, width: '70%', height: 24, marginBottom: 6 }} />
              <div style={{ ...skelBar, width: '45%', height: 12 }} />
            </>
          ) : balanceError ? (
            <>
              <div style={{ fontSize: 24, fontWeight: 800, color: '#94A3B8', marginBottom: 4 }}>—</div>
              <div style={{ fontSize: 12, color: '#DC2626' }}>Couldn't load balance</div>
            </>
          ) : !balanceConnected ? (
            <>
              <div style={{ fontSize: 24, fontWeight: 800, color: '#0D1F6E', marginBottom: 4 }}>$0.00</div>
              <Link href="/dashboard/settings" style={metricAction}>Connect Stripe →</Link>
            </>
          ) : (
            <>
              <div style={{ fontSize: 24, fontWeight: 800, color: '#0D1F6E', marginBottom: 4 }}>
                ${(balance ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
              <div style={{ fontSize: 12, color: '#94A3B8' }}>Available in Stripe</div>
            </>
          )}
        </div>

        {/* Fundraising raised — from the org record */}
        <div style={metricCard}>
          <div style={metricLabel}>Fundraising raised</div>
          <div style={{ fontSize: 24, fontWeight: 800, color: '#059669', marginBottom: 4 }}>
            ${(org.fundraising_raised ?? 0).toLocaleString()}
          </div>
          <div style={{ fontSize: 12, color: '#94A3B8' }}>
            {org.fundraising_goal_amount ? `of $${org.fundraising_goal_amount.toLocaleString()} goal` : 'All time'}
          </div>
        </div>

        {/* Monthly recurring (MRR) */}
        <div style={metricCard}>
          <div style={metricLabel}>Monthly recurring</div>
          {mrrDonors > 0 ? (
            <>
              <div style={{ fontSize: 24, fontWeight: 800, color: '#7C3AED', marginBottom: 4 }}>
                ${mrr.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/mo
              </div>
              <div style={{ fontSize: 12, color: '#94A3B8' }}>{mrrDonors} active monthly {mrrDonors === 1 ? 'donor' : 'donors'}</div>
            </>
          ) : (
            <>
              <div style={{ fontSize: 24, fontWeight: 800, color: '#0D1F6E', marginBottom: 4 }}>$0.00/mo</div>
              <Link href="/dashboard/fundraising" style={metricAction}>0 monthly donors — Enable →</Link>
            </>
          )}
        </div>

        {/* Members */}
        <div style={metricCard}>
          <div style={metricLabel}>Members</div>
          <div style={{ fontSize: 24, fontWeight: 800, color: '#0D1F6E', marginBottom: 4 }}>{memberCount}</div>
          <Link href="/dashboard/members" style={metricAction}>Invite members →</Link>
        </div>

        {/* Active payments */}
        <div style={metricCard}>
          <div style={metricLabel}>Active payments</div>
          <div style={{ fontSize: 24, fontWeight: 800, color: '#2B5CE6', marginBottom: 4 }}>{activePoolCount}</div>
          <Link href="/dashboard/pools" style={metricAction}>{activePoolCount === 0 ? 'Create payment →' : 'View payments →'}</Link>
        </div>
      </div>

      {/* ── Money in (last 6 weeks) — data viz ── */}
      <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, padding: '18px 20px', marginBottom: 16 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 14 }}>
          <div style={{ fontSize: 14, fontWeight: 800, color: '#0D1F6E' }}>Money in</div>
          <div style={{ fontSize: 12, color: '#94A3B8' }}>Last 6 weeks</div>
        </div>
        {Math.max(...weeklyIn) === 0 ? (
          <div style={{ fontSize: 13, color: '#94A3B8', padding: '24px 0', textAlign: 'center' }}>No money in yet — donations and payments will chart here.</div>
        ) : (
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, height: 132 }}>
            {weeklyIn.map((v, i) => {
              const max = Math.max(...weeklyIn, 1)
              return (
                <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                  <div style={{ fontSize: 10.5, fontWeight: 700, color: '#0D1F6E', height: 14 }}>{v > 0 ? `$${Math.round(v).toLocaleString()}` : ''}</div>
                  <div title={`$${v.toLocaleString()}`} style={{ width: '100%', maxWidth: 54, height: Math.max(4, (v / max) * 88), background: i === 5 ? '#2B5CE6' : '#C7D6FF', borderRadius: '6px 6px 0 0', transition: 'height 0.4s ease' }} />
                  <div style={{ fontSize: 10.5, color: '#94A3B8', fontWeight: 600 }}>{['5 wk', '4 wk', '3 wk', '2 wk', '1 wk', 'This wk'][i]}</div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1.4fr 1fr', gap: 16 }}>

        {/* ── Left column ── */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

          {/* Profile completion */}
          <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, padding: '20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <div>
                <div style={{ fontSize: 14, fontWeight: 700, color: '#0D1F6E' }}>Complete your profile</div>
                <div style={{ fontSize: 12, color: '#94A3B8', marginTop: 2 }}>Each step unlocks a new feature</div>
              </div>
              <div style={{ fontSize: 20, fontWeight: 800, color: pct === 100 ? '#059669' : '#2B5CE6' }}>{pct}%</div>
            </div>

            {/* Progress bar */}
            <div style={{ height: 6, background: '#F0F2F7', borderRadius: 3, overflow: 'hidden', marginBottom: 16 }}>
              <div style={{
                height: '100%', borderRadius: 3,
                width: `${pct}%`,
                background: pct === 100 ? '#059669' : 'linear-gradient(90deg, #0D1F6E, #2B5CE6)',
                transition: 'width 0.5s ease',
              }} />
            </div>

            {/* Task list */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {tasks.map(task => (
                <div key={task.id} style={{
                  display: 'flex', alignItems: 'center', gap: 12,
                  padding: '10px 12px', borderRadius: 8,
                  background: task.done ? '#F8FFF8' : '#FAFBFF',
                  border: `1px solid ${task.done ? '#D1FAE5' : '#E8ECF4'}`,
                }}>
                  {/* Check or circle */}
                  <div style={{
                    width: 22, height: 22, borderRadius: '50%', flexShrink: 0,
                    background: task.done ? '#059669' : '#fff',
                    border: `2px solid ${task.done ? '#059669' : '#E2E8F0'}`,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                  }}>
                    {task.done && <svg width="10" height="10" viewBox="0 0 10 10" fill="none"><path d="M1.5 5l2.5 2.5L8.5 2" stroke="white" strokeWidth="1.8" strokeLinecap="round"/></svg>}
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: task.done ? '#059669' : '#0D1F6E' }}>{task.label}</div>
                    <div style={{ fontSize: 11, color: '#94A3B8', marginTop: 1 }}>Unlocks: {task.unlocks}</div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{
                      fontSize: 11, fontWeight: 700, padding: '2px 7px', borderRadius: 5,
                      background: task.done ? '#ECFDF5' : '#EEF3FF',
                      color: task.done ? '#059669' : '#2B5CE6',
                    }}>+{task.points}pts</span>
                    {!task.done && (
                      <Link href={task.action} style={{
                        fontSize: 11, fontWeight: 700, color: '#2B5CE6',
                        textDecoration: 'none', whiteSpace: 'nowrap',
                      }}>{task.actionLabel} →</Link>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Public page link */}
          <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, padding: '16px 20px' }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#0D1F6E', marginBottom: 10 }}>Your public page</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '9px 13px', background: '#F0F4FF', border: '1px solid rgba(43,92,230,0.2)', borderRadius: 8 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: '#0D1F6E', flex: 1 }}>
                tailgatepay.com/pay/{org.slug}
              </span>
              <button
                onClick={() => navigator.clipboard.writeText(`tailgatepay.com/pay/${org.slug}`)}
                style={{ fontSize: 11, fontWeight: 700, color: '#2B5CE6', background: 'none', border: 'none', cursor: 'pointer' }}>
                Copy
              </button>
              <Link href={`/pay/${org.slug}`} target="_blank" style={{ fontSize: 11, fontWeight: 700, color: '#2B5CE6', textDecoration: 'none' }}>
                Preview →
              </Link>
            </div>
          </div>

        </div>

        {/* ── Right column ── */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

          {/* Deploy your money */}
          {suggestions.length > 0 && (
            <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, padding: '20px' }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: '#0D1F6E', marginBottom: 4 }}>Deploy your balance</div>
              <div style={{ fontSize: 12, color: '#94A3B8', marginBottom: 14 }}>Turn your collections into more money</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {suggestions.map(s => (
                  <Link key={s.label} href={s.href} style={{
                    display: 'flex', alignItems: 'center', gap: 12,
                    padding: '12px 14px', borderRadius: 10,
                    background: '#FAFBFF', border: '1px solid #E8ECF4',
                    textDecoration: 'none', transition: 'all 0.12s',
                  }}>
                    <div style={{ width: 8, height: 8, borderRadius: '50%', background: s.color, flexShrink: 0 }} />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 13, fontWeight: 700, color: '#0D1F6E' }}>{s.label}</div>
                      <div style={{ fontSize: 11, color: '#94A3B8', marginTop: 1 }}>{s.sub}</div>
                    </div>
                    <span style={{ fontSize: 14, color: '#94A3B8' }}>→</span>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {/* Next step nudge */}
          {nextTask && (
            <div style={{
              background: 'linear-gradient(135deg, #0D1F6E 0%, #2B5CE6 100%)',
              borderRadius: 12, padding: '20px',
            }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.6)', textTransform: 'uppercase', letterSpacing: '0.4px', marginBottom: 8 }}>
                Next step
              </div>
              <div style={{ fontSize: 15, fontWeight: 800, color: '#fff', marginBottom: 4 }}>{nextTask.label}</div>
              <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.65)', marginBottom: 14 }}>{nextTask.sub}</div>
              <Link href={nextTask.action} style={{
                display: 'inline-flex', alignItems: 'center', gap: 6,
                background: '#fff', color: '#0D1F6E',
                padding: '8px 16px', borderRadius: 7,
                fontSize: 13, fontWeight: 700, textDecoration: 'none',
              }}>
                {nextTask.actionLabel} →
              </Link>
            </div>
          )}

          {/* All done state */}
          {!nextTask && (
            <div style={{
              background: 'linear-gradient(135deg, #059669 0%, #10B981 100%)',
              borderRadius: 12, padding: '20px', textAlign: 'center',
            }}>
              <div style={{ fontSize: 28, marginBottom: 8 }}></div>
              <div style={{ fontSize: 15, fontWeight: 800, color: '#fff', marginBottom: 4 }}>Profile complete!</div>
              <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.8)' }}>Your org is fully set up</div>
            </div>
          )}

          {/* Quick actions */}
          <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, padding: '16px' }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#0D1F6E', marginBottom: 10 }}>Quick actions</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 7 }}>
              {[
                { label: 'New Payment', href: '/dashboard/pools/new', icon: '' },
                { label: 'Invite Member', href: '/dashboard/members', icon: '' },
                { label: 'Share Page', href: '#', icon: '' },
                { label: 'View Public Page', href: `/pay/${org.slug}`, icon: '' },
              ].map(a => (
                <Link key={a.label} href={a.href} style={{
                  display: 'flex', alignItems: 'center', gap: 7,
                  padding: '9px 10px', borderRadius: 8,
                  border: '1px solid #E8ECF4', background: '#FAFBFF',
                  fontSize: 12.5, fontWeight: 600, color: '#0D1F6E',
                  textDecoration: 'none',
                }}>
                  <span>{a.icon}</span> {a.label}
                </Link>
              ))}
            </div>
          </div>

        </div>
      </div>
      </>)}

      {/* ════ AFTER SETUP: clean analytics view ════ */}
      {setupComplete && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 16, marginBottom: 16 }}>
            {/* Collections */}
            <div style={secCard}>
              <div style={secHead}><span style={secTitle}>Payments</span><Link href="/dashboard/pools" style={secLink}>View all payments →</Link></div>
              <div style={{ display: 'flex', gap: 24, marginBottom: 16 }}>
                <Stat label="Active payments" value={String(activePoolCount)} />
                <Stat label="Collected" value={`$${totalCollected.toLocaleString()}`} color="#059669" />
              </div>
              {activePools.length > 0 && (
                <div style={{ marginBottom: 16 }}>
                  {activePools.slice(0, 4).map(p => (
                    <Link key={p.id} href={`/dashboard/pools/${p.id}`} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 0', borderBottom: '1px solid #F1F5F9', textDecoration: 'none' }}>
                      <span style={{ flex: 1, fontSize: 13.5, fontWeight: 600, color: '#0D1F6E', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
                      <span style={{ fontSize: 10.5, fontWeight: 700, color: '#2B5CE6', background: '#EEF1FC', padding: '2px 7px', borderRadius: 5, textTransform: 'capitalize' }}>{p.type}</span>
                      <span style={{ fontSize: 13, fontWeight: 700, color: '#0D1F6E' }}>${p.collected_amount.toLocaleString()}</span>
                    </Link>
                  ))}
                </div>
              )}
              <div style={secSub}>Recent payments</div>
              {recentPayments.length === 0 ? <div style={emptyTxt}>No payments yet.</div> : recentPayments.map((p, i) => (
                <div key={i} style={feedRow}>
                  <div style={{ minWidth: 0 }}><div style={{ fontSize: 13, fontWeight: 600, color: '#0D1F6E' }}>{p.name}</div><div style={{ fontSize: 11.5, color: '#94A3B8' }}>{p.pool}</div></div>
                  <div style={{ textAlign: 'right' }}><div style={{ fontSize: 13, fontWeight: 700, color: '#059669' }}>${p.amount.toLocaleString()}</div><div style={{ fontSize: 11, color: '#94A3B8' }}>{p.date ? new Date(p.date).toLocaleDateString() : ''}</div></div>
                </div>
              ))}
            </div>

            {/* Fundraising */}
            <div style={secCard}>
              <div style={secHead}><span style={secTitle}>Fundraising</span><Link href="/dashboard/fundraising" style={secLink}>View fundraising →</Link></div>

              {/* Money-in graph — last 6 weeks */}
              <div style={secSub}>Money in — last 6 weeks</div>
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 70, marginBottom: 18 }}>
                {weeklyIn.map((v, i) => {
                  const max = Math.max(...weeklyIn, 1)
                  return (
                    <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                      <div style={{ fontSize: 9, fontWeight: 700, color: '#0D1F6E', height: 11 }}>{v >= 1000 ? `$${(v / 1000).toFixed(1)}k` : v > 0 ? `$${Math.round(v)}` : ''}</div>
                      <div title={`$${v.toLocaleString()}`} style={{ width: '100%', maxWidth: 38, height: Math.max(3, (v / max) * 44), background: i === 5 ? '#2B5CE6' : '#C7D6FF', borderRadius: '4px 4px 0 0', transition: 'height 0.4s ease' }} />
                      <div style={{ fontSize: 9.5, color: '#94A3B8', fontWeight: 600 }}>{['5w', '4w', '3w', '2w', '1w', 'Now'][i]}</div>
                    </div>
                  )
                })}
              </div>

              <div style={{ marginBottom: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6 }}>
                  <span style={{ fontSize: 13.5, fontWeight: 700, color: '#0D1F6E' }}>${raisedAmt.toLocaleString()} <span style={{ color: '#94A3B8', fontWeight: 500 }}>of ${goalAmt.toLocaleString()}</span></span>
                  <button onClick={() => { setGoalInput(String(goalAmt)); setShowGoal(true) }} style={{ fontSize: 11.5, fontWeight: 700, color: '#2B5CE6', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}>Adjust goal</button>
                </div>
                <div style={{ height: 10, background: '#F0F2F7', borderRadius: 5, overflow: 'hidden' }}><div style={{ height: '100%', width: `${goalPct}%`, background: 'linear-gradient(90deg,#0D1F6E,#2B5CE6)' }} /></div>
              </div>
              <div style={{ display: 'flex', gap: 24, marginBottom: 16 }}>
                <Stat label="Donations this month" value={`$${donationsThisMonth.toLocaleString()}`} color="#059669" />
                <Stat label="Monthly recurring" value={`$${mrr.toLocaleString()}/mo`} color="#7C3AED" sub={`${mrrDonors} donor${mrrDonors === 1 ? '' : 's'}`} />
              </div>
              <div style={secSub}>Top fundraisers</div>
              {topDistributors.length === 0 ? <div style={emptyTxt}>Appears after the first card or donation sale.</div> : topDistributors.map((d, i) => (
                <div key={i} style={feedRow}>
                  <span style={{ fontSize: 13, color: '#0D1F6E' }}><span style={{ color: '#2B5CE6', fontWeight: 800, marginRight: 8 }}>{i + 1}</span>{d.name}</span>
                  <span style={{ fontSize: 13, fontWeight: 700, color: '#64748B' }}>${d.amt.toLocaleString()}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Members */}
          <div style={{ ...secCard, marginBottom: 16 }}>
            <div style={secHead}><span style={secTitle}>Members</span><Link href="/dashboard/members" style={secLink}>Manage members →</Link></div>
            <div style={{ display: 'flex', gap: 28, marginBottom: 16 }}>
              <Stat label="Total" value={String(memberCount)} />
              <Stat label="Active" value={String(activeMemberCount)} color="#059669" />
              <Stat label="Pending" value={String(pendingCount)} color="#B45309" />
            </div>
            {recentMembers.length > 0 && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 8 }}>
                {recentMembers.map((m, i) => (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', background: '#FAFBFF', border: '1px solid #E8ECF4', borderRadius: 8 }}>
                    <div style={{ width: 28, height: 28, borderRadius: '50%', background: '#EEF1FC', color: '#2B5CE6', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 12, flexShrink: 0 }}>{(m.name || 'M').charAt(0).toUpperCase()}</div>
                    <div style={{ minWidth: 0 }}><div style={{ fontSize: 12.5, fontWeight: 600, color: '#0D1F6E', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.name}</div><div style={{ fontSize: 10.5, color: '#94A3B8', textTransform: 'capitalize' }}>{m.status}</div></div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Quick actions + public pages */}
          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1.2fr 1fr', gap: 16, marginBottom: 16 }}>
            <div style={secCard}>
              <div style={secTitle}>Quick actions</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 12 }}>
                {[
                  { label: 'New Payment', href: '/dashboard/pools/new', blank: false },
                  { label: 'Invite Member', href: '/dashboard/members', blank: false },
                  { label: 'Fundraising', href: '/dashboard/fundraising', blank: false },
                  { label: 'View Public Page', href: `/${org.slug}/pay`, blank: true },
                ].map(a => (
                  <Link key={a.label} href={a.href} target={a.blank ? '_blank' : undefined} style={{ padding: '11px 12px', borderRadius: 9, border: '1px solid #E8ECF4', background: '#FAFBFF', fontSize: 12.5, fontWeight: 700, color: '#0D1F6E', textDecoration: 'none' }}>{a.label}</Link>
                ))}
              </div>
            </div>
            <div style={secCard}>
              <div style={secTitle}>Grow your fundraising</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12 }}>
                {[
                  { label: 'Discount Cards', sub: 'Earn $12.50 per card sold', state: ((org as any).card_status === 'active' ? 'active' : (org as any).card_status === 'requested' ? 'requested' : 'none'), onClick: startCardsOptIn },
                  { label: 'Spirit Shop', sub: 'Branded merch, zero inventory', state: ((org as any).shop_enabled ? 'active' : 'none'), onClick: () => optIn('shop_enabled') },
                  { label: 'Local Sponsors', sub: 'Let businesses sponsor your org', state: ((org as any).sponsors_enabled ? 'active' : 'none'), onClick: () => optIn('sponsors_enabled') },
                ].map(t => (
                  <div key={t.label} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 10, border: '1px solid #E8ECF4', background: '#FAFBFF' }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 700, color: '#0D1F6E' }}>{t.label}</div>
                      <div style={{ fontSize: 11.5, color: '#94A3B8' }}>{t.sub}</div>
                    </div>
                    {t.state === 'active' ? (
                      <span style={{ fontSize: 11, fontWeight: 700, color: '#059669', background: '#ECFDF5', padding: '4px 10px', borderRadius: 6 }}>Active</span>
                    ) : t.state === 'requested' ? (
                      <span style={{ fontSize: 11, fontWeight: 700, color: '#B45309', background: '#FFFBEB', padding: '4px 10px', borderRadius: 6 }}>Pending</span>
                    ) : (
                      <button onClick={t.onClick} style={{ fontSize: 12, fontWeight: 700, color: '#fff', background: '#0D1F6E', border: 'none', borderRadius: 7, padding: '6px 14px', cursor: 'pointer', fontFamily: 'inherit' }}>Activate</button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}

      {/* Adjust goal modal */}
      {showGoal && (
        <div onClick={() => setShowGoal(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.5)', zIndex: 1100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div onClick={e => e.stopPropagation()} style={{ background: '#fff', borderRadius: 16, padding: 22, width: '100%', maxWidth: 360, fontFamily: "'DM Sans', system-ui, sans-serif" }}>
            <div style={{ fontSize: 16, fontWeight: 800, color: '#0D1F6E', marginBottom: 12 }}>Adjust fundraising goal</div>
            <div style={{ position: 'relative', marginBottom: 14 }}>
              <span style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#64748B' }}>$</span>
              <input value={goalInput} inputMode="numeric" onChange={e => setGoalInput(e.target.value.replace(/[^0-9]/g, ''))} style={{ width: '100%', padding: '12px 14px 12px 26px', border: '1.5px solid #E2E8F0', borderRadius: 10, fontSize: 16, fontFamily: 'inherit', color: '#0F172A', outline: 'none', boxSizing: 'border-box' }} />
            </div>
            <button onClick={saveGoal} style={{ width: '100%', padding: '12px', borderRadius: 10, border: 'none', background: '#0D1F6E', color: '#fff', fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>Save goal</button>
          </div>
        </div>
      )}

      {/* Referral program — bottom of the dashboard */}
      {org && (
        <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 16, padding: 20, marginTop: 22, display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ flex: '1 1 300px', minWidth: 0 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 4 }}>Referral Program</div>
            <div style={{ fontSize: 18, fontWeight: 800, color: '#0D1F6E', marginBottom: 6 }}>Know any other organizations?</div>
            <div style={{ fontSize: 13, color: '#64748B', lineHeight: 1.5 }}>Earn <strong style={{ color: '#0D1F6E' }}>20%</strong> of everything they sell — t-shirts, discount cards, and more. You keep 20% of what they sell in their first 60 days, up to $5,000.</div>
            <div style={{ fontSize: 12, color: '#94A3B8', marginTop: 10 }}>
              {(refStats?.orgs_referred ?? 0)} referred · ${(refStats?.total_earned ?? 0).toLocaleString()} earned{'  '}
              <Link href="/dashboard/referrals" style={{ color: '#2B5CE6', fontWeight: 700, textDecoration: 'none' }}>View details →</Link>
            </div>
          </div>
          <div style={{ flex: '1 1 280px', minWidth: 0 }}>
            {refStats?.referral_token ? (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#F0F4FF', border: '1px solid rgba(43,92,230,0.2)', borderRadius: 10, padding: '8px 8px 8px 12px', marginBottom: 10 }}>
                  <span style={{ flex: 1, fontSize: 12.5, fontWeight: 600, color: '#0D1F6E', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>tailgatepay.com/ref/{refStats.referral_token}</span>
                  <button onClick={() => { navigator.clipboard.writeText(`https://tailgatepay.com/ref/${refStats.referral_token}`); setRefCopied(true); setTimeout(() => setRefCopied(false), 2000) }} style={{ flexShrink: 0, background: '#0D1F6E', color: '#fff', border: 'none', borderRadius: 8, padding: '7px 14px', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>{refCopied ? 'Copied!' : 'Copy link'}</button>
                </div>
                <div style={{ display: 'flex', gap: 9 }}>
                  <a title="Share on Facebook" href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(`https://tailgatepay.com/ref/${refStats.referral_token}`)}`} target="_blank" style={iconBtn('#1877F2')}>
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor"><path d="M22 12a10 10 0 10-11.6 9.9v-7H7.9V12h2.5V9.8c0-2.5 1.5-3.8 3.7-3.8 1.1 0 2.2.2 2.2.2v2.4h-1.2c-1.2 0-1.6.8-1.6 1.5V12h2.7l-.4 2.9h-2.3v7A10 10 0 0022 12z" /></svg>
                  </a>
                  <a title="Share on WhatsApp" href={`https://wa.me/?text=${encodeURIComponent('Join me on Tailgate — https://tailgatepay.com/ref/' + refStats.referral_token)}`} target="_blank" style={iconBtn('#25D366')}>
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 00-8.6 15L2 22l5.2-1.4A10 10 0 1012 2zm0 18a8 8 0 01-4.1-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8 8 0 1112 20zm4.4-5.6c-.2-.1-1.4-.7-1.6-.8-.2-.1-.4-.1-.5.1l-.7.9c-.1.1-.3.2-.5 0a6.6 6.6 0 01-3.2-2.8c-.1-.2 0-.4.1-.5l.4-.5.1-.4v-.4l-.8-1.9c-.2-.4-.4-.4-.6-.4h-.4a1 1 0 00-.7.3 2.8 2.8 0 00-.9 2.1c0 1.3.9 2.5 1.1 2.6.1.2 1.8 2.7 4.3 3.8 2.5 1.1 2.5.7 3 .7.4 0 1.5-.6 1.7-1.2.2-.6.2-1.1.1-1.2 0-.1-.2-.2-.4-.3z" /></svg>
                  </a>
                  <a title="Share on X" href={`https://twitter.com/intent/tweet?text=${encodeURIComponent('Know an org that fundraises? Join me on Tailgate — https://tailgatepay.com/ref/' + refStats.referral_token)}`} target="_blank" style={iconBtn('#0F1419')}>
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M18.9 2H22l-7.6 8.7L23 22h-6.8l-5.3-7-6.1 7H1.6l8.2-9.4L1 2h7l4.8 6.4L18.9 2z" /></svg>
                  </a>
                  <button title="Copy for Instagram" onClick={() => { navigator.clipboard.writeText(`https://tailgatepay.com/ref/${refStats.referral_token}`); setRefCopied(true); setTimeout(() => setRefCopied(false), 2000) }} style={iconBtn('#E1306C')}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" /></svg>
                  </button>
                  <button title={refCopied ? 'Copied!' : 'Copy link'} onClick={() => { navigator.clipboard.writeText(`https://tailgatepay.com/ref/${refStats.referral_token}`); setRefCopied(true); setTimeout(() => setRefCopied(false), 2000) }} style={iconBtn(refCopied ? '#059669' : '#64748B')}>
                    {refCopied
                      ? <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
                      : <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10 13a5 5 0 007 0l3-3a5 5 0 00-7-7l-1 1" /><path d="M14 11a5 5 0 00-7 0l-3 3a5 5 0 007 7l1-1" /></svg>}
                  </button>
                </div>
              </>
            ) : (
              <div style={{ fontSize: 12.5, color: '#94A3B8' }}>Your referral link will appear here once available.</div>
            )}
          </div>
        </div>
      )}

      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
        @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.45; } }
      `}</style>
    </div>
  )
}

// ── Metric card styles ─────────────────────────────────────────────
const secCard: React.CSSProperties = { background: '#fff', border: '1px solid #E8ECF4', borderRadius: 14, padding: 20 }
const secHead: React.CSSProperties = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }
const secTitle: React.CSSProperties = { fontSize: 16, fontWeight: 800, color: '#0D1F6E' }
const secLink: React.CSSProperties = { fontSize: 12, fontWeight: 700, color: '#2B5CE6', textDecoration: 'none' }
const secSub: React.CSSProperties = { fontSize: 11, fontWeight: 700, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.4px', marginBottom: 8 }
const feedRow: React.CSSProperties = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '7px 0', borderBottom: '1px solid #F8FAFF' }
const emptyTxt: React.CSSProperties = { fontSize: 12.5, color: '#94A3B8' }
function Stat({ label, value, color = '#0D1F6E', sub }: { label: string; value: string; color?: string; sub?: string }) {
  return (
    <div>
      <div style={{ fontSize: 11, color: '#94A3B8', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.3px' }}>{label}</div>
      <div style={{ fontSize: 20, fontWeight: 800, color }}>{value}</div>
      {sub && <div style={{ fontSize: 11, color: '#94A3B8' }}>{sub}</div>}
    </div>
  )
}

const metricCard: React.CSSProperties = {
  background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, padding: '16px',
}

// Small circular share icon button (referral section)
const iconBtn = (bg: string): React.CSSProperties => ({
  width: 38, height: 38, borderRadius: '50%', background: bg, color: '#fff',
  display: 'flex', alignItems: 'center', justifyContent: 'center',
  textDecoration: 'none', flexShrink: 0, border: 'none', cursor: 'pointer',
})
const acctCard: React.CSSProperties = {
  flexShrink: 0, minWidth: 164, padding: '16px 18px', borderRadius: 14,
  boxShadow: '0 1px 3px rgba(13,31,110,0.05)',
}
const metricLabel: React.CSSProperties = {
  fontSize: 11, color: '#94A3B8', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.4px', marginBottom: 8,
}
const metricAction: React.CSSProperties = {
  display: 'block', marginTop: 8, fontSize: 12, fontWeight: 700, color: '#2B5CE6', textDecoration: 'none',
}
const skelBar: React.CSSProperties = {
  background: '#E8ECF4', borderRadius: 6, animation: 'pulse 1.4s ease-in-out infinite',
}