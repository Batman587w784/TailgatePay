'use client'
// components/PublicHeader.tsx
// Combined public header for every org surface: logo + name + type + location,
// the fundraising goal ($X of $Y), a progress bar, a "Donate now" button, and
// "Still $X to go" — all in one card. Below it: the tabs (a top bar on desktop,
// the fixed bottom bar on mobile) and an optional "Share this page" button.

import Link from 'next/link'
import { PublicNav, PublicTab } from './PublicNav'
import { ShareButton } from './ShareModal'
import { effectiveGoal } from '@/lib/goals'

interface HeaderOrg {
  name: string
  slug: string
  logo_url: string | null
  org_type: string
  city: string
  state_abbr: string
  donations_enabled?: boolean
  shop_enabled?: boolean
  cards_enabled?: boolean
  fundraising_goal_amount?: number | null
  fundraising_raised?: number | null
}

const ORG_TYPE_LABEL: Record<string, string> = {
  sports: 'Sports', school_booster: 'School Booster', greek: 'Greek Life',
  community: 'Community', nonprofit: 'Nonprofit', other: 'Organization',
}

const usd0 = (n: number) => `$${(Number(n) || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}`

export function PublicHeader({ org, active, stickyNav = false, showDonate = true, shareUrl, shareText, shareAtGoal = false }: {
  org: HeaderOrg; active: PublicTab; stickyNav?: boolean; showDonate?: boolean; shareUrl?: string; shareText?: string; shareAtGoal?: boolean
}) {
  const initial = org.name.charAt(0).toUpperCase()
  const location = org.city ? `${org.city}, ${org.state_abbr}` : null
  const raised = org.fundraising_raised ?? 0
  const goal = effectiveGoal(org.fundraising_goal_amount, raised)
  const pct = goal ? Math.min(100, Math.round((raised / goal) * 100)) : 0
  const donateNow = showDonate && org.donations_enabled

  return (
    <>
      {/* ── Combined header card ── */}
      <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 14, padding: '9px 12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
          {org.logo_url
            ? <img src={org.logo_url} style={{ width: 44, height: 44, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} alt="" />
            : <div style={{ width: 44, height: 44, borderRadius: '50%', background: '#0D1F6E', color: '#fff', fontSize: 18, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{initial}</div>}
          <div style={{ flex: 1, minWidth: 0 }}>
            <h1 style={{ fontSize: 19, fontWeight: 800, color: '#0D1F6E', marginBottom: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{org.name}</h1>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: '#0D1F6E', background: '#EEF1FC', padding: '2px 9px', borderRadius: 6 }}>{ORG_TYPE_LABEL[org.org_type] || 'Organization'}</span>
              {location && <span style={{ fontSize: 12.5, color: '#64748B' }}>{location}</span>}
            </div>
          </div>
          {goal > 0 && <div style={{ fontSize: 13, fontWeight: 800, color: '#0D1F6E', flexShrink: 0, whiteSpace: 'nowrap', textAlign: 'right' }}>{usd0(raised)} <span style={{ color: '#94A3B8', fontWeight: 600 }}>of {usd0(goal)}</span></div>}
        </div>

        {goal > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 7 }}>
            <div style={{ flex: 1, height: 10, background: '#F0F2F7', borderRadius: 999, overflow: 'hidden' }}>
              <div style={{ height: '100%', width: `${pct}%`, background: 'linear-gradient(90deg,#0D1F6E,#2B5CE6)', borderRadius: 999, transition: 'width 0.6s ease' }} />
            </div>
            {shareAtGoal && shareUrl ? (
              <span style={{ display: 'flex', alignItems: 'center', gap: 7, flexShrink: 0 }}>
                <ShareButton url={shareUrl} orgName={org.name} shareText={shareText || `Support ${org.name} on Tailgate`} label="" />
                <button onClick={() => window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`, '_blank')} title="Share on Facebook" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#1877F2', color: '#fff', border: 'none', borderRadius: 999, padding: '7px 13px', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', WebkitAppearance: 'none', appearance: 'none' }}>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M22 12a10 10 0 10-11.56 9.88v-6.99H7.9V12h2.54V9.8c0-2.5 1.49-3.89 3.78-3.89 1.09 0 2.24.2 2.24.2v2.46h-1.26c-1.24 0-1.63.77-1.63 1.56V12h2.78l-.44 2.89h-2.34v6.99A10 10 0 0022 12z" /></svg>
                  Share
                </button>
              </span>
            ) : donateNow ? (
              <Link href={`/${org.slug}/support`} style={{ flexShrink: 0, background: '#2B5CE6', color: '#fff', borderRadius: 999, padding: '9px 16px', fontSize: 13, fontWeight: 800, textDecoration: 'none', whiteSpace: 'nowrap', boxShadow: '0 2px 10px rgba(43,92,230,0.3)' }}>Donate now →</Link>
            ) : null}
          </div>
        )}
      </div>

      {/* ── Tabs: a bar on desktop, the fixed bottom bar on mobile ── */}
      {stickyNav
        ? <div style={{ position: 'sticky', top: 0, zIndex: 30, background: '#F0F2F7' }}><PublicNav slug={org.slug} active={active} flags={org} /></div>
        : <PublicNav slug={org.slug} active={active} flags={org} />}

      {/* ── Share this page (only when not already shown at the goal row) ── */}
      {shareUrl && !shareAtGoal && (
        <div style={{ marginTop: 12 }}>
          <ShareButton url={shareUrl} orgName={org.name} shareText={shareText || `Support ${org.name} on Tailgate`} label="Share this page" fullWidth />
        </div>
      )}
    </>
  )
}
