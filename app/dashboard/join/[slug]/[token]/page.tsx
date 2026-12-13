'use client'
// app/join/[slug]/[token]/page.tsx
// Landing page for invite links — tailgatepay.com/join/[orgSlug]/[token]
// No auth required to land here. Phone OTP → create account → join org

import { useState, useEffect, use } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

interface OrgInfo {
  id: string
  name: string
  slug: string
  org_type: string
  city: string
  state_abbr: string
  logo_url: string | null
  fundraising_goal_amount: number | null
  fundraising_raised: number
}

interface InviteInfo {
  role: string
  used: boolean
}

function formatPhone(raw: string) {
  const d = raw.replace(/\D/g, '')
  if (!d) return ''
  if (d.length <= 3) return `(${d}`
  if (d.length <= 6) return `(${d.slice(0, 3)}) ${d.slice(3)}`
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6, 10)}`
}

const ROLE_DESCRIPTIONS: Record<string, { title: string; sub: string }> = {
  member: { title: "You're joining as a Member", sub: "Pay dues, view pools, and stay connected with your org." },
  distributor: { title: "You're joining as a Distributor", sub: "Get your own fundraising link and climb the leaderboard by how much you raise." },
  admin: { title: "You're joining as an Admin", sub: "Full access to manage pools, members, and org settings." },
}

export default function JoinPage({ params }: { params: Promise<{ slug: string; token: string }> }) {
  const { slug, token } = use(params)
  const supabase = createClient()
  const router = useRouter()

  const [org, setOrg] = useState<OrgInfo | null>(null)
  const [invite, setInvite] = useState<InviteInfo | null>(null)
  const [loading, setLoading] = useState(true)
  const [invalid, setInvalid] = useState(false)

  const [step, setStep] = useState(1) // 1=info, 2=phone, 3=otp, 4=name, 5=done
  const [phone, setPhone] = useState('')
  const [otp, setOtp] = useState(['', '', '', '', '', ''])
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [otpError, setOtpError] = useState(false)

  useEffect(() => {
    async function load() {
      // Load org
      const { data: orgData } = await supabase
        .from('orgs').select('id, name, slug, org_type, city, state_abbr, logo_url, fundraising_goal_amount, fundraising_raised')
        .eq('slug', slug).eq('is_active', true).single()

      if (!orgData) { setInvalid(true); setLoading(false); return }
      setOrg(orgData)

      // Load invite link
      const { data: inviteData } = await supabase
        .from('invite_links')
        .select('role, used')
        .eq('token', token)
        .eq('org_id', orgData.id)
        .single()

      if (!inviteData || inviteData.used) { setInvalid(true); setLoading(false); return }
      setInvite(inviteData)
      setLoading(false)
    }
    load()
  }, [])

  async function handlePhone() {
    const digits = phone.replace(/\D/g, '')
    if (digits.length < 10) return
    setSubmitting(true)
    const { error } = await supabase.auth.signInWithOtp({ phone: '+1' + digits })
    setSubmitting(false)
    if (error) { alert('Could not send code: ' + error.message); return }
    setStep(3)
  }

  async function handleOTP() {
    const code = otp.join('')
    if (code.length < 6) return
    setSubmitting(true)
    const { error } = await supabase.auth.verifyOtp({
      phone: '+1' + phone.replace(/\D/g, ''),
      token: code, type: 'sms',
    })
    setSubmitting(false)
    if (error) { setOtpError(true); return }
    setOtpError(false)
    setStep(4)
  }

  function handleOtpInput(i: number, value: string) {
    const digit = value.replace(/\D/g, '').slice(0, 1)
    const next = [...otp]; next[i] = digit; setOtp(next)
    if (digit && i < 5) document.getElementById(`joc${i + 1}`)?.focus()
  }

  function handleOtpKey(i: number, e: React.KeyboardEvent) {
    if (e.key === 'Backspace' && !otp[i] && i > 0) {
      const next = [...otp]; next[i - 1] = ''; setOtp(next)
      document.getElementById(`joc${i - 1}`)?.focus()
    }
  }

  function handleOtpPaste(e: React.ClipboardEvent) {
    e.preventDefault()
    const text = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6)
    const next = ['', '', '', '', '', '']
    for (let i = 0; i < text.length; i++) next[i] = text[i]
    setOtp(next)
    document.getElementById(`joc${Math.min(text.length, 5)}`)?.focus()
  }

  async function handleJoin() {
    if (!firstName.trim()) return
    setSubmitting(true)

    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { setStep(2); setSubmitting(false); return }

    // Upsert user profile
    await supabase.from('users').upsert({
      id: user.id,
      phone: phone.replace(/\D/g, ''),
      first_name: firstName,
      last_name: lastName || null,
    })

    // Every member gets a unique fundraising share link automatically
    const distributorToken = Math.random().toString(36).substring(2, 10) + Math.random().toString(36).substring(2, 10)

    // Add to org_members
    const { error } = await supabase.from('org_members').upsert({
      org_id: org!.id,
      user_id: user.id,
      name: firstName + (lastName ? ' ' + lastName : ''),
      phone: phone.replace(/\D/g, ''),
      role: invite!.role,
      distributor_link_token: distributorToken,
    }, { onConflict: 'org_id,user_id' })

    if (error) { alert('Error joining: ' + error.message); setSubmitting(false); return }

    // Mark invite link as used
    await supabase.from('invite_links').update({ used: true }).eq('token', token)

    setSubmitting(false)
    setStep(5)
  }

  // ── Shared styles ────────────────────────────────────────────
  const S = {
    page: { minHeight: '100vh', background: '#F4F6FB', fontFamily: "'DM Sans', system-ui, sans-serif", display: 'flex', flexDirection: 'column' as const, alignItems: 'center', padding: '32px 16px 60px' },
    card: { background: '#fff', borderRadius: 16, border: '1px solid #E2E8F0', padding: '28px', width: '100%', maxWidth: 400, boxShadow: '0 4px 24px rgba(13,31,110,0.06)' },
    title: { fontSize: 22, fontWeight: 800, color: '#0D1F6E', marginBottom: 6, lineHeight: 1.2 },
    sub: { fontSize: 14, color: '#64748B', lineHeight: 1.6, marginBottom: 22 },
    lbl: { display: 'block', fontSize: 12.5, fontWeight: 600, color: '#0D1F6E', marginBottom: 6 },
    inp: { width: '100%', padding: '11px 13px', border: '1.5px solid #E2E8F0', borderRadius: 9, fontSize: 15, fontFamily: 'inherit', color: '#0F172A', background: '#fff', outline: 'none' },
    btn: { width: '100%', padding: '13px', borderRadius: 9, border: 'none', background: '#0D1F6E', color: '#fff', fontSize: 14.5, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', marginTop: 4 },
  }

  if (loading) return (
    <div style={{ ...S.page, justifyContent: 'center' }}>
      <div style={{ width: 36, height: 36, borderRadius: '50%', border: '3px solid #E2E8F0', borderTopColor: '#2B5CE6', animation: 'spin 0.7s linear infinite' }} />
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )

  if (invalid) return (
    <div style={{ ...S.page, justifyContent: 'center' }}>
      <div style={S.card}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 40, marginBottom: 14 }}>🔗</div>
          <div style={{ fontSize: 18, fontWeight: 700, color: '#0D1F6E', marginBottom: 8 }}>Invalid invite link</div>
          <div style={{ fontSize: 13, color: '#94A3B8' }}>This link has already been used or doesn't exist. Ask your org admin for a new one.</div>
        </div>
      </div>
    </div>
  )

  if (!org || !invite) return null
  const roleInfo = ROLE_DESCRIPTIONS[invite.role] ?? ROLE_DESCRIPTIONS.member
  const goalPct = org.fundraising_goal_amount && org.fundraising_raised
    ? Math.min(100, Math.round((org.fundraising_raised / org.fundraising_goal_amount) * 100)) : 0

  return (
    <div style={S.page}>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>

      {/* Tailgate logo */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 28 }}>
        <img src="/3.svg" style={{ width: 28, height: 28 }} alt="Tailgate" />
        <span style={{ fontSize: 16, fontWeight: 700, color: '#0D1F6E' }}>Tailgate</span>
      </div>

      <div style={S.card}>

        {/* Org info — always shown */}
        <div style={{ textAlign: 'center', marginBottom: 22, paddingBottom: 18, borderBottom: '1px solid #F1F5F9' }}>
          {org.logo_url ? (
            <img src={org.logo_url} style={{ width: 60, height: 60, borderRadius: '50%', objectFit: 'cover', marginBottom: 10 }} />
          ) : (
            <div style={{ width: 60, height: 60, borderRadius: '50%', background: '#EEF1FC', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22, fontWeight: 800, color: '#0D1F6E', margin: '0 auto 10px' }}>
              {org.name.charAt(0)}
            </div>
          )}
          <div style={{ fontSize: 17, fontWeight: 800, color: '#0D1F6E', marginBottom: 3 }}>{org.name}</div>
          {org.city && <div style={{ fontSize: 12, color: '#94A3B8' }}>{org.city}, {org.state_abbr}</div>}

          {/* Goal bar if set */}
          {org.fundraising_goal_amount && (
            <div style={{ marginTop: 12 }}>
              <div style={{ height: 5, background: '#F0F2F7', borderRadius: 3, overflow: 'hidden', marginBottom: 4 }}>
                <div style={{ height: '100%', width: `${goalPct}%`, background: 'linear-gradient(90deg, #0D1F6E, #2B5CE6)', borderRadius: 3 }} />
              </div>
              <div style={{ fontSize: 11, color: '#94A3B8' }}>
                ${(org.fundraising_raised ?? 0).toLocaleString()} raised toward ${org.fundraising_goal_amount.toLocaleString()} goal
              </div>
            </div>
          )}
        </div>

        {/* Role badge */}
        <div style={{ background: '#F0F4FF', border: '1px solid rgba(43,92,230,0.15)', borderRadius: 9, padding: '10px 14px', marginBottom: 20 }}>
          <div style={{ fontSize: 12.5, fontWeight: 700, color: '#0D1F6E', marginBottom: 2 }}>{roleInfo.title}</div>
          <div style={{ fontSize: 12, color: '#64748B' }}>{roleInfo.sub}</div>
        </div>

        {/* ── Step 1: Landing ── */}
        {step === 1 && (
          <>
            <h2 style={S.title}>You're invited!</h2>
            <p style={S.sub}>Join {org.name} on Tailgate. It only takes a minute.</p>
            <button style={S.btn} onClick={() => setStep(2)}>Get started →</button>
          </>
        )}

        {/* ── Step 2: Phone ── */}
        {step === 2 && (
          <>
            <button style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#94A3B8', fontSize: 13, fontWeight: 600, marginBottom: 16, padding: 0 }} onClick={() => setStep(1)}>← Back</button>
            <h2 style={S.title}>Enter your number</h2>
            <p style={S.sub}>We'll send a quick verification code — no password needed.</p>
            <div style={{ marginBottom: 14 }}>
              <label style={S.lbl}>Mobile number</label>
              <div style={{ position: 'relative' }}>
                <span style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)', color: '#64748B', fontSize: 15 }}>+1</span>
                <input style={{ ...S.inp, paddingLeft: 36 }} type="tel" placeholder="(555) 867-5309"
                  value={formatPhone(phone)} onChange={e => setPhone(e.target.value.replace(/\D/g, ''))}
                  onKeyDown={e => e.key === 'Enter' && handlePhone()} autoFocus maxLength={14} />
              </div>
            </div>
            <button style={{ ...S.btn, opacity: phone.replace(/\D/g,'').length < 10 ? 0.5 : 1 }}
              onClick={handlePhone} disabled={submitting || phone.replace(/\D/g,'').length < 10}>
              {submitting ? 'Sending...' : 'Send code →'}
            </button>
          </>
        )}

        {/* ── Step 3: OTP ── */}
        {step === 3 && (
          <>
            <button style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#94A3B8', fontSize: 13, fontWeight: 600, marginBottom: 16, padding: 0 }} onClick={() => setStep(2)}>← Back</button>
            <h2 style={S.title}>Check your phone</h2>
            <p style={S.sub}>We sent a code to <strong style={{ color: '#0D1F6E' }}>+1 {formatPhone(phone)}</strong></p>
            <div style={{ marginBottom: 14 }}>
              <label style={S.lbl}>Verification code</label>
              <div style={{ display: 'flex', gap: 8 }}>
                {otp.map((d, i) => (
                  <input key={i} id={`joc${i}`}
                    style={{
                      flex: 1, height: 52, textAlign: 'center', fontSize: 20, fontWeight: 700,
                      border: `1.5px solid ${d ? '#2B5CE6' : '#E2E8F0'}`,
                      borderRadius: 9, background: d ? '#F0F4FF' : '#fff',
                      outline: 'none', fontFamily: 'inherit', color: '#0D1F6E',
                    }}
                    type="tel" inputMode="numeric" maxLength={1}
                    autoComplete={i === 0 ? 'one-time-code' : 'off'}
                    value={d}
                    onChange={e => handleOtpInput(i, e.target.value)}
                    onKeyDown={e => handleOtpKey(i, e)}
                    onPaste={i === 0 ? handleOtpPaste : undefined}
                    autoFocus={i === 0} />
                ))}
              </div>
              {otpError && <div style={{ fontSize: 12, color: '#DC2626', marginTop: 6 }}>Incorrect code — please try again</div>}
            </div>
            <button style={{ ...S.btn, opacity: otp.join('').length < 6 ? 0.5 : 1 }}
              onClick={handleOTP} disabled={submitting || otp.join('').length < 6}>
              {submitting ? 'Verifying...' : 'Verify →'}
            </button>
          </>
        )}

        {/* ── Step 4: Name ── */}
        {step === 4 && (
          <>
            <h2 style={S.title}>What's your name?</h2>
            <p style={S.sub}>This is how you'll appear in {org.name}.</p>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 14 }}>
              <div>
                <label style={S.lbl}>First name</label>
                <input style={S.inp} type="text" placeholder="Sarah" value={firstName}
                  onChange={e => setFirstName(e.target.value)} autoFocus />
              </div>
              <div>
                <label style={S.lbl}>Last name</label>
                <input style={S.inp} type="text" placeholder="Kim" value={lastName}
                  onChange={e => setLastName(e.target.value)} />
              </div>
            </div>
            <button style={{ ...S.btn, opacity: !firstName.trim() ? 0.5 : 1 }}
              onClick={handleJoin} disabled={!firstName.trim() || submitting}>
              {submitting ? 'Joining...' : `Join ${org.name} →`}
            </button>
          </>
        )}

        {/* ── Step 5: Done ── */}
        {step === 5 && (
          <div style={{ textAlign: 'center', padding: '8px 0' }}>
            <div style={{ width: 56, height: 56, borderRadius: '50%', background: '#ECFDF5', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
              <svg width="24" height="24" viewBox="0 0 28 28" fill="none"><path d="M4 14l7 7L24 7" stroke="#059669" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
            </div>
            <h2 style={{ ...S.title, textAlign: 'center', marginBottom: 6 }}>You're in, {firstName}!</h2>
            <p style={{ fontSize: 13.5, color: '#64748B', marginBottom: 22 }}>
              You've joined <strong style={{ color: '#0D1F6E' }}>{org.name}</strong> as a {invite.role}.
         Your fundraising link is ready — share it to help {org.name} reach their goal.
            </p>
            <button style={S.btn} onClick={() => router.push(`/pay/${org.slug}`)}>
              View {org.name}'s page →
            </button>
          </div>
        )}

      </div>
    </div>
  )
}