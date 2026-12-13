'use client'
// components/PublicGoalBar.tsx
// Compact goal "reminder" strip on the public org surfaces (Manage / Shop / Cards):
// profile + name + progress + a Donate now button to /donate/[slug]. No description.
// (Hidden via showDonate on the donate page, which has its own full header.)

import Link from 'next/link'
import { effectiveGoal, isRollingGoal } from '@/lib/goals'

export interface GoalOrg {
  name: string
  slug: string
  org_type?: string | null
  logo_url?: string | null
  fundraising_enabled?: boolean
  donations_enabled?: boolean
  fundraising_goal_amount?: number | null
  fundraising_raised?: number | null
  fundraising_description?: string | null
  fundraising_profile_image?: string | null
}

const usd0 = (n: number) => `$${n.toLocaleString(undefined, { maximumFractionDigits: 0 })}`

export function PublicGoalBar({ org, showDonate = true }: { org: GoalOrg; showDonate?: boolean }) {
  // Goals are automatic — a rolling $500 ladder that grows as money comes in
  // (a manually set goal overrides it).
  const raised    = org.fundraising_raised ?? 0
  const goal      = effectiveGoal(org.fundraising_goal_amount, raised)
  const rolling   = isRollingGoal(org.fundraising_goal_amount)
  const pct       = goal ? Math.min(100, Math.round((raised / goal) * 100)) : 0
  const remaining = goal ? Math.max(0, goal - raised) : 0
  const profileImg = org.logo_url || org.fundraising_profile_image

  // Always render something — never completely invisible.
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 14, background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, padding: '12px 16px', marginTop: 16 }}>
      {profileImg
        ? <img src={profileImg} style={{ width: 42, height: 42, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
        : <div style={{ width: 42, height: 42, borderRadius: '50%', background: '#0D1F6E', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 17, fontWeight: 800, flexShrink: 0 }}>{org.name.charAt(0).toUpperCase()}</div>}

      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, marginBottom: goal ? 6 : 0 }}>
          <span style={{ fontSize: 14, fontWeight: 800, color: '#0D1F6E', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{org.name}</span>
          <span style={{ fontSize: 12, color: '#94A3B8', whiteSpace: 'nowrap', flexShrink: 0 }}>
            {goal ? <><strong style={{ color: '#0D1F6E' }}>{usd0(raised)}</strong> of {usd0(goal)}</> : `${usd0(raised)} raised`}
          </span>
        </div>
        {goal && (
          <>
            <div style={{ height: 16, background: '#F0F2F7', borderRadius: 8, overflow: 'hidden' }}>
              <div style={{ height: '100%', width: `${pct}%`, background: 'linear-gradient(90deg, #0D1F6E, #2B5CE6)', borderRadius: 8, transition: 'width 0.8s ease' }} />
            </div>
            <div style={{ fontSize: 12.5, fontWeight: 600, color: '#0D1F6E', marginTop: 8 }}>
              {rolling
                ? <><span style={{ color: '#475569' }}>{usd0(remaining)}</span> to the next milestone</>
                : <>Still <span style={{ color: '#475569' }}>{usd0(remaining)}</span> to go</>}
            </div>
          </>
        )}
      </div>

      {showDonate && (
        <Link href={`/${org.slug}/support`} style={{
          display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0,
          background: '#2B5CE6', color: '#fff', padding: '9px 16px', borderRadius: 999,
          fontSize: 13, fontWeight: 700, textDecoration: 'none',
        }}>
          Donate now →
        </Link>
      )}
    </div>
  )
}
