'use client'
// app/dashboard/cards/page.tsx
// Simplified discount-card management. No auto-generation — Sean sets up each
// org's program on tailgatecards.com and pastes the live link in /admin.
// Three states: none → requested → active.

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { QRCodeCanvas } from 'qrcode.react'

export default function CardsPage() {
  const [org, setOrg] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [justRequested, setJustRequested] = useState(false)
  const [copied, setCopied] = useState(false)
  const [stats, setStats] = useState<{ cards_sold: number; active_cardholders: number; revenue: number } | null>(null)

  useEffect(() => { load() }, [])
  async function load() {
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { window.location.href = '/auth'; return }
    const { data: orgData } = await supabase.from('orgs').select('*').eq('owner_id', user.id).single()
    if (!orgData) { window.location.href = '/start'; return }
    setOrg(orgData)
    try { const r = await fetch(`/api/card-service/stats?org_id=${orgData.id}`); if (r.ok) setStats(await r.json()) } catch { /* best-effort */ }
    setLoading(false)
  }

  async function startFundraiser() {
    if (!org) return
    setBusy(true)
    const supabase = createClient()
    await supabase.from('orgs').update({ card_status: 'requested', card_requested_at: new Date().toISOString() }).eq('id', org.id)
    try { await fetch('/api/cards/request', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ org_id: org.id }) }) } catch { /* best-effort */ }
    setOrg({ ...org, card_status: 'requested' })
    setJustRequested(true)
    setBusy(false)
  }

  // One buy link per org. Prefer the new full link; fall back to the legacy slug.
  const buyUrl = org?.card_buy_link || (org?.card_buy_slug ? `https://tailgatecards.com/activate/o/${org.card_buy_slug}` : '')
  function copyLink() { if (!buyUrl) return; navigator.clipboard.writeText(buyUrl); setCopied(true); setTimeout(() => setCopied(false), 2000) }
  function share(platform: string) {
    const text = `Get a ${org?.name} discount card — support the team and save at local businesses!`
    const urls: Record<string, string> = {
      sms: `sms:?body=${encodeURIComponent(text + ' ' + buyUrl)}`,
      whatsapp: `https://wa.me/?text=${encodeURIComponent(text + ' ' + buyUrl)}`,
      facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(buyUrl)}`,
      messenger: `fb-messenger://share?link=${encodeURIComponent(buyUrl)}`,
    }
    if (urls[platform]) window.open(urls[platform], '_blank')
  }

  if (loading) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 280 }}>
      <div style={{ width: 30, height: 30, borderRadius: '50%', border: '3px solid #E2E8F0', borderTopColor: '#2B5CE6', animation: 'spin .7s linear infinite' }} />
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </div>
  )
  if (!org) return null

  const status = org.card_status || 'none'

  return (
    <div style={{ padding: '24px 16px 40px', maxWidth: 640, margin: '0 auto', fontFamily: "'DM Sans', system-ui, sans-serif" }}>
      <h1 style={{ fontSize: 22, fontWeight: 800, color: '#0D1F6E', marginBottom: 4 }}>Discount Cards</h1>
      <p style={{ fontSize: 13.5, color: '#64748B', marginBottom: 20 }}>Raise money with local discount cards — your org earns $12.50 per card.</p>

      {/* ── State: none ── */}
      {status === 'none' && (
        <div style={card}>
          <div style={{ fontSize: 17, fontWeight: 800, color: '#0D1F6E', marginBottom: 8 }}>Raise money with discount cards</div>
          <p style={{ fontSize: 14, color: '#64748B', lineHeight: 1.6, marginBottom: 16 }}>
            Members sell local discount cards. Your org earns <strong style={{ color: '#0D1F6E' }}>$12.50 per card</strong>. We set up your custom program and local deals for you.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 18 }}>
            {['$12.50 per card', 'We handle setup', 'Local business deals'].map(p => (
              <span key={p} style={{ fontSize: 12, fontWeight: 700, color: '#0D1F6E', background: '#F0F2F7', padding: '6px 12px', borderRadius: 999 }}>{p}</span>
            ))}
          </div>
          <button onClick={startFundraiser} disabled={busy} style={btnPrimary}>{busy ? 'Submitting…' : 'Start discount card fundraiser →'}</button>
        </div>
      )}

      {/* ── State: requested ── */}
      {status === 'requested' && (
        <div style={card}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <span style={{ width: 36, height: 36, borderRadius: '50%', background: justRequested ? '#ECFDF5' : '#FFFBEB', color: justRequested ? '#059669' : '#B45309', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" /></svg>
            </span>
            <div style={{ fontSize: 16, fontWeight: 800, color: '#0D1F6E' }}>Your card program is being set up</div>
          </div>
          <p style={{ fontSize: 14, color: '#64748B', lineHeight: 1.6 }}>
            {justRequested
              ? "Your request is in! We'll reach out within 24 hours to set up your program and get you your custom card link."
              : "We'll add your custom buy link here once it's ready — usually within 24 hours."}
          </p>
        </div>
      )}

      {/* ── State: active ── */}
      {status === 'active' && (
        <>
          <div style={{ ...card, marginBottom: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
              <span style={{ width: 36, height: 36, borderRadius: '50%', background: '#ECFDF5', color: '#059669', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
              </span>
              <div style={{ fontSize: 16, fontWeight: 800, color: '#0D1F6E' }}>Your discount card program is live!</div>
            </div>
            <p style={{ fontSize: 13.5, color: '#64748B', marginBottom: 14 }}>Share this with members to start selling. Your org earns <strong style={{ color: '#0D1F6E' }}>$12.50</strong> per card.</p>

            {buyUrl ? (
              <>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                  <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, padding: 10 }}>
                    <QRCodeCanvas value={buyUrl} size={132} />
                  </div>
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#64748B' }}>Scan to get your card</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#F0F4FF', border: '1px solid rgba(43,92,230,0.2)', borderRadius: 10, padding: '10px 10px 10px 13px', marginBottom: 10 }}>
                  <span style={{ flex: 1, minWidth: 0, fontSize: 12.5, fontWeight: 600, color: '#0D1F6E', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{buyUrl}</span>
                  <button onClick={copyLink} style={{ flexShrink: 0, background: copied ? '#059669' : '#0D1F6E', color: '#fff', border: 'none', borderRadius: 8, padding: '7px 13px', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>{copied ? 'Copied!' : 'Copy'}</button>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {[{ id: 'sms', label: 'SMS', bg: '#059669' }, { id: 'whatsapp', label: 'WhatsApp', bg: '#25D366' }, { id: 'facebook', label: 'Facebook', bg: '#1877F2' }, { id: 'messenger', label: 'Messenger', bg: '#0099FF' }].map(s => (
                    <button key={s.id} onClick={() => share(s.id)} style={{ flex: 1, padding: '10px 4px', borderRadius: 8, border: 'none', background: s.bg, color: '#fff', fontSize: 11.5, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>{s.label}</button>
                  ))}
                </div>
              </>
            ) : (
              <div style={{ fontSize: 13, color: '#B45309', background: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: 10, padding: '12px 14px' }}>Your link is being finalized — check back shortly.</div>
            )}
          </div>

          {/* Stats */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
            {[
              { label: 'Cards sold', value: String(stats?.cards_sold ?? org.cards_sold ?? 0) },
              { label: 'Raised', value: `$${Number(stats?.revenue || 0).toFixed(0)}` },
              { label: 'Your cut', value: `$${(((stats?.cards_sold ?? org.cards_sold) || 0) * 12.5).toFixed(0)}` },
            ].map(t => (
              <div key={t.label} style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, padding: 14 }}>
                <div style={{ fontSize: 10.5, fontWeight: 700, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.3px' }}>{t.label}</div>
                <div style={{ fontSize: 20, fontWeight: 800, color: '#0D1F6E', marginTop: 2 }}>{t.value}</div>
              </div>
            ))}
          </div>
          {(stats?.cards_sold ?? org.cards_sold ?? 0) === 0 && <div style={{ fontSize: 12.5, color: '#94A3B8', textAlign: 'center', marginTop: 12 }}>No sales yet — share your link to get started.</div>}
        </>
      )}

      <div style={{ background: '#EEF3FF', border: '1px solid #C7D7F5', borderRadius: 12, padding: 14, marginTop: 18 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: '#0D1F6E', marginBottom: 4 }}>How discount cards work</div>
        <p style={{ fontSize: 12.5, color: '#64748B', lineHeight: 1.55 }}>Supporters buy a card and show it at participating local businesses for discounts all year. Every card funds your org. We set up the local deals and your custom link for you.</p>
      </div>
    </div>
  )
}

const card: React.CSSProperties = { background: '#fff', border: '1px solid #E8ECF4', borderRadius: 14, padding: 20 }
const btnPrimary: React.CSSProperties = { width: '100%', minHeight: 50, padding: '14px', borderRadius: 12, border: 'none', background: '#0D1F6E', color: '#fff', fontSize: 15, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }
