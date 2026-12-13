'use client'
// app/card/[slug]/page.tsx
// Public-facing DISCOUNT CARDS page — stub. Card microservice bridge is Phase 2.

import { useState, useEffect, use } from 'react'
import { createClient } from '@/lib/supabase/client'
import { PublicHeader } from '@/components/PublicHeader'
import { PublicGoalBar } from '@/components/PublicGoalBar'
import { ShareButton } from '@/components/ShareModal'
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

export default function PublicCardPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params)
  const supabase = createClient()

  const [org, setOrg] = useState<Org | null>(null)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)

  useEffect(() => {
    async function load() {
      const { data } = await supabase.from('orgs').select('*').eq('slug', slug).eq('is_active', true).single()
      if (!data) { setNotFound(true); setLoading(false); return }
      setOrg(data)
      setLoading(false)
    }
    load()
  }, [slug])

  if (loading) return (
    <div style={{ minHeight: '100vh', background: '#F4F6FB', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ width: 36, height: 36, borderRadius: '50%', border: '3px solid #E2E8F0', borderTopColor: '#2B5CE6', animation: 'spin 0.7s linear infinite' }} />
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )

  if (notFound || !org) return (
    <div style={{ minHeight: '100vh', background: '#F4F6FB', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: "'DM Sans', system-ui, sans-serif" }}>
      <div style={{ fontSize: 16, fontWeight: 700, color: '#0D1F6E' }}>Page not found</div>
    </div>
  )

  return (
    <div style={{ minHeight: '100vh', background: '#F0F2F7', fontFamily: "'DM Sans', system-ui, sans-serif" }}>
      <div style={{ maxWidth: 560, margin: '0 auto', padding: '24px 16px 60px' }}>
        {/* Shared top — identical to Manage / Support / Shop */}
        <PublicHeader org={org} active="cards" />
        <PublicGoalBar org={org} />

        <div style={{ marginTop: 14 }}>
          <ShareButton url={`https://tailgatepay.com/card/${org.slug}`} orgName={org.name} shareText={shareMessages.org(org.name)} label="Share this page" fullWidth />
        </div>

        <div style={{ background: '#fff', border: '1.5px dashed #E2E8F0', borderRadius: 12, padding: '40px', textAlign: 'center', marginTop: 16 }}>
          <h2 style={{ fontSize: 18, fontWeight: 800, color: '#0D1F6E', marginBottom: 6 }}>Discount Cards</h2>
          <div style={{ fontSize: 14, color: '#94A3B8' }}>Discount cards for {org.name} are coming soon.</div>
        </div>

        <div style={{ textAlign: 'center', marginTop: 24, fontSize: 12, color: '#94A3B8' }}>
          Powered by <strong style={{ color: '#0D1F6E' }}>Tailgate</strong>
        </div>
      </div>
    </div>
  )
}
