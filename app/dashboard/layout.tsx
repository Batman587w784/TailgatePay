'use client'
// app/dashboard/layout.tsx

import { useState, useEffect } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { DashboardContext } from '@/lib/dashboard-context'
import { rollingGoal } from '@/lib/goals'
import { useIsMobile } from '@/lib/useIsMobile'
import { ShareModal } from '@/components/ShareModal'
import Link from 'next/link'

// ── SVG Icons ──────────────────────────────────────────────────────
const Icons = {
  home: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>,
  pools: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 8v8M8 12h8"/></svg>,
  members: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75"/></svg>,
  fundraising: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg>,
  shop: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 01-8 0"/></svg>,
  sponsors: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75"/></svg>,
  cards: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="1" y="4" width="22" height="16" rx="2" ry="2"/><line x1="1" y1="10" x2="23" y2="10"/></svg>,
  settings: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-2 2 2 2 0 01-2-2v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83 0 2 2 0 010-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 01-2-2 2 2 0 012-2h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 010-2.83 2 2 0 012.83 0l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 012-2 2 2 0 012 2v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 0 2 2 0 010 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 012 2 2 2 0 01-2 2h-.09a1.65 1.65 0 00-1.51 1z"/></svg>,
  signout: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>,
  plus: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>,
  invite: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" y1="8" x2="19" y2="14"/><line x1="16" y1="11" x2="22" y2="11"/></svg>,
  close: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>,
  menu: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>,
  share: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12v8a2 2 0 002 2h12a2 2 0 002-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg>,
  more: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>,
  chevron: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"/></svg>,
  copy: <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>,
  target: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>,
  heart: <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="0"><path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z"/></svg>,
  sun: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="5"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/></svg>,
  moon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z"/></svg>,
  budget: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 7h18v12a1 1 0 01-1 1H4a1 1 0 01-1-1V7z"/><path d="M3 7l2-3h12l2 3"/><circle cx="16" cy="13" r="1.5"/></svg>,
  gift: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 12 20 22 4 22 4 12"/><rect x="2" y="7" width="20" height="5"/><line x1="12" y1="22" x2="12" y2="7"/><path d="M12 7H7.5a2.5 2.5 0 010-5C11 2 12 7 12 7z"/><path d="M12 7h4.5a2.5 2.5 0 000-5C13 2 12 7 12 7z"/></svg>,
}

// ── Core nav items (always visible) ───────────────────────────────
const CORE_NAV = [
  { href: '/dashboard',             label: 'Home',        icon: 'home' },
  { href: '/dashboard/budget',      label: 'Budget',      icon: 'budget' },
  { href: '/dashboard/pools',       label: 'Payments',    icon: 'pools' },
  { href: '/dashboard/members',     label: 'Members',     icon: 'members' },
  { href: '/dashboard/fundraising', label: 'Fundraising', icon: 'fundraising' },
]

// Spirit Shop + Discount Cards now live INSIDE the Fundraising page (one hub).
// Sponsors removed. So there are no separate sidebar add-on tools anymore.

// Mobile bottom tab bar (4 tabs; "More" opens a sheet). Budget summary lives on
// Home, so full budget management is reached via More → Budget.
const BOTTOM_TABS = [
  { href: '/dashboard',             label: 'Home',      icon: 'home' },
  { href: '/dashboard/pools',       label: 'Pay',       icon: 'pools' },
  { href: '/dashboard/fundraising', label: 'Fundraise', icon: 'heart' },
]
const MORE_ITEMS = [
  { href: '/dashboard/members',  label: 'Members',     icon: 'members' },
  { href: '/dashboard/shop',     label: 'Spirit Shop', icon: 'shop' },
  { href: '/dashboard/budget',   label: 'Budget',      icon: 'budget' },
  { href: '/dashboard/settings', label: 'Settings',    icon: 'settings' },
]

interface OrgData {
  id: string
  name: string
  slug: string
  logo_url: string | null
  fundraising_enabled: boolean
  fundraising_goal_amount: number | null
  fundraising_raised: number
  org_type?: string
  shop_enabled: boolean
  cards_enabled: boolean
  sponsors_enabled: boolean
}

function generateToken() {
  return Math.random().toString(36).substring(2, 10) + Math.random().toString(36).substring(2, 10)
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const supabase = createClient()

  const isMobile = useIsMobile()
  const [moreOpen, setMoreOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const [org, setOrg] = useState<OrgData | null>(null)
  const [showInviteModal, setShowInviteModal] = useState(false)
  const [inviteRole, setInviteRole] = useState<'member' | 'admin' | 'distributor'>('member')
  const [inviteLink, setInviteLink] = useState('')
  const [copied, setCopied] = useState(false)
  const [weekRaised, setWeekRaised] = useState(0)
  const [weekCount, setWeekCount] = useState(0)
  const [role, setRole] = useState<'owner' | 'org_admin' | 'member' | 'pending' | null>(null)
  const [pending, setPending] = useState(false)
  const [isOwner, setIsOwner] = useState(false)
  const [budgetIds, setBudgetIds] = useState<string[] | 'all'>('all')
  const [member, setMember] = useState<any>(null)
  const [userId, setUserId] = useState<string | null>(null)
  const [userEmail, setUserEmail] = useState<string | null>(null)
  const [isSuperadmin, setIsSuperadmin] = useState(false)

  useEffect(() => {
    async function load() {
      // Server-resolved org + role (owner → org_members → null). See lib/auth/session.ts.
      const res = await fetch('/api/session')
      const { session, user, isSuperadmin: su } = await res.json().catch(() => ({ session: null, user: null }))
      if (!session) { router.push('/start'); return }
      setIsSuperadmin(!!su)
      setOrg(session.org)
      setRole(session.role)
      setIsOwner(!!session.isOwner)
      setBudgetIds(session.budgetIds ?? 'all')
      setMember(session.member ?? null)
      setUserId(user?.id ?? null)
      setUserEmail(user?.email ?? null)
      if (session.role === 'pending') { setPending(true); return }
      // Members get a minimal member dashboard, not the admin one.
      if (session.role === 'member' && !pathname.startsWith('/dashboard/member')) { router.replace('/dashboard/member') }
    }
    load()
  }, [pathname])

  // Money in this week (donations + paid pool contributions, last 7 days) — fetched once per org
  useEffect(() => {
    if (!org) return
    let cancelled = false
    ;(async () => {
      const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
      const [{ data: donos }, { data: poolRows }] = await Promise.all([
        supabase.from('donations').select('amount').eq('org_id', org.id).gte('created_at', since),
        supabase.from('tailgate_pools').select('id').eq('org_id', org.id),
      ])
      let total = (donos ?? []).reduce((s, d) => s + (Number(d.amount) || 0), 0)
      let count = (donos ?? []).length
      const poolIds = (poolRows ?? []).map(p => p.id)
      if (poolIds.length) {
        const { data: contribs } = await supabase
          .from('pool_contributors').select('amount_paid')
          .in('pool_id', poolIds).eq('status', 'paid').gte('paid_at', since)
        total += (contribs ?? []).reduce((s, c) => s + (Number(c.amount_paid) || 0), 0)
        count += (contribs ?? []).length
      }
      if (!cancelled) { setWeekRaised(total); setWeekCount(count) }
    })()
    return () => { cancelled = true }
  }, [org?.id])

  useEffect(() => { if (org?.name) document.title = `${org.name} Dashboard | Tailgate` }, [org?.name])

  // Close the mobile "More" sheet whenever the route changes.
  useEffect(() => { setMoreOpen(false) }, [pathname])

  async function genInviteLink() {
    if (!org) return
    const token = generateToken()
    await supabase.from('invite_links').insert({ org_id: org.id, token, role: 'member' })
    setInviteLink(`${window.location.origin}/join/${org.slug}/${token}`)
  }

  function copyLink() {
    navigator.clipboard.writeText(inviteLink)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  // Goals are automatic — default to a rolling $500 ladder that grows as money comes in
  // (a manually set goal overrides it).
  const effectiveGoal = org ? (org.fundraising_goal_amount || rollingGoal(org.fundraising_raised)) : 0
  const goalPct = effectiveGoal ? Math.min(100, Math.round(((org?.fundraising_raised ?? 0) / effectiveGoal) * 100)) : 0

  // Pending members can't enter the dashboard yet — show an approval-waiting screen.
  if (pending) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, fontFamily: "'DM Sans', system-ui, sans-serif", background: '#F0F2F7' }}>
        <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 16, padding: '32px 28px', maxWidth: 400, width: '100%', textAlign: 'center', boxShadow: '0 10px 40px rgba(13,31,110,0.06)' }}>
          <div style={{ width: 56, height: 56, borderRadius: '50%', background: '#FFFBEB', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#B45309" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" /></svg>
          </div>
          <h1 style={{ fontSize: 20, fontWeight: 800, color: '#0D1F6E', marginBottom: 8 }}>Your membership is pending approval</h1>
          <p style={{ fontSize: 14, color: '#64748B', lineHeight: 1.6, marginBottom: 20 }}>
            {org?.name ? <>An admin at <strong style={{ color: '#0D1F6E' }}>{org.name}</strong> needs to approve your request.</> : 'An admin needs to approve your request.'} You&apos;ll get a text when you&apos;re in.
          </p>
          {org?.slug && (
            <Link href={`/${org.slug}`} style={{ fontSize: 13.5, fontWeight: 700, color: '#2B5CE6', textDecoration: 'none' }}>
              Visit {org?.name || 'the org'} page →
            </Link>
          )}
          <div style={{ marginTop: 18 }}>
            <button onClick={async () => { await supabase.auth.signOut(); router.push('/start') }}
              style={{ background: 'none', border: 'none', color: '#94A3B8', fontSize: 12.5, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>
              Sign out
            </button>
          </div>
        </div>
      </div>
    )
  }

  // Members get a slim shell (no budget/pools/members/settings).
  if (role === 'member') {
    return (
      <MemberShell org={org} pathname={pathname} onSignOut={async () => { await supabase.auth.signOut(); router.push('/start') }}>
        <DashboardContext.Provider value={{ org, role, isOwner, budgetIds, member, userId, userEmail }}>
          {children}
        </DashboardContext.Provider>
      </MemberShell>
    )
  }

  return (
    <div className="tg-shell" style={{ display: 'flex', minHeight: '100vh', fontFamily: "'DM Sans', system-ui, sans-serif", background: '#F0F2F7' }}>

      {/* ════════════════════════════════════
          SIDEBAR (desktop only — mobile uses the bottom tab bar)
      ════════════════════════════════════ */}
      <div className="tg-sidebar" style={{
        width: 220, flexShrink: 0, background: '#fff',
        borderRight: '1px solid #E8ECF4',
        display: isMobile ? 'none' : 'flex', flexDirection: 'column',
        position: 'sticky', top: 0, height: '100vh', overflowY: 'auto',
      }}>
        {/* Logo */}
        <div style={{ padding: '18px 16px 14px', borderBottom: '1px solid #E8ECF4', display: 'flex', alignItems: 'center', gap: 10 }}>
          {org?.logo_url
            ? <img src={org.logo_url} style={{ width: 34, height: 34, borderRadius: '50%', objectFit: 'cover' }} />
            : org?.name
              ? <div style={{ width: 34, height: 34, borderRadius: '50%', background: '#0D1F6E', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, fontWeight: 800, flexShrink: 0 }}>{org.name.charAt(0).toUpperCase()}</div>
              : <img src="/3.svg" style={{ width: 34, height: 34 }} alt="Tailgate" />
          }
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontSize: 12.5, fontWeight: 800, color: '#0D1F6E', lineHeight: 1.1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {org?.name || 'Tailgate'}
            </div>
            <div style={{ fontSize: 10.5, color: '#94A3B8', fontWeight: 500, marginTop: 1 }}>Dashboard</div>
          </div>
        </div>

        {/* Core nav */}
        <nav style={{ padding: '10px 8px', flex: 1 }}>
          <div style={{ fontSize: 10, fontWeight: 700, color: '#CBD5E1', textTransform: 'uppercase', letterSpacing: '0.6px', padding: '2px 8px 6px' }}>Main</div>
          {CORE_NAV.map(item => {
            const active = pathname === item.href || (item.href !== '/dashboard' && pathname.startsWith(item.href))
            return (
              <Link key={item.href} href={item.href} style={{
                display: 'flex', alignItems: 'center', gap: 9,
                padding: '8px 10px', borderRadius: 7, marginBottom: 2,
                background: active ? '#EEF1FC' : 'transparent',
                color: active ? '#0D1F6E' : '#64748B',
                fontWeight: active ? 700 : 500,
                fontSize: 13.5, textDecoration: 'none', transition: 'all 0.1s',
              }}>
                <span style={{ color: active ? '#2B5CE6' : '#94A3B8', display: 'flex' }}>{Icons[item.icon as keyof typeof Icons]}</span>
                {item.label}
              </Link>
            )
          })}

        </nav>

        {/* Bottom */}
        <div style={{ padding: '8px 8px 12px', borderTop: '1px solid #E8ECF4' }}>
          <Link href="/dashboard/settings" style={{
            display: 'flex', alignItems: 'center', gap: 9,
            padding: '8px 10px', borderRadius: 7,
            color: '#64748B', fontWeight: 500, fontSize: 13.5, textDecoration: 'none',
          }}>
            <span style={{ display: 'flex', color: '#94A3B8' }}>{Icons.settings}</span>
            Settings
          </Link>
          {isSuperadmin && (
            <Link href="/admin" style={{ display: 'flex', alignItems: 'center', gap: 9, padding: '8px 10px', borderRadius: 7, color: '#7C3AED', fontWeight: 600, fontSize: 13.5, textDecoration: 'none' }}>
              <span style={{ display: 'flex', color: '#7C3AED' }}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg></span>
              Platform Admin
            </Link>
          )}
          <button onClick={async () => { await supabase.auth.signOut(); router.push('/start') }}
            style={{
              display: 'flex', alignItems: 'center', gap: 9,
              width: '100%', padding: '8px 10px', borderRadius: 7,
              color: '#94A3B8', fontWeight: 500, fontSize: 13.5,
              background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left',
            }}>
            <span style={{ display: 'flex' }}>{Icons.signout}</span>
            Sign out
          </button>
        </div>
      </div>

      {/* ════════════════════════════════════
          MAIN AREA
      ════════════════════════════════════ */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>

        {/* ── Single org header: identity + weekly stats + actions (sticky) ── */}
        {org && (
          <div style={{ background: '#fff', borderBottom: '1px solid #E8ECF4', padding: isMobile ? '10px 14px' : '12px 24px', position: 'sticky', top: 0, zIndex: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: isMobile ? 10 : 18, flexWrap: isMobile ? 'nowrap' : 'wrap' }}>
              {/* Org avatar + name */}
              {org.logo_url
                ? <img src={org.logo_url} style={{ width: 40, height: 40, borderRadius: '50%', objectFit: 'cover', flexShrink: 0, border: '2px solid #E8ECF4' }} />
                : <div style={{ width: 40, height: 40, borderRadius: '50%', background: '#EEF1FC', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, fontSize: 15, fontWeight: 800, color: '#0D1F6E' }}>{org.name?.charAt(0)}</div>}
              <div style={{ minWidth: 0, flex: isMobile ? 1 : undefined }}>
                <div style={{ fontSize: 14, fontWeight: 800, color: '#0D1F6E', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{org.name}</div>
                <div style={{ fontSize: 11.5, color: '#94A3B8' }}>Organization overview</div>
              </div>

              {!isMobile && <div style={{ flex: 1 }} />}

              {/* Weekly stats — desktop only (also shown on Home) */}
              {!isMobile && (
                <>
                  <div>
                    <div style={{ fontSize: 10.5, color: '#94A3B8', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.3px' }}>This week</div>
                    <div style={{ fontSize: 18, fontWeight: 800, color: '#059669', lineHeight: 1.1 }}>${weekRaised.toLocaleString()}</div>
                    <div style={{ fontSize: 11, color: '#94A3B8' }}>{weekCount} payment{weekCount === 1 ? '' : 's'}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: 10.5, color: '#94A3B8', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.3px' }}>Total raised</div>
                    <div style={{ fontSize: 18, fontWeight: 800, color: '#0D1F6E', lineHeight: 1.1 }}>${(org.fundraising_raised ?? 0).toLocaleString()}</div>
                    <div style={{ fontSize: 11, color: '#94A3B8' }}>{goalPct}% of ${effectiveGoal.toLocaleString()}</div>
                  </div>
                </>
              )}

              {/* Actions */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginLeft: isMobile ? 0 : 8, flexShrink: 0 }}>
                {isMobile ? (
                  // Mobile: Invite people to the platform (public-link access lives on Home)
                  <button onClick={() => { setShowInviteModal(true); setInviteLink('') }} aria-label="Invite people" style={{ WebkitAppearance: 'none', appearance: 'none', display: 'flex', alignItems: 'center', gap: 6, background: '#2B5CE6', color: '#fff', border: 'none', borderRadius: 9, padding: '0 14px', height: 40, justifyContent: 'center', fontSize: 13.5, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', flexShrink: 0 }}>
                    {Icons.invite} Invite
                  </button>
                ) : (
                  <>
                    {org.slug && (
                      <Link href={`/${org.slug}/pay`} target="_blank" style={{ fontSize: 12, fontWeight: 600, color: '#64748B', textDecoration: 'none', padding: '6px 12px', border: '1px solid #E2E8F0', borderRadius: 7 }}>
                        View public page →
                      </Link>
                    )}
                    <button onClick={() => { setShowInviteModal(true); setInviteLink('') }} aria-label="Invite people" style={{ display: 'flex', alignItems: 'center', gap: 7, background: '#2B5CE6', color: '#fff', border: 'none', borderRadius: 8, padding: '8px 16px', justifyContent: 'center', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', boxShadow: '0 2px 8px rgba(43,92,230,0.3)', flexShrink: 0 }}>
                      {Icons.invite}
                      Invite
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ── Page content (extra bottom padding on mobile so the fixed tab bar never hides content) ── */}
        <div className="tg-main" style={{ flex: 1, paddingBottom: isMobile ? 'calc(74px + env(safe-area-inset-bottom))' : 0 }}>
          <DashboardContext.Provider value={{ org, role, isOwner, budgetIds, member, userId, userEmail }}>
            {children}
          </DashboardContext.Provider>
        </div>
      </div>

      {/* ════════════════════════════════════
          MOBILE BOTTOM TAB BAR
      ════════════════════════════════════ */}
      {isMobile && (
        <nav style={{ position: 'fixed', bottom: 0, left: 0, right: 0, background: '#fff', borderTop: '1px solid #E8ECF4', display: 'flex', zIndex: 1100, paddingBottom: 'env(safe-area-inset-bottom)', boxShadow: '0 -2px 12px rgba(13,31,110,0.05)' }}>
          {BOTTOM_TABS.map(t => {
            const active = t.href === '/dashboard' ? pathname === '/dashboard' : pathname.startsWith(t.href)
            return (
              <Link key={t.href} href={t.href} style={{ flex: 1, minHeight: 56, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 3, textDecoration: 'none', color: active ? '#0D1F6E' : '#94A3B8', fontWeight: active ? 700 : 500 }}>
                <span style={{ display: 'flex' }}>{Icons[t.icon as keyof typeof Icons]}</span>
                <span style={{ fontSize: 10.5 }}>{t.label}</span>
              </Link>
            )
          })}
          {(() => {
            const onMore = !['/dashboard', '/dashboard/pools', '/dashboard/fundraising'].some(h => h === '/dashboard' ? pathname === h : pathname.startsWith(h))
            const active = moreOpen || onMore
            return (
              <button onClick={() => setMoreOpen(true)} aria-label="More" style={{ flex: 1, minHeight: 56, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 3, background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', color: active ? '#0D1F6E' : '#94A3B8', fontWeight: active ? 700 : 500 }}>
                <span style={{ display: 'flex' }}>{Icons.more}</span>
                <span style={{ fontSize: 10.5 }}>More</span>
              </button>
            )
          })()}
        </nav>
      )}

      {/* ── "More" sheet ── */}
      {isMobile && moreOpen && (
        <div onClick={() => setMoreOpen(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.45)', zIndex: 1200, display: 'flex', alignItems: 'flex-end' }}>
          <div onClick={e => e.stopPropagation()} style={{ background: '#fff', borderRadius: '18px 18px 0 0', width: '100%', maxHeight: '80vh', overflowY: 'auto', padding: '8px 14px calc(16px + env(safe-area-inset-bottom))', fontFamily: "'DM Sans', system-ui, sans-serif" }}>
            <div style={{ width: 40, height: 4, borderRadius: 2, background: '#E2E8F0', margin: '8px auto 10px' }} />
            {MORE_ITEMS.map(it => (
              <Link key={it.href} href={it.href} onClick={() => setMoreOpen(false)} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 8px', borderBottom: '1px solid #F1F5F9', textDecoration: 'none', minHeight: 52 }}>
                <span style={{ color: '#2B5CE6', display: 'flex' }}>{Icons[it.icon as keyof typeof Icons]}</span>
                <span style={{ flex: 1, fontSize: 15, fontWeight: 600, color: '#0D1F6E' }}>{it.label}</span>
                <span style={{ color: '#CBD5E1', display: 'flex' }}>{Icons.chevron}</span>
              </Link>
            ))}
            {isSuperadmin && (
              <Link href="/admin" onClick={() => setMoreOpen(false)} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 8px', borderBottom: '1px solid #F1F5F9', textDecoration: 'none', minHeight: 52 }}>
                <span style={{ color: '#7C3AED', display: 'flex' }}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg></span>
                <span style={{ flex: 1, fontSize: 15, fontWeight: 600, color: '#7C3AED' }}>Platform Admin</span>
                <span style={{ color: '#CBD5E1', display: 'flex' }}>{Icons.chevron}</span>
              </Link>
            )}
            <button onClick={async () => { await supabase.auth.signOut(); router.push('/start') }} style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '14px 8px', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left', minHeight: 52 }}>
              <span style={{ color: '#DC2626', display: 'flex' }}>{Icons.signout}</span>
              <span style={{ flex: 1, fontSize: 15, fontWeight: 600, color: '#DC2626' }}>Sign out</span>
            </button>
          </div>
        </div>
      )}

      {/* ── Share sheet — public page (persists on every dashboard page) ── */}
      {org && <ShareModal open={shareOpen} onClose={() => setShareOpen(false)} url={`https://tailgatepay.com/${org.slug}`} orgName={org.name} shareText={`Support ${org.name} on Tailgate`} title="Share your page" />}

      {/* ════════════════════════════════════
          INVITE MODAL
      ════════════════════════════════════ */}
      {showInviteModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16 }}>
          <div style={{ background: '#fff', borderRadius: 14, padding: '24px', width: '100%', maxWidth: 420, boxShadow: '0 20px 60px rgba(0,0,0,0.15)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
              <div style={{ fontSize: 16, fontWeight: 800, color: '#0D1F6E' }}>Invite people to {org?.name}</div>
              <button onClick={() => { setShowInviteModal(false); setInviteLink('') }}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#94A3B8', display: 'flex' }}>
                {Icons.close}
              </button>
            </div>

            {/* Role — Member or Admin only */}
            <div style={{ marginBottom: 14 }}>
              <label style={{ fontSize: 12, fontWeight: 600, color: '#0D1F6E', display: 'block', marginBottom: 8 }}>Invite as</label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                {[
                  { id: 'member', label: 'Member', sub: 'Pays into pools, gets a share link' },
                  { id: 'admin', label: 'Admin', sub: 'Full access to manage the org' },
                ].map(r => (
                  <div key={r.id}
                    onClick={() => { setInviteRole(r.id as 'member' | 'admin' | 'distributor'); setInviteLink('') }}
                    style={{
                      border: `1.5px solid ${inviteRole === r.id ? '#2B5CE6' : '#E2E8F0'}`,
                      background: inviteRole === r.id ? '#F0F4FF' : '#fff',
                      borderRadius: 9, padding: '12px', cursor: 'pointer',
                    }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: '#0D1F6E' }}>{r.label}</div>
                    <div style={{ fontSize: 11.5, color: '#94A3B8', marginTop: 3, lineHeight: 1.4 }}>{r.sub}</div>
                  </div>
                ))}
              </div>
            </div>

            {!inviteLink ? (
              <button onClick={genInviteLink} style={{
                width: '100%', padding: '12px', borderRadius: 9, border: 'none',
                background: '#2B5CE6', color: '#fff', fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit',
              }}>
                Generate invite link
              </button>
            ) : (
              <>
                <div style={{ background: '#F0F4FF', border: '1px solid rgba(43,92,230,0.2)', borderRadius: 9, padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                  <span style={{ fontSize: 11.5, color: '#0D1F6E', fontWeight: 600, flex: 1, wordBreak: 'break-all' as const }}>{inviteLink}</span>
                  <button onClick={copyLink} style={{
                    flexShrink: 0, background: copied ? '#059669' : '#0D1F6E', color: '#fff',
                    border: 'none', borderRadius: 6, padding: '5px 10px',
                    fontSize: 11.5, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5,
                  }}>
                    {copied ? '✓ Copied' : <>{Icons.copy} Copy</>}
                  </button>
                </div>
                <div style={{ display: 'flex', gap: 7 }}>
                  {[
                    { id: 'sms', label: 'SMS', bg: '#059669' },
                    { id: 'whatsapp', label: 'WhatsApp', bg: '#25D366' },
                    { id: 'facebook', label: 'Facebook', bg: '#1877F2' },
                    { id: 'messenger', label: 'Messenger', bg: '#0099FF' },
                  ].map(s => (
                    <button key={s.id}
                      onClick={() => {
                        const text = `Join ${org?.name} on Tailgate!`
                        const urls: Record<string, string> = {
                          sms: `sms:?body=${encodeURIComponent(text + ' ' + inviteLink)}`,
                          whatsapp: `https://wa.me/?text=${encodeURIComponent(text + ' ' + inviteLink)}`,
                          facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(inviteLink)}`,
                          messenger: `fb-messenger://share?link=${encodeURIComponent(inviteLink)}`,
                        }
                        window.open(urls[s.id], '_blank')
                      }}
                      style={{ flex: 1, padding: '8px 4px', borderRadius: 8, border: 'none', background: s.bg, color: '#fff', fontSize: 11, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
                      {s.label}
                    </button>
                  ))}
                </div>
                <button onClick={() => { setInviteLink(''); genInviteLink() }}
                  style={{ width: '100%', marginTop: 10, padding: '9px', borderRadius: 9, border: '1.5px solid #E2E8F0', background: '#fff', color: '#64748B', fontSize: 12.5, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>
                  Generate new link
                </button>
              </>
            )}
          </div>
        </div>
      )}

    </div>
  )
}

// ── Minimal member shell (no admin tools) ──
function MemberShell({ org, pathname, children, onSignOut }: { org: any; pathname: string; children: React.ReactNode; onSignOut: () => void }) {
  const nav = [
    { href: '/dashboard/member', label: 'Home' },
    { href: '/dashboard/member#payments', label: 'My Payments' },
    { href: '/dashboard/member#share', label: 'Share Link' },
  ]
  const homeActive = pathname === '/dashboard/member'
  return (
    <div style={{ display: 'flex', minHeight: '100vh', fontFamily: "'DM Sans', system-ui, sans-serif", background: '#F0F2F7' }}>
      <div style={{ width: 220, flexShrink: 0, background: '#fff', borderRight: '1px solid #E8ECF4', display: 'flex', flexDirection: 'column', position: 'sticky', top: 0, height: '100vh' }}>
        <div style={{ padding: '18px 16px 14px', borderBottom: '1px solid #E8ECF4', display: 'flex', alignItems: 'center', gap: 10 }}>
          {org?.logo_url
            ? <img src={org.logo_url} style={{ width: 34, height: 34, borderRadius: '50%', objectFit: 'cover' }} alt="" />
            : <div style={{ width: 34, height: 34, borderRadius: '50%', background: '#0D1F6E', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800 }}>{(org?.name || 'T').charAt(0).toUpperCase()}</div>}
          <div>
            <div style={{ fontSize: 12.5, fontWeight: 800, color: '#0D1F6E', maxWidth: 130, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{org?.name || 'Tailgate'}</div>
            <div style={{ fontSize: 10.5, color: '#94A3B8' }}>Member</div>
          </div>
        </div>
        <nav style={{ padding: '10px 8px', flex: 1 }}>
          {nav.map(n => (
            <Link key={n.label} href={n.href} style={{ display: 'block', padding: '8px 10px', borderRadius: 7, marginBottom: 2, color: homeActive && n.label === 'Home' ? '#0D1F6E' : '#64748B', background: homeActive && n.label === 'Home' ? '#EEF1FC' : 'transparent', fontSize: 13.5, fontWeight: 500, textDecoration: 'none' }}>{n.label}</Link>
          ))}
        </nav>
        <div style={{ padding: '8px 8px 12px', borderTop: '1px solid #E8ECF4' }}>
          <button onClick={onSignOut} style={{ display: 'block', width: '100%', padding: '8px 10px', borderRadius: 7, color: '#94A3B8', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13.5, textAlign: 'left' }}>Sign out</button>
        </div>
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>{children}</div>
    </div>
  )
}