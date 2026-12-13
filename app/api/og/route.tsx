// app/api/og/route.tsx
// Dynamic Open Graph images (1200x630) for org public pages.
// Uses Next's built-in next/og (Satori) — no extra dependency.

import { ImageResponse } from 'next/og'
import { createClient } from '@supabase/supabase-js'
import { rollingGoal } from '@/lib/goals'

const TYPE_LABEL: Record<string, string> = {
  sports: 'Sports', school_booster: 'School Booster', greek: 'Greek Life',
  community: 'Community', nonprofit: 'Nonprofit', other: 'Organization',
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url)
  const slug = searchParams.get('slug') || ''
  const type = searchParams.get('type') || 'manage'
  const d = searchParams.get('d') || ''
  const poolId = searchParams.get('pool') || ''

  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)

  // ── Pool-specific card (shared via /go/[id]) — shows the pool's own name + cover ──
  if (poolId) {
    const { data: pool } = await supabase
      .from('tailgate_pools')
      .select('name, cover_image_url, org_id, collected_amount, target_amount, type')
      .eq('id', poolId).maybeSingle()
    if (pool) {
      const { data: o } = await supabase.from('orgs').select('name').eq('id', pool.org_id).maybeSingle()
      const orgName = o?.name || 'Tailgate'
      // Only embed a cover that Satori can render reliably (PNG/JPEG) — GIFs/others fall back to gradient.
      let cover = pool.cover_image_url || ''
      if (cover) {
        try {
          const r = await fetch(cover)
          const ct = (r.headers.get('content-type') || '').toLowerCase()
          if (!r.ok || !(ct.includes('png') || ct.includes('jpeg') || ct.includes('jpg'))) cover = ''
        } catch { cover = '' }
      }
      const collected = Number(pool.collected_amount || 0)
      const goal = Number(pool.target_amount || 0)
      const pct = goal > 0 ? Math.min(100, Math.round((collected / goal) * 100)) : 0
      return new ImageResponse(
        (
          <div style={{ width: '100%', height: '100%', display: 'flex', position: 'relative', fontFamily: 'sans-serif' }}>
            {/* Full-bleed cover behind a navy gradient — cohesive, not overpowering */}
            {cover && <img src={cover} width={1200} height={630} style={{ position: 'absolute', top: 0, left: 0, width: 1200, height: 630, objectFit: 'cover' }} />}
            <div style={{ position: 'absolute', top: 0, left: 0, width: 1200, height: 630, display: 'flex', background: cover ? 'linear-gradient(135deg, rgba(13,31,110,0.93) 0%, rgba(13,31,110,0.66) 52%, rgba(43,92,230,0.5) 100%)' : '#0D1F6E' }} />
            <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', width: '100%', height: '100%', padding: 64 }}>
              <div style={{ display: 'flex', fontSize: 30, fontWeight: 700, color: '#ffffff' }}>Tailgate</div>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <div style={{ display: 'flex', fontSize: 28, color: 'rgba(255,255,255,0.82)' }}>{orgName}</div>
                <div style={{ display: 'flex', fontSize: 64, fontWeight: 800, color: '#ffffff', lineHeight: 1.05, marginTop: 8 }}>{pool.name}</div>
                {goal > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', marginTop: 24, width: 560 }}>
                    <div style={{ display: 'flex', width: '100%', height: 18, background: 'rgba(255,255,255,0.28)', borderRadius: 999 }}>
                      <div style={{ display: 'flex', width: `${pct}%`, height: '100%', background: '#ffffff', borderRadius: 999 }} />
                    </div>
                    <div style={{ display: 'flex', marginTop: 10, fontSize: 24, color: 'rgba(255,255,255,0.85)' }}>${collected.toLocaleString()} raised of ${goal.toLocaleString()}</div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', marginTop: 18, fontSize: 28, color: 'rgba(255,255,255,0.85)' }}>Tap to pay · Support {orgName}</div>
                )}
              </div>
              <div style={{ display: 'flex', fontSize: 26, color: 'rgba(255,255,255,0.9)' }}>Pay securely on Tailgate</div>
            </div>
          </div>
        ),
        { width: 1200, height: 630 }
      )
    }
  }

  const { data: org } = await supabase
    .from('orgs')
    .select('name, org_type, fundraising_goal_amount, fundraising_raised')
    .eq('slug', slug).maybeSingle()

  let distFirst = ''
  if (d) {
    const { data: m } = await supabase.from('org_members').select('name').eq('distributor_link_token', d).maybeSingle()
    distFirst = (m?.name || '').split(' ')[0] || ''
  }

  const name = org?.name || 'Tailgate'
  const raised = Number(org?.fundraising_raised || 0)
  // Default to the rolling ladder when no manual goal is set (matches the live pages).
  const goal = Number(org?.fundraising_goal_amount) || rollingGoal(raised)
  const pct = goal > 0 ? Math.min(100, Math.round((raised / goal) * 100)) : 0
  const typeLabel = TYPE_LABEL[org?.org_type || 'other'] || 'Organization'

  let subtitle: string
  if (distFirst) subtitle = `Help ${distFirst} raise money for ${name}`
  else if (type === 'support') subtitle = goal > 0 ? `Support ${name} · $${raised.toLocaleString()} raised of $${goal.toLocaleString()} goal` : `Support ${name}`
  else if (type === 'card') subtitle = `Get local discounts · Support ${name}`
  else if (type === 'shop') subtitle = `Shop ${name} gear · Support the cause`
  else subtitle = `Make a payment · Support ${name}`

  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', background: '#0D1F6E', padding: 64, fontFamily: 'sans-serif' }}>
        <div style={{ display: 'flex', fontSize: 30, fontWeight: 700, color: '#ffffff' }}>Tailgate</div>

        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', fontSize: 66, fontWeight: 800, color: '#ffffff', lineHeight: 1.05 }}>{name}</div>
          <div style={{ display: 'flex', marginTop: 18 }}>
            <div style={{ display: 'flex', background: '#2B5CE6', color: '#ffffff', fontSize: 22, fontWeight: 700, padding: '6px 20px', borderRadius: 999 }}>{typeLabel}</div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', fontSize: 30, color: 'rgba(255,255,255,0.85)' }}>{subtitle}</div>
          {goal > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', marginTop: 20, width: 560 }}>
              <div style={{ display: 'flex', width: '100%', height: 18, background: 'rgba(255,255,255,0.2)', borderRadius: 999 }}>
                <div style={{ display: 'flex', width: `${pct}%`, height: '100%', background: '#ffffff', borderRadius: 999 }} />
              </div>
              <div style={{ display: 'flex', marginTop: 10, fontSize: 22, color: 'rgba(255,255,255,0.7)' }}>{pct}% of goal reached</div>
            </div>
          )}
        </div>
      </div>
    ),
    { width: 1200, height: 630 }
  )
}
