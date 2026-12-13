'use client'
// app/go/[id]/page.tsx
// Direct pool link — anyone with it can pay without finding the org first.

import { useState, useEffect, use } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { PoolDetailView, DetailOrg, DetailPool } from '@/components/PoolDetailView'

export default function GoPool({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const supabase = createClient()
  const [org, setOrg] = useState<DetailOrg | null>(null)
  const [pool, setPool] = useState<DetailPool | null>(null)
  const [state, setState] = useState<'loading' | 'ok' | 'inactive'>('loading')

  useEffect(() => {
    (async () => {
      const { data: p } = await supabase.from('tailgate_pools').select('*').eq('id', id).single()
      if (!p || p.is_active === false) { setState('inactive'); return }
      const { data: o } = await supabase.from('orgs').select('id,name,slug,shop_enabled,cards_enabled').eq('id', p.org_id).single()
      if (!o) { setState('inactive'); return }
      setOrg(o); setPool(p); setState('ok')
    })()
  }, [id])

  if (state === 'loading') return <div style={{ minHeight: '100vh', background: '#F0F2F7', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><div style={{ width: 34, height: 34, borderRadius: '50%', border: '3px solid #E2E8F0', borderTopColor: '#2B5CE6', animation: 'spin 0.7s linear infinite' }} /><style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style></div>

  if (state === 'inactive' || !org || !pool) return (
    <div style={{ minHeight: '100vh', background: '#F0F2F7', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, fontFamily: "'DM Sans', system-ui, sans-serif" }}>
      <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 16, padding: '30px 26px', maxWidth: 360, textAlign: 'center' }}>
        <div style={{ fontSize: 16, fontWeight: 800, color: '#0D1F6E', marginBottom: 8 }}>This link is no longer active</div>
        {org && <Link href={`/${org.slug}`} style={{ fontSize: 13.5, fontWeight: 700, color: '#2B5CE6', textDecoration: 'none' }}>Go to {org.name} →</Link>}
      </div>
    </div>
  )

  return <PoolDetailView org={org} pool={pool} backHref={`/${org.slug}`} backLabel={org.name} />
}
