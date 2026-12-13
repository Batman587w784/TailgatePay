'use client'
// app/donor/login/page.tsx
// Supporter sign-in / account claim. Identifier-flexible: PHONE (primary) OR email.
// OTP to whichever identifier is on file → on confirm the account is claimed and you
// see your full history across every org you've supported.

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

export default function DonorLoginPage() {
  const supabase = createClient()
  const router = useRouter()

  const [mode, setMode] = useState<'phone' | 'email'>('phone')
  const [step, setStep] = useState<'id' | 'code'>('id')
  const [value, setValue] = useState('')   // phone digits or email
  const [code, setCode] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const phoneE164 = () => '+1' + value.replace(/\D/g, '')
  const sentTo = mode === 'phone' ? phoneFmt(value) : value

  async function sendCode() {
    setErr('')
    if (mode === 'phone' && value.replace(/\D/g, '').length < 10) { setErr('Enter a valid 10-digit phone number'); return }
    if (mode === 'email' && !value.includes('@')) { setErr('Enter a valid email address'); return }
    setBusy(true)
    const { error } = mode === 'phone'
      ? await supabase.auth.signInWithOtp({ phone: phoneE164(), options: { shouldCreateUser: true } })
      : await supabase.auth.signInWithOtp({ email: value, options: { shouldCreateUser: true } })
    setBusy(false)
    if (error) { setErr(error.message); return }
    setStep('code')
  }

  async function verify() {
    setErr('')
    if (code.length < 6) { setErr('Enter the 6-digit code'); return }
    setBusy(true)
    const { data, error } = mode === 'phone'
      ? await supabase.auth.verifyOtp({ phone: phoneE164(), token: code, type: 'sms' })
      : await supabase.auth.verifyOtp({ email: value, token: code, type: 'email' })
    if (error) { setBusy(false); setErr(error.message); return }
    if (data.user) {
      // Claim the account + merge any invisible record under this identifier.
      try {
        const { data: { session } } = await supabase.auth.getSession()
        await fetch('/api/donor/claim', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}) },
          body: JSON.stringify({ phone: mode === 'phone' ? value.replace(/\D/g, '') : null, email: mode === 'email' ? value : null }),
        })
      } catch { /* non-fatal — history still resolves by identifier */ }
      router.push(`/donor/${data.user.id}`)
      return
    }
    setBusy(false)
  }

  return (
    <div style={{ minHeight: '100vh', background: '#F0F2F7', fontFamily: "'DM Sans', system-ui, sans-serif", display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 16, padding: 28, width: '100%', maxWidth: 380 }}>
        <h1 style={{ fontSize: 22, fontWeight: 800, color: '#0D1F6E', marginBottom: 6 }}>Supporter sign in</h1>
        <p style={{ fontSize: 13.5, color: '#64748B', marginBottom: 18 }}>
          {step === 'id' ? 'See all your payments and donations in one place. Use the phone or email you paid with.' : `We sent a 6-digit code to ${sentTo}.`}
        </p>

        {step === 'id' ? (
          <>
            {/* Phone / Email toggle */}
            <div style={{ display: 'flex', gap: 6, background: '#F0F2F7', borderRadius: 10, padding: 4, marginBottom: 14 }}>
              {(['phone', 'email'] as const).map(m => (
                <button key={m} onClick={() => { setMode(m); setValue(''); setErr('') }} style={{ flex: 1, padding: '8px', borderRadius: 7, border: 'none', cursor: 'pointer', fontSize: 13, fontWeight: 800, fontFamily: 'inherit', textTransform: 'capitalize', background: mode === m ? '#fff' : 'transparent', color: mode === m ? '#0D1F6E' : '#94A3B8', boxShadow: mode === m ? '0 1px 3px rgba(13,31,110,0.08)' : 'none' }}>{m}</button>
              ))}
            </div>
            <input
              type={mode === 'phone' ? 'tel' : 'email'} inputMode={mode === 'phone' ? 'tel' : 'email'}
              placeholder={mode === 'phone' ? '(555) 123-4567' : 'you@email.com'}
              value={mode === 'phone' ? phoneFmt(value) : value}
              onChange={e => setValue(mode === 'phone' ? e.target.value.replace(/\D/g, '').slice(0, 10) : e.target.value)}
              onKeyDown={e => e.key === 'Enter' && sendCode()}
              style={field}
            />
            <button onClick={sendCode} disabled={busy} style={primaryBtn(busy)}>{busy ? 'Sending…' : 'Send me a code'}</button>
          </>
        ) : (
          <>
            <input
              inputMode="numeric" placeholder="123456" value={code}
              onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              onKeyDown={e => e.key === 'Enter' && verify()}
              style={{ ...field, letterSpacing: '0.3em', textAlign: 'center', fontSize: 20, fontWeight: 700 }}
            />
            <button onClick={verify} disabled={busy} style={primaryBtn(busy)}>{busy ? 'Verifying…' : 'Verify & continue'}</button>
            <button onClick={() => { setStep('id'); setCode('') }} style={{ width: '100%', marginTop: 8, background: 'none', border: 'none', color: '#94A3B8', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>← Use a different {mode}</button>
          </>
        )}

        {err && <div style={{ color: '#DC2626', fontSize: 12.5, marginTop: 12 }}>{err}</div>}
      </div>
    </div>
  )
}

function phoneFmt(v: string): string {
  const d = (v || '').replace(/\D/g, '').slice(0, 10)
  if (d.length <= 3) return d
  if (d.length <= 6) return `(${d.slice(0, 3)}) ${d.slice(3)}`
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`
}

const field: React.CSSProperties = { width: '100%', padding: '12px 14px', border: '1.5px solid #E2E8F0', borderRadius: 10, fontSize: 16, fontFamily: 'inherit', color: '#0F172A', background: '#fff', outline: 'none', marginBottom: 12, boxSizing: 'border-box' }
const primaryBtn = (busy: boolean): React.CSSProperties => ({ width: '100%', padding: '13px', borderRadius: 10, border: 'none', background: busy ? '#94A3B8' : '#0D1F6E', color: '#fff', fontSize: 15, fontWeight: 800, cursor: busy ? 'wait' : 'pointer', fontFamily: 'inherit' })
