'use client'
// app/[slug]/join/page.tsx
// Self-register: phone OTP (same Twilio flow as /start) → profile → request to join.

import { useState, useEffect, use } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { capture } from '@/lib/posthog'

interface Org { id: string; name: string; slug: string; logo_url: string | null; shop_enabled?: boolean }

const field: React.CSSProperties = { width: '100%', padding: '12px 14px', border: '1.5px solid #E2E8F0', borderRadius: 10, fontSize: 15, fontFamily: 'inherit', color: '#0F172A', background: '#fff', outline: 'none', marginBottom: 10, boxSizing: 'border-box' }
const fmtPhone = (v: string) => { const d = v.replace(/\D/g, '').slice(0, 10); if (d.length <= 3) return d; if (d.length <= 6) return `(${d.slice(0,3)}) ${d.slice(3)}`; return `(${d.slice(0,3)}) ${d.slice(3,6)}-${d.slice(6)}` }

export default function JoinPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params)
  const supabase = createClient()
  const router = useRouter()

  const [org, setOrg] = useState<Org | null>(null)
  const [notFound, setNotFound] = useState(false)
  const [step, setStep] = useState<'phone' | 'otp' | 'profile' | 'done' | 'already'>('phone')
  const [phone, setPhone] = useState('')
  const [otp, setOtp] = useState('')
  const [first, setFirst] = useState('')
  const [last, setLast] = useState('')
  const [email, setEmail] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    (async () => {
      const { data } = await supabase.from('orgs').select('id,name,slug,logo_url,shop_enabled').eq('slug', slug).eq('is_active', true).single()
      if (!data) { setNotFound(true); return }
      setOrg(data)
      // If already logged in, skip straight to the profile step.
      const { data: { user } } = await supabase.auth.getUser()
      if (user) setStep('profile')
    })()
  }, [slug])

  async function sendCode() {
    const digits = phone.replace(/\D/g, '')
    if (digits.length < 10) { setErr('Enter a valid phone number'); return }
    setBusy(true); setErr('')
    const { error } = await supabase.auth.signInWithOtp({ phone: '+1' + digits })
    setBusy(false)
    if (error) { setErr(error.message); return }
    setStep('otp')
  }

  async function verifyCode() {
    if (otp.length < 6) { setErr('Enter the 6-digit code'); return }
    setBusy(true); setErr('')
    const { error } = await supabase.auth.verifyOtp({ phone: '+1' + phone.replace(/\D/g, ''), token: otp, type: 'sms' })
    setBusy(false)
    if (error) { setErr('That code was incorrect'); return }
    setStep('profile')
  }

  async function submit() {
    if (!first.trim() || !last.trim()) { setErr('First and last name are required'); return }
    setBusy(true); setErr('')
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const res = await fetch('/api/members/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}) },
        body: JSON.stringify({ slug, first_name: first, last_name: last, email, join_reason: reason }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Could not send request')
      if (data.status === 'active') { router.push(`/${slug}/pay`); return }
      if (data.status === 'pending_exists') { setStep('already'); return }
      capture('member_joined', { slug })
      setStep('done')
    } catch (e: any) {
      setErr(e.message || 'Could not send request')
    } finally {
      setBusy(false)
    }
  }

  if (notFound) return <Center><div style={{ fontSize: 16, fontWeight: 700, color: '#0D1F6E' }}>Page not found</div></Center>
  if (!org) return <Center><div style={{ width: 34, height: 34, borderRadius: '50%', border: '3px solid #E2E8F0', borderTopColor: '#2B5CE6', animation: 'spin 0.7s linear infinite' }} /><style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style></Center>

  const initial = org.name.charAt(0).toUpperCase()

  return (
    <div style={{ minHeight: '100vh', background: '#F0F2F7', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, fontFamily: "'DM Sans', system-ui, sans-serif" }}>
      <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 16, padding: '30px 26px', maxWidth: 400, width: '100%', boxShadow: '0 10px 40px rgba(13,31,110,0.06)' }}>
        <div style={{ textAlign: 'center', marginBottom: 20 }}>
          {org.logo_url
            ? <img src={org.logo_url} style={{ width: 56, height: 56, borderRadius: '50%', objectFit: 'cover', margin: '0 auto 12px', display: 'block' }} />
            : <div style={{ width: 56, height: 56, borderRadius: '50%', background: '#0D1F6E', color: '#fff', fontSize: 23, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 12px' }}>{initial}</div>}
          <h1 style={{ fontSize: 20, fontWeight: 800, color: '#0D1F6E' }}>Join {org.name}</h1>
        </div>

        {step === 'phone' && (
          <>
            <input style={field} inputMode="tel" placeholder="Phone number" value={phone} onChange={e => setPhone(fmtPhone(e.target.value))} />
            {err && <ErrLine>{err}</ErrLine>}
            <Primary onClick={sendCode} busy={busy}>Send code →</Primary>
          </>
        )}

        {step === 'otp' && (
          <>
            <p style={{ fontSize: 13, color: '#64748B', marginBottom: 12 }}>Enter the 6-digit code we texted to {phone}.</p>
            <input style={{ ...field, letterSpacing: 6, textAlign: 'center', fontSize: 20, fontWeight: 700 }} inputMode="numeric" maxLength={6} placeholder="------" value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))} />
            {err && <ErrLine>{err}</ErrLine>}
            <Primary onClick={verifyCode} busy={busy}>Verify →</Primary>
          </>
        )}

        {step === 'profile' && (
          <>
            <input style={field} placeholder="First name *" value={first} onChange={e => setFirst(e.target.value)} />
            <input style={field} placeholder="Last name *" value={last} onChange={e => setLast(e.target.value)} />
            <input style={field} type="email" placeholder="Email (for receipts)" value={email} onChange={e => setEmail(e.target.value)} />
            <textarea style={{ ...field, minHeight: 70, resize: 'vertical' as const, lineHeight: 1.5 }} maxLength={100} placeholder="Why are you joining? (optional)" value={reason} onChange={e => setReason(e.target.value)} />
            {err && <ErrLine>{err}</ErrLine>}
            <Primary onClick={submit} busy={busy}>Request to join →</Primary>
          </>
        )}

        {(step === 'done' || step === 'already') && (
          <div style={{ textAlign: 'center' }}>
            <div style={{ width: 50, height: 50, borderRadius: '50%', background: '#ECFDF5', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', marginBottom: 14 }}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#059669" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
            </div>
            <div style={{ fontSize: 16, fontWeight: 800, color: '#0D1F6E', marginBottom: 6 }}>{step === 'already' ? 'Already requested' : 'Request sent!'}</div>
            <p style={{ fontSize: 13.5, color: '#64748B', lineHeight: 1.6, marginBottom: 18 }}>
              {step === 'already' ? `You've already asked to join ${org.name}.` : `You'll get a text when ${org.name} approves you.`}
            </p>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: '#94A3B8', marginBottom: 8 }}>While you wait:</div>
            <div style={{ display: 'flex', gap: 16, justifyContent: 'center' }}>
              <Link href={`/${org.slug}/support`} style={{ fontSize: 13, fontWeight: 700, color: '#2B5CE6', textDecoration: 'none' }}>Support →</Link>
              {org.shop_enabled && <Link href={`/${org.slug}/shop`} style={{ fontSize: 13, fontWeight: 700, color: '#2B5CE6', textDecoration: 'none' }}>Shop →</Link>}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function Center({ children }: { children: React.ReactNode }) {
  return <div style={{ minHeight: '100vh', background: '#F0F2F7', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: "'DM Sans', system-ui, sans-serif" }}>{children}</div>
}
function ErrLine({ children }: { children: React.ReactNode }) {
  return <div style={{ color: '#DC2626', fontSize: 12.5, marginBottom: 10 }}>{children}</div>
}
function Primary({ children, onClick, busy }: { children: React.ReactNode; onClick: () => void; busy: boolean }) {
  return (
    <button onClick={onClick} disabled={busy} style={{ width: '100%', padding: '13px', borderRadius: 10, border: 'none', background: busy ? '#94A3B8' : '#0D1F6E', color: '#fff', fontSize: 15, fontWeight: 800, cursor: busy ? 'wait' : 'pointer', fontFamily: 'inherit' }}>
      {busy ? 'Please wait…' : children}
    </button>
  )
}
