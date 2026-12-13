'use client'
// app/cancel/[token]/page.tsx
// Cancel a monthly donation by token — no login required. Linked from every receipt.

import { useState, useEffect, use } from 'react'

const usd = (n: number) => `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

interface Donor { org_name: string; org_slug: string; amount: number; total_given: number; status: string }

export default function CancelPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params)
  const [donor, setDonor] = useState<Donor | null>(null)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [done, setDone] = useState(false)

  useEffect(() => {
    (async () => {
      const res = await fetch('/api/donor/by-token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) })
      if (!res.ok) { setNotFound(true); setLoading(false); return }
      const data = await res.json()
      setDonor(data.donor)
      setLoading(false)
    })()
  }, [token])

  async function confirmCancel() {
    setCancelling(true)
    const res = await fetch('/api/stripe/cancel-subscription', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cancel_token: token }) })
    setCancelling(false)
    if (res.ok) setDone(true)
  }

  if (loading) return <Center><Spinner /></Center>
  if (notFound || !donor) return <Center><div style={{ fontSize: 16, fontWeight: 700, color: '#0D1F6E' }}>This link isn&apos;t valid.</div></Center>

  if (done || donor.status === 'cancelled') {
    return (
      <Center>
        <div style={{ textAlign: 'center', maxWidth: 420 }}>
          <div style={{ fontSize: 22, fontWeight: 800, color: '#0D1F6E', marginBottom: 8 }}>
            {donor.status === 'cancelled' && !done ? 'Your monthly giving has already been cancelled.' : 'Cancelled — thank you for your support'}
          </div>
          <div style={{ fontSize: 14, color: '#64748B' }}>You won&apos;t be charged again. We&apos;re grateful for everything you gave to {donor.org_name}.</div>
        </div>
      </Center>
    )
  }

  return (
    <Center>
      <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 16, padding: 28, width: '100%', maxWidth: 420 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 6 }}>Monthly giving cancellation</div>
        <h1 style={{ fontSize: 20, fontWeight: 800, color: '#0D1F6E', marginBottom: 14 }}>{donor.org_name}</h1>
        <div style={{ fontSize: 15, color: '#0F172A', marginBottom: 6 }}>You&apos;re currently giving <strong>{usd(donor.amount)}/month</strong> to {donor.org_name}.</div>
        <div style={{ fontSize: 14, color: '#64748B', marginBottom: 22 }}>Total given so far: <strong style={{ color: '#0D1F6E' }}>{usd(donor.total_given)}</strong></div>

        <button onClick={confirmCancel} disabled={cancelling} style={{
          width: '100%', padding: '14px', borderRadius: 10, border: '1.5px solid #DC2626',
          background: '#fff', color: '#DC2626', fontSize: 15, fontWeight: 800,
          cursor: cancelling ? 'wait' : 'pointer', fontFamily: 'inherit',
        }}>
          {cancelling ? 'Cancelling…' : 'Cancel my monthly gift'}
        </button>
        <div style={{ fontSize: 12, color: '#94A3B8', textAlign: 'center', marginTop: 10 }}>
          Your giving will stop at the end of the current billing period.
        </div>
      </div>
    </Center>
  )
}

function Center({ children }: { children: React.ReactNode }) {
  return <div style={{ minHeight: '100vh', background: '#F0F2F7', fontFamily: "'DM Sans', system-ui, sans-serif", display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>{children}</div>
}
function Spinner() {
  return <><div style={{ width: 34, height: 34, borderRadius: '50%', border: '3px solid #E2E8F0', borderTopColor: '#2B5CE6', animation: 'spin 0.7s linear infinite' }} /><style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style></>
}
