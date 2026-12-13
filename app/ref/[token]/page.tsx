'use client'
// app/ref/[token]/page.tsx
// Referral landing — flashes the referring org, then sends to /start?ref=token.

import { useEffect, useState, use } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

export default function RefPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params)
  const router = useRouter()
  const supabase = createClient()
  const [orgName, setOrgName] = useState<string | null>(null)

  useEffect(() => {
    (async () => {
      const { data: org } = await supabase.from('orgs').select('name').eq('referral_token', token).maybeSingle()
      if (org) { setOrgName(org.name); setTimeout(() => router.push(`/start?ref=${token}`), 1500) }
      else router.push('/start')
    })()
  }, [token])

  return (
    <div style={{ minHeight: '100vh', background: '#0D1F6E', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, fontFamily: "'DM Sans', system-ui, sans-serif" }}>
      <div style={{ textAlign: 'center', color: '#fff' }}>
        <div style={{ width: 38, height: 38, borderRadius: '50%', border: '3px solid rgba(255,255,255,0.25)', borderTopColor: '#fff', animation: 'spin 0.7s linear infinite', margin: '0 auto 18px' }} />
        <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
        <div style={{ fontSize: 17, fontWeight: 700 }}>
          {orgName ? `${orgName} invited you to Tailgate.` : 'Loading…'}
        </div>
        {orgName && <div style={{ fontSize: 13.5, color: 'rgba(255,255,255,0.7)', marginTop: 6 }}>Setting up your account…</div>}
      </div>
    </div>
  )
}
