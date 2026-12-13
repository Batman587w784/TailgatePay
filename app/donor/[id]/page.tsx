'use client'
// app/donor/[id]/page.tsx
// Donor-facing dashboard. [id] is the Supabase auth user id (cosmetic); data is
// fetched via /api/donor/summary which re-verifies the session and matches by phone.

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import Link from 'next/link'

interface OrgGiving { org_id: string; name: string; slug: string; logo_url: string | null; total: number; count: number; last: string | null }
interface Recurring { org_name: string; org_slug: string; amount: number; total_given: number; cancel_token: string; next_billing_date: string | null }
interface Txn { kind: 'donation' | 'payment'; org_id: string; org_name: string; org_slug: string; logo_url: string | null; amount: number; date: string | null; label: string }
interface Summary { name: string; lifetime: number; orgs: OrgGiving[]; recurring: Recurring[]; transactions: Txn[]; email: string | null; phone: string | null }

const usd = (n: number) => `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const fmtDate = (s: string | null) => s ? new Date(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—'

export default function DonorDashboard() {
  const supabase = createClient()
  const router = useRouter()
  const [summary, setSummary] = useState<Summary | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) { router.push('/donor/login'); return }
      const res = await fetch('/api/donor/summary', { method: 'POST' })
      if (res.ok) setSummary(await res.json())
      setLoading(false)
    }
    load()
  }, [])

  if (loading) return (
    <div style={{ minHeight: '100vh', background: '#F0F2F7', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ width: 34, height: 34, borderRadius: '50%', border: '3px solid #E2E8F0', borderTopColor: '#2B5CE6', animation: 'spin 0.7s linear infinite' }} />
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )

  const s = summary
  const hasGiving = s && (s.orgs.length > 0 || s.recurring.length > 0 || (s.transactions?.length || 0) > 0)

  return (
    <div style={{ minHeight: '100vh', background: '#F0F2F7', fontFamily: "'DM Sans', system-ui, sans-serif" }}>
      <div style={{ maxWidth: 560, margin: '0 auto', padding: '32px 16px 60px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
          <h1 style={{ fontSize: 24, fontWeight: 800, color: '#0D1F6E' }}>Welcome back, {s?.name || 'there'}</h1>
          <button onClick={async () => { await supabase.auth.signOut(); router.push('/donor/login') }}
            style={{ background: 'none', border: 'none', color: '#94A3B8', fontSize: 12.5, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>Sign out</button>
        </div>

        {/* Lifetime giving */}
        <div style={{ background: 'linear-gradient(135deg, #0D1F6E 0%, #2B5CE6 100%)', borderRadius: 16, padding: '20px 22px', color: '#fff', marginTop: 14, marginBottom: 18 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.6)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Total lifetime giving</div>
          <div style={{ fontSize: 34, fontWeight: 800, marginTop: 4 }}>{usd(s?.lifetime || 0)}</div>
        </div>

        {!hasGiving && (
          <div style={{ background: '#fff', border: '1.5px dashed #E2E8F0', borderRadius: 16, padding: '36px', textAlign: 'center' }}>
            <div style={{ fontSize: 14, color: '#94A3B8' }}>No giving history yet. When you donate, it&apos;ll show up here.</div>
          </div>
        )}

        {/* Active monthly subscriptions */}
        {s && s.recurring.length > 0 && (
          <div style={{ marginBottom: 18 }}>
            <h2 style={{ fontSize: 15, fontWeight: 800, color: '#0D1F6E', marginBottom: 10 }}>Monthly giving</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {s.recurring.map(r => (
                <div key={r.cancel_token} style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, padding: '16px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ fontSize: 14, fontWeight: 700, color: '#0D1F6E' }}>{r.org_name}</div>
                    <span style={{ fontSize: 11, fontWeight: 700, color: '#059669', background: '#ECFDF5', padding: '3px 8px', borderRadius: 5 }}>Active</span>
                  </div>
                  <div style={{ fontSize: 13, color: '#64748B', marginTop: 4 }}>{usd(r.amount)}/month · {usd(r.total_given)} given · next {fmtDate(r.next_billing_date)}</div>
                  <Link href={`/cancel/${r.cancel_token}`} style={{ fontSize: 12.5, fontWeight: 700, color: '#DC2626', textDecoration: 'none', display: 'inline-block', marginTop: 8 }}>Cancel monthly gift →</Link>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Orgs given to */}
        {s && s.orgs.length > 0 && (
          <div>
            <h2 style={{ fontSize: 15, fontWeight: 800, color: '#0D1F6E', marginBottom: 10 }}>Organizations you support</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {s.orgs.map(o => (
                <div key={o.org_id} style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, padding: '14px 16px', display: 'flex', alignItems: 'center', gap: 12 }}>
                  {o.logo_url
                    ? <img src={o.logo_url} style={{ width: 42, height: 42, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
                    : <div style={{ width: 42, height: 42, borderRadius: '50%', background: '#0D1F6E', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, flexShrink: 0 }}>{o.name.charAt(0)}</div>}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 700, color: '#0D1F6E' }}>{o.name}</div>
                    <div style={{ fontSize: 12, color: '#94A3B8' }}>{usd(o.total)} given · last {fmtDate(o.last)}</div>
                  </div>
                  <Link href={`/donate/${o.slug}`} style={{ fontSize: 12, fontWeight: 700, color: '#2B5CE6', textDecoration: 'none', flexShrink: 0 }}>Give again →</Link>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Recent activity across all orgs */}
        {s && s.transactions && s.transactions.length > 0 && (
          <div style={{ marginTop: 18 }}>
            <h2 style={{ fontSize: 15, fontWeight: 800, color: '#0D1F6E', marginBottom: 10 }}>Recent activity</h2>
            <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, overflow: 'hidden' }}>
              {s.transactions.map((t, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', borderTop: i === 0 ? 'none' : '1px solid #F0F2F7' }}>
                  {t.logo_url
                    ? <img src={t.logo_url} style={{ width: 34, height: 34, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
                    : <div style={{ width: 34, height: 34, borderRadius: '50%', background: '#EEF1FC', color: '#0D1F6E', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 13, flexShrink: 0 }}>{(t.org_name || 'O').charAt(0)}</div>}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 700, color: '#0D1F6E', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.org_name}</div>
                    <div style={{ fontSize: 11.5, color: '#94A3B8' }}>{t.kind === 'donation' ? 'Donation' : t.label} · {fmtDate(t.date)}</div>
                  </div>
                  <div style={{ fontSize: 14, fontWeight: 800, color: '#059669', flexShrink: 0 }}>{usd(t.amount)}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Saved info */}
        {s && (s.phone || s.email) && (
          <div style={{ marginTop: 18 }}>
            <h2 style={{ fontSize: 15, fontWeight: 800, color: '#0D1F6E', marginBottom: 10 }}>Your info</h2>
            <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, padding: '14px 16px' }}>
              {s.phone && <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5, padding: '4px 0' }}><span style={{ color: '#94A3B8', fontWeight: 600 }}>Phone</span><span style={{ color: '#0D1F6E', fontWeight: 700 }}>{s.phone}</span></div>}
              {s.email && <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 13.5, padding: '4px 0' }}><span style={{ color: '#94A3B8', fontWeight: 600 }}>Email</span><span style={{ color: '#0D1F6E', fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.email}</span></div>}
            </div>
            <button onClick={async () => { await supabase.auth.signOut(); router.push('/donor/login') }}
              style={{ width: '100%', marginTop: 12, background: '#fff', border: '1.5px solid #E2E8F0', color: '#DC2626', borderRadius: 10, padding: '12px', fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>Sign out</button>
          </div>
        )}
      </div>
    </div>
  )
}
