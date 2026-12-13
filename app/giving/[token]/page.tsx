'use client'
// app/giving/[token]/page.tsx
// A donor's personal giving page (token = cancel_token). Linked from every receipt email.

import { useState, useEffect, use } from 'react'
import Link from 'next/link'

const usd = (n: number) => `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const fmtDate = (s: string | null) => s ? new Date(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—'

interface Donor { org_name: string; donor_name: string; amount: number; total_given: number; status: string; started_at: string; next_billing_date: string | null; cancel_token: string }
interface Payment { amount: number; date: string }

export default function GivingPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params)
  const [donor, setDonor] = useState<Donor | null>(null)
  const [payments, setPayments] = useState<Payment[]>([])
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)

  useEffect(() => {
    (async () => {
      const res = await fetch('/api/donor/by-token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) })
      if (!res.ok) { setNotFound(true); setLoading(false); return }
      const data = await res.json()
      setDonor(data.donor)
      setPayments(data.payments || [])
      setLoading(false)
    })()
  }, [token])

  if (loading) return (
    <div style={{ minHeight: '100vh', background: '#F0F2F7', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ width: 34, height: 34, borderRadius: '50%', border: '3px solid #E2E8F0', borderTopColor: '#2B5CE6', animation: 'spin 0.7s linear infinite' }} />
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )
  if (notFound || !donor) return (
    <div style={{ minHeight: '100vh', background: '#F0F2F7', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: "'DM Sans', system-ui, sans-serif" }}>
      <div style={{ fontSize: 16, fontWeight: 700, color: '#0D1F6E' }}>This link isn&apos;t valid.</div>
    </div>
  )

  const active = donor.status === 'active'

  return (
    <div style={{ minHeight: '100vh', background: '#F0F2F7', fontFamily: "'DM Sans', system-ui, sans-serif" }}>
      <div style={{ maxWidth: 480, margin: '0 auto', padding: '32px 16px 60px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
          <h1 style={{ fontSize: 22, fontWeight: 800, color: '#0D1F6E' }}>Your giving to {donor.org_name}</h1>
          <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 9px', borderRadius: 6, background: active ? '#ECFDF5' : '#F0F2F7', color: active ? '#059669' : '#64748B' }}>
            {active ? 'Active' : 'Cancelled'}
          </span>
        </div>

        <div style={{ background: 'linear-gradient(135deg, #0D1F6E 0%, #2B5CE6 100%)', borderRadius: 16, padding: '20px 22px', color: '#fff', marginBottom: 16 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.6)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Total given</div>
          <div style={{ fontSize: 32, fontWeight: 800, marginTop: 2 }}>{usd(donor.total_given)} <span style={{ fontSize: 14, opacity: 0.7, fontWeight: 600 }}>lifetime</span></div>
        </div>

        <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, padding: '16px 18px', marginBottom: 16 }}>
          <Row k="Monthly amount" v={`${usd(donor.amount)}/month`} />
          <Row k="Started" v={fmtDate(donor.started_at)} />
          {active && <Row k="Next billing" v={fmtDate(donor.next_billing_date)} />}
        </div>

        {payments.length > 0 && (
          <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, padding: '16px 18px', marginBottom: 16 }}>
            <div style={{ fontSize: 14, fontWeight: 800, color: '#0D1F6E', marginBottom: 10 }}>Past payments</div>
            {payments.map((p, i) => (
              <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 0', borderBottom: i < payments.length - 1 ? '1px solid #F1F5F9' : 'none' }}>
                <span style={{ fontSize: 13, color: '#64748B' }}>{fmtDate(p.date)}</span>
                <span style={{ fontSize: 13, fontWeight: 700, color: '#0D1F6E' }}>{usd(p.amount)}</span>
              </div>
            ))}
          </div>
        )}

        {active && (
          <div style={{ textAlign: 'center' }}>
            <Link href={`/cancel/${donor.cancel_token}`} style={{ fontSize: 13, fontWeight: 700, color: '#DC2626', textDecoration: 'none' }}>Cancel my monthly gift</Link>
          </div>
        )}
      </div>
    </div>
  )
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0' }}>
      <span style={{ fontSize: 13, color: '#64748B' }}>{k}</span>
      <span style={{ fontSize: 13, fontWeight: 700, color: '#0D1F6E' }}>{v}</span>
    </div>
  )
}
