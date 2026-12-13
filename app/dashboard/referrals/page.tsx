'use client'
// app/dashboard/referrals/page.tsx
// Referral program — link, stats, referred orgs, how-it-works.

import { useState, useEffect } from 'react'
import { capture } from '@/lib/posthog'

interface RefRow { id: string; name: string; location: string; joined: string; cards: number; earned: number; status: string }
interface Stats { referral_token: string | null; orgs_referred: number; cards_sold: number; total_earned: number; referrals: RefRow[] }

const usd = (n: number) => `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

export default function ReferralsPage() {
  const [stats, setStats] = useState<Stats | null>(null)
  const [loading, setLoading] = useState(true)
  const [copied, setCopied] = useState(false)
  const [howOpen, setHowOpen] = useState(false)

  useEffect(() => {
    (async () => {
      try { const res = await fetch('/api/referrals'); if (res.ok) setStats(await res.json()) } catch {}
      setLoading(false)
    })()
  }, [])

  const link = stats?.referral_token ? `tailgatepay.com/ref/${stats.referral_token}` : ''
  const fullLink = link ? `https://${link}` : ''
  const copy = () => { if (!fullLink) return; navigator.clipboard.writeText(fullLink); setCopied(true); setTimeout(() => setCopied(false), 2000); capture('referral_link_copied') }
  const text = 'Join me on Tailgate — the free money + fundraising platform for community orgs.'
  const share = (p: string) => {
    const u: Record<string, string> = {
      sms: `sms:?body=${encodeURIComponent(text + ' ' + fullLink)}`,
      whatsapp: `https://wa.me/?text=${encodeURIComponent(text + ' ' + fullLink)}`,
      facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(fullLink)}`,
    }
    if (u[p]) window.open(u[p], '_blank')
  }

  const card: React.CSSProperties = { background: '#fff', border: '1px solid #E8ECF4', borderRadius: 16, padding: 20 }

  return (
    <div style={{ padding: '24px 28px', maxWidth: 820, margin: '0 auto', fontFamily: "'DM Sans', system-ui, sans-serif" }}>
      <h1 style={{ fontSize: 22, fontWeight: 800, color: '#0D1F6E', marginBottom: 4 }}>Referral Program</h1>
      <p style={{ fontSize: 13.5, color: '#64748B', marginBottom: 22, lineHeight: 1.5 }}>
        Earn 20% of everything orgs you refer sell — t-shirts, discount cards, and more — during their first 60 days, up to $5,000.
      </p>

      {/* Referral link */}
      <div style={{ ...card, marginBottom: 16 }}>
        <div style={{ fontSize: 13, fontWeight: 800, color: '#0D1F6E', marginBottom: 10 }}>Your referral link</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#F0F4FF', border: '1px solid rgba(43,92,230,0.2)', borderRadius: 999, padding: '6px 6px 6px 14px', marginBottom: 12 }}>
          <span style={{ fontSize: 13, fontWeight: 600, color: '#0D1F6E', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{link || '—'}</span>
          <button onClick={copy} style={{ flexShrink: 0, background: '#0D1F6E', color: '#fff', border: 'none', borderRadius: 999, padding: '8px 16px', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>{copied ? 'Copied!' : 'Copy link'}</button>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {[{ id: 'sms', label: 'SMS', bg: '#059669' }, { id: 'whatsapp', label: 'WhatsApp', bg: '#25D366' }, { id: 'facebook', label: 'Facebook', bg: '#1877F2' }].map(s => (
            <button key={s.id} onClick={() => share(s.id)} style={{ flex: 1, padding: '9px', borderRadius: 8, border: 'none', background: s.bg, color: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>{s.label}</button>
          ))}
          <button onClick={copy} style={{ flex: 1, padding: '9px', borderRadius: 8, border: '1.5px solid #E2E8F0', background: '#fff', color: '#0D1F6E', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>Copy</button>
        </div>
      </div>

      {/* Stats */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginBottom: 16 }}>
        {[
          { label: 'Orgs referred', value: String(stats?.orgs_referred ?? 0), color: '#0D1F6E' },
          { label: 'Sales credited', value: String(stats?.cards_sold ?? 0), color: '#2B5CE6' },
          { label: 'Total earned', value: usd(stats?.total_earned ?? 0), color: '#059669' },
        ].map(s => (
          <div key={s.label} style={card}>
            <div style={{ fontSize: 11, color: '#94A3B8', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.4px', marginBottom: 6 }}>{s.label}</div>
            <div style={{ fontSize: 24, fontWeight: 800, color: s.color }}>{s.value}</div>
          </div>
        ))}
      </div>

      {/* Referred orgs */}
      <div style={{ ...card, padding: 0, overflow: 'hidden', marginBottom: 16 }}>
        <div style={{ padding: '14px 18px', borderBottom: '1px solid #E8ECF4', fontSize: 14, fontWeight: 800, color: '#0D1F6E' }}>Referred orgs</div>
        {loading ? (
          <div style={{ padding: 40, textAlign: 'center', color: '#94A3B8', fontSize: 13 }}>Loading…</div>
        ) : !stats?.referrals?.length ? (
          <div style={{ padding: 40, textAlign: 'center', color: '#94A3B8', fontSize: 13.5 }}>No referrals yet — share your link to start earning</div>
        ) : (
          <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
          <table style={{ width: '100%', minWidth: 460, borderCollapse: 'collapse' }}>
            <thead><tr style={{ borderBottom: '1px solid #E8ECF4' }}>
              {['Org', 'Joined', 'Cards', 'Earnings', 'Status'].map(h => <th key={h} style={{ padding: '10px 16px', textAlign: 'left', fontSize: 11, fontWeight: 600, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.4px' }}>{h}</th>)}
            </tr></thead>
            <tbody>
              {stats.referrals.map(r => (
                <tr key={r.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                  <td style={{ padding: '12px 16px' }}><div style={{ fontSize: 13, fontWeight: 700, color: '#0D1F6E' }}>{r.name}</div>{r.location && <div style={{ fontSize: 11, color: '#94A3B8' }}>{r.location}</div>}</td>
                  <td style={{ padding: '12px 16px', fontSize: 12, color: '#64748B' }}>{r.joined ? new Date(r.joined).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—'}</td>
                  <td style={{ padding: '12px 16px', fontSize: 13, fontWeight: 700, color: '#0D1F6E' }}>{r.cards}</td>
                  <td style={{ padding: '12px 16px', fontSize: 13, fontWeight: 700, color: '#059669' }}>{usd(r.earned)}</td>
                  <td style={{ padding: '12px 16px' }}><span style={{ fontSize: 11, fontWeight: 700, padding: '3px 8px', borderRadius: 5, background: r.status === 'paid' ? '#ECFDF5' : r.status === 'pending' ? '#FFFBEB' : '#EEF1FC', color: r.status === 'paid' ? '#059669' : r.status === 'pending' ? '#B45309' : '#2B5CE6' }}>{r.status === 'active' ? 'Active' : r.status === 'paid' ? 'Paid' : 'Pending'}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}
      </div>

      {/* How it works */}
      <div style={card}>
        <button onClick={() => setHowOpen(o => !o)} style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', padding: 0 }}>
          <span style={{ fontSize: 14, fontWeight: 800, color: '#0D1F6E' }}>How it works</span>
          <span style={{ color: '#94A3B8', fontSize: 18, transform: howOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }}>⌄</span>
        </button>
        {howOpen && (
          <ol style={{ margin: '14px 0 0', paddingLeft: 18, color: '#64748B', fontSize: 13.5, lineHeight: 1.7 }}>
            <li>Share your link with other org leaders</li>
            <li>They sign up and start selling — merch, discount cards, and more</li>
            <li>You earn 20% of everything they sell in their first 60 days (up to $5,000)</li>
            <li>Earnings are credited to your Tailgate balance</li>
          </ol>
        )}
      </div>
    </div>
  )
}
