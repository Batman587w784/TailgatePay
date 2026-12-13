'use client'
// app/dashboard/settings/page.tsx

import { useState, useEffect, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

interface Org {
  id: string
  name: string
  slug: string
  stripe_account_id: string | null
  logo_url: string | null
  fundraising_goal_amount: number | null
  fundraising_enabled: boolean
}

export default function SettingsPage() {
  return (
    <Suspense fallback={
      <div className="flex items-center justify-center h-64">
        <div className="animate-pulse text-slate-400">Loading...</div>
      </div>
    }>
      <SettingsPageInner />
    </Suspense>
  )
}

function SettingsPageInner() {
  const supabase    = createClient()
  const router      = useRouter()
  const searchParams = useSearchParams()
  const stripeParam = searchParams.get('stripe')

  const [org, setOrg]           = useState<Org | null>(null)
  const [loading, setLoading]   = useState(true)
  const [connecting, setConnecting] = useState(false)
  const [saved, setSaved]       = useState(false)
  const [orgName, setOrgName]   = useState('')
  const [slug, setSlug]         = useState('')
  const [logoUrl, setLogoUrl]   = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState('')
  const [denied, setDenied] = useState(false)
  const [ownerName, setOwnerName] = useState('your org owner')
  // Owner contact info (from signup) — editable
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [contactSaved, setContactSaved] = useState(false)
  const [emailMsg, setEmailMsg] = useState('')

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) { router.push('/start'); return }
      // Settings is owner-only — invited org_admins are bounced to the dashboard.
      const sres = await fetch('/api/session')
      const { session } = await sres.json().catch(() => ({ session: null }))
      if (!session) { router.push('/start'); return }
      if (!session.isOwner) {
        setDenied(true)
        const { data: ownerRow } = await supabase.from('users').select('first_name, last_name').eq('id', session.org?.owner_id).maybeSingle()
        const nm = [ownerRow?.first_name, ownerRow?.last_name].filter(Boolean).join(' ')
        if (nm) setOwnerName(nm)
        setLoading(false)
        return
      }
      const data = session.org
      if (data) { setOrg(data); setOrgName(data.name); setSlug(data.slug); setLogoUrl(data.logo_url) }
      // Owner contact info (the details entered at signup).
      const { data: profile } = await supabase.from('users').select('first_name, last_name, phone, email').eq('id', user.id).maybeSingle()
      setFirstName(profile?.first_name || '')
      setLastName(profile?.last_name || '')
      setPhone(profile?.phone || '')
      setEmail(profile?.email || user.email || '')
      setLoading(false)
    }
    load()
  }, [])

  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file || !org) return
    setUploadError('')
    setUploading(true)
    try {
      // Server-side upload (service role) — avoids Storage RLS issues
      const fd = new FormData()
      fd.append('file', file)
      fd.append('kind', 'logo')
      const res = await fetch('/api/upload', { method: 'POST', body: fd })
      const data = await res.json()
      if (!res.ok || !data.url) throw new Error(data.error || 'Upload failed')
      setLogoUrl(`${data.url}?t=${Date.now()}`)
    } catch (err: any) {
      console.error('Logo upload failed:', err)
      setUploadError(err.message ? `Upload failed: ${err.message}` : "Couldn't upload — please try again or contact support@tailgatepay.com")
    } finally {
      setUploading(false)
    }
  }

  async function connectStripe() {
    if (!org) return
    setConnecting(true)
    const res  = await fetch('/api/stripe/connect', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ orgId: org.id }),
    })
    const data = await res.json()
    if (data.url) {
      window.location.href = data.url
    } else {
      alert('Error connecting Stripe: ' + data.error)
      setConnecting(false)
    }
  }

  async function saveProfile() {
    if (!org) return
    // Slug is intentionally NOT editable here — only the org name.
    const { error } = await supabase.from('orgs').update({ name: orgName }).eq('id', org.id)
    if (!error) { setSaved(true); setTimeout(() => setSaved(false), 2000) }
  }

  async function saveContact() {
    setEmailMsg('')
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    await supabase.from('users').update({ first_name: firstName, last_name: lastName, phone }).eq('id', user.id)
    // Email change goes through Supabase's confirmation flow (verify the new address).
    if (email && email.trim().toLowerCase() !== (user.email || '').toLowerCase()) {
      const { error } = await supabase.auth.updateUser({ email: email.trim() })
      if (error) setEmailMsg(error.message)
      else { setEmailMsg('Check your new inbox to confirm the email change.'); await supabase.from('users').update({ email: email.trim().toLowerCase() }).eq('id', user.id) }
    }
    setContactSaved(true); setTimeout(() => setContactSaved(false), 2000)
  }

  const stripeConnected = !!org?.stripe_account_id

  if (loading) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 300 }}>
      <div style={{ width: 32, height: 32, borderRadius: '50%', border: '3px solid #E2E8F0', borderTopColor: '#2B5CE6', animation: 'spin .7s linear infinite' }} />
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </div>
  )

  // Non-owners: show only an access banner, no settings form.
  if (denied) return (
    <div style={{ padding: '28px', maxWidth: 600, fontFamily: "'DM Sans', system-ui, sans-serif" }}>
      <div style={{ background: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: 12, padding: 16, display: 'flex', gap: 12, alignItems: 'flex-start' }}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#B45309" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, marginTop: 1 }}><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0110 0v4" /></svg>
        <div>
          <div style={{ fontSize: 15, fontWeight: 800, color: '#B45309' }}>Only the org owner can manage settings</div>
          <div style={{ fontSize: 13.5, color: '#92400E', marginTop: 4 }}>Contact {ownerName} to make changes to your organization.</div>
        </div>
      </div>
    </div>
  )

  return (
    <div style={{ padding: '28px', maxWidth: 600, fontFamily: "'DM Sans', system-ui, sans-serif" }}>
      <h1 style={{ fontSize: 22, fontWeight: 800, color: '#0D1F6E', marginBottom: 4 }}>Settings</h1>
      <p style={{ fontSize: 13.5, color: '#64748B', marginBottom: 28 }}>Manage your org profile and connected accounts.</p>

      {/* Stripe success banner */}
      {stripeParam === 'success' && (
        <div style={{ background: '#ECFDF5', border: '1px solid #A7F3D0', borderRadius: 10, padding: '14px 16px', marginBottom: 20, display: 'flex', alignItems: 'center', gap: 10 }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#059669" strokeWidth="2.5" strokeLinecap="round"><path d="M22 11.08V12a10 10 0 11-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
          <div>
            <div style={{ fontSize: 13.5, fontWeight: 700, color: '#059669' }}>Stripe connected!</div>
            <div style={{ fontSize: 12.5, color: '#065F46', marginTop: 2 }}>You can now collect payments through your pools.</div>
          </div>
        </div>
      )}

      {/* ── Stripe Connect ── */}
      <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, padding: '20px', marginBottom: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 800, color: '#0D1F6E', marginBottom: 3 }}>Payment account</div>
            <div style={{ fontSize: 13, color: '#64748B' }}>Connect your bank to receive payments from pools directly.</div>
          </div>
          {/* Stripe logo */}
          <div style={{ background: '#635BFF', borderRadius: 7, padding: '5px 10px', fontSize: 13, fontWeight: 800, color: '#fff', letterSpacing: '-0.3px' }}>stripe</div>
        </div>

        {stripeConnected ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 10, height: 10, borderRadius: '50%', background: '#059669', flexShrink: 0 }} />
            <span style={{ fontSize: 13.5, fontWeight: 600, color: '#059669' }}>Connected</span>
            <span style={{ fontSize: 12, color: '#94A3B8', marginLeft: 4 }}>{org?.stripe_account_id}</span>
            <button
              onClick={connectStripe}
              style={{ marginLeft: 'auto', padding: '6px 14px', borderRadius: 7, border: '1px solid #E2E8F0', background: '#fff', color: '#64748B', fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>
              Manage in Stripe →
            </button>
          </div>
        ) : (
          <>
            <div style={{ background: '#FFF7ED', border: '1px solid #FED7AA', borderRadius: 8, padding: '10px 14px', marginBottom: 14, fontSize: 13, color: '#92400E' }}>
              <strong>Required to collect payments.</strong> Without this, members will see an error when they try to pay into your pools.
            </div>
            <button
              onClick={connectStripe}
              disabled={connecting}
              style={{
                display: 'flex', alignItems: 'center', gap: 8,
                width: '100%', padding: '12px', borderRadius: 9, border: 'none',
                background: connecting ? '#CBD5E1' : '#635BFF',
                color: '#fff', fontSize: 14, fontWeight: 700,
                cursor: connecting ? 'not-allowed' : 'pointer', fontFamily: 'inherit',
                justifyContent: 'center',
              }}>
              {connecting ? 'Redirecting to Stripe...' : 'Connect your bank with Stripe →'}
            </button>
            <p style={{ fontSize: 11.5, color: '#94A3B8', marginTop: 8, textAlign: 'center' }}>
              Powered by Stripe Connect. Takes 5 minutes. No monthly fees.
            </p>
          </>
        )}
      </div>

      {/* ── Org Logo ── */}
      <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, padding: '20px', marginBottom: 16 }}>
        <div style={{ fontSize: 15, fontWeight: 800, color: '#0D1F6E', marginBottom: 4 }}>Org logo</div>
        <div style={{ fontSize: 13, color: '#64748B', marginBottom: 16 }}>Shown in your sidebar, public page, and receipts. PNG, JPG, or WebP.</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          {logoUrl ? (
            <img src={logoUrl} alt="Org logo" style={{ width: 64, height: 64, borderRadius: '50%', objectFit: 'cover', border: '2px solid #E8ECF4', flexShrink: 0 }} />
          ) : (
            <div style={{ width: 64, height: 64, borderRadius: '50%', background: '#0D1F6E', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 26, fontWeight: 800, flexShrink: 0 }}>
              {(org?.name || 'T').charAt(0).toUpperCase()}
            </div>
          )}
          <div>
            <label style={{
              display: 'inline-block', padding: '9px 16px', borderRadius: 9,
              border: '1.5px solid #E2E8F0', background: '#fff', color: '#0D1F6E',
              fontSize: 13, fontWeight: 700, cursor: uploading ? 'not-allowed' : 'pointer',
            }}>
              {uploading ? 'Uploading…' : logoUrl ? 'Replace logo' : 'Upload logo'}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleLogoUpload}
                disabled={uploading}
                style={{ display: 'none' }}
              />
            </label>
            {uploadError && <div style={{ fontSize: 12, color: '#DC2626', marginTop: 6 }}>{uploadError}</div>}
          </div>
        </div>
      </div>

      {/* ── Org Profile ── */}
      <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, padding: '20px', marginBottom: 16 }}>
        <div style={{ fontSize: 15, fontWeight: 800, color: '#0D1F6E', marginBottom: 16 }}>Org profile</div>

        <div style={{ marginBottom: 14 }}>
          <label style={lbl}>Organization name</label>
          <input style={inp} value={orgName} onChange={e => setOrgName(e.target.value)} />
        </div>

        <div style={{ marginBottom: 18 }}>
          <label style={lbl}>Public URL slug</label>
          <div style={{ display: 'flex', alignItems: 'center', border: '1.5px solid #E2E8F0', borderRadius: 9, overflow: 'hidden', background: '#F8FAFF' }}>
            <span style={{ padding: '10px 12px', color: '#94A3B8', fontSize: 13, borderRight: '1px solid #E2E8F0', whiteSpace: 'nowrap' as const }}>
              tailgatepay.com/pay/
            </span>
            <span style={{ flex: 1, padding: '10px 12px', fontSize: 13, color: '#64748B', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' as const }}>{slug}</span>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: 12, flexShrink: 0 }}><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0110 0v4" /></svg>
          </div>
          <div style={{ fontSize: 11.5, color: '#94A3B8', marginTop: 6 }}>Your public URL is locked. Contact support@tailgatepay.com to change it.</div>
        </div>

        <button onClick={saveProfile} style={{
          padding: '10px 20px', borderRadius: 9, border: 'none',
          background: saved ? '#059669' : '#0D1F6E',
          color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit',
        }}>
          {saved ? '✓ Saved' : 'Save changes'}
        </button>
      </div>

      {/* ── Contact info (from signup) ── */}
      <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, padding: '20px', marginBottom: 16 }}>
        <div style={{ fontSize: 15, fontWeight: 800, color: '#0D1F6E', marginBottom: 4 }}>Your contact info</div>
        <div style={{ fontSize: 13, color: '#64748B', marginBottom: 16 }}>The details you entered at signup. We use these to reach you about your org.</div>

        <div style={{ display: 'flex', gap: 12, marginBottom: 14 }}>
          <div style={{ flex: 1 }}>
            <label style={lbl}>First name</label>
            <input style={inp} value={firstName} onChange={e => setFirstName(e.target.value)} />
          </div>
          <div style={{ flex: 1 }}>
            <label style={lbl}>Last name</label>
            <input style={inp} value={lastName} onChange={e => setLastName(e.target.value)} />
          </div>
        </div>

        <div style={{ marginBottom: 14 }}>
          <label style={lbl}>Phone</label>
          <input style={inp} type="tel" inputMode="tel" placeholder="(555) 555-5555" value={phone} onChange={e => setPhone(e.target.value)} />
        </div>

        <div style={{ marginBottom: 8 }}>
          <label style={lbl}>Email</label>
          <input style={inp} type="email" placeholder="you@example.com" value={email} onChange={e => setEmail(e.target.value)} />
          <div style={{ fontSize: 11.5, color: '#94A3B8', marginTop: 6 }}>Changing your email sends a confirmation link to the new address.</div>
        </div>

        {emailMsg && <div style={{ fontSize: 12.5, color: emailMsg.startsWith('Check') ? '#059669' : '#DC2626', marginBottom: 12 }}>{emailMsg}</div>}

        <button onClick={saveContact} style={{
          marginTop: 8, padding: '10px 20px', borderRadius: 9, border: 'none',
          background: contactSaved ? '#059669' : '#0D1F6E',
          color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit',
        }}>
          {contactSaved ? '✓ Saved' : 'Save contact info'}
        </button>
      </div>

      {/* ── Public page link ── */}
      <div style={{ background: '#F8FAFF', border: '1px solid #E8ECF4', borderRadius: 12, padding: '16px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div>
          <div style={{ fontSize: 13, fontWeight: 700, color: '#0D1F6E', marginBottom: 2 }}>Your public page</div>
          <div style={{ fontSize: 12.5, color: '#64748B' }}>tailgatepay.com/pay/{org?.slug}</div>
        </div>
        <a href={`/pay/${org?.slug}`} target="_blank" style={{ padding: '7px 14px', borderRadius: 8, border: '1px solid #E2E8F0', background: '#fff', color: '#0D1F6E', fontSize: 12.5, fontWeight: 700, textDecoration: 'none' }}>
          Open →
        </a>
      </div>

    </div>
  )
}

const lbl: React.CSSProperties = { display: 'block', fontSize: 12.5, fontWeight: 600, color: '#0D1F6E', marginBottom: 6 }
const inp: React.CSSProperties = { width: '100%', padding: '10px 12px', border: '1.5px solid #E2E8F0', borderRadius: 9, fontSize: 14, fontFamily: 'inherit', color: '#0F172A', background: '#fff', outline: 'none' }