'use client'
// app/dashboard/member/page.tsx — the member's own dashboard (payments, share link, events).

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { useDashboard } from '@/lib/dashboard-context'
import { nativeShare, shareMessages } from '@/lib/share'

const usd = (n: number) => `$${(Number(n) || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

export default function MemberPage() {
  const supabase = createClient()
  const { org, member, userId, userEmail } = useDashboard()

  const [payments, setPayments] = useState<any[]>([])
  const [events, setEvents] = useState<any[]>([])
  const [stats, setStats] = useState({ raised: 0, supporters: 0 })
  const [leaders, setLeaders] = useState<{ name: string; amt: number; isMe: boolean }[]>([])
  const [copied, setCopied] = useState(false)

  const token = member?.distributor_link_token || ''
  const slug = org?.slug || ''
  const firstName = (member?.name || '').split(' ')[0] || 'there'
  const shareUrl = `tailgatepay.com/${slug}/support?d=${token}`

  useEffect(() => {
    if (!org?.id) return
    ;(async () => {
      const { data: poolsRows } = await supabase.from('tailgate_pools').select('id, name, slug').eq('org_id', org.id)
      const byId: Record<string, any> = Object.fromEntries((poolsRows || []).map(p => [p.id, p]))
      // Prefer linked user_id; fall back to email for payments made before the account existed.
      let contribs: any[] = []
      if (userId) {
        const { data } = await supabase.from('pool_contributors').select('pool_id, amount_due, amount_paid, status').eq('user_id', userId)
        contribs = data || []
      }
      if (contribs.length === 0) {
        const email = userEmail || member?.email
        if (email) {
          const { data } = await supabase.from('pool_contributors').select('pool_id, amount_due, amount_paid, status').eq('email', email)
          contribs = data || []
        }
      }
      setPayments(contribs.map(c => ({ ...c, pool: byId[c.pool_id] })).filter(c => c.pool))

      const { data: evs } = await supabase.from('tailgate_pools').select('id, name, slug, event_date').eq('org_id', org.id).eq('type', 'ticket').eq('is_active', true).gt('event_date', new Date().toISOString()).order('event_date')
      setEvents(evs || [])

      if (token) {
        const { data: donos } = await supabase.from('donations').select('amount, donor_email').eq('distributor_token', token)
        setStats({ raised: (donos || []).reduce((s, d) => s + (Number(d.amount) || 0), 0), supporters: new Set((donos || []).map(d => d.donor_email)).size })
      }

      const { data: allDonos } = await supabase.from('donations').select('amount, distributor_token').eq('org_id', org.id).not('distributor_token', 'is', null)
      const byTok: Record<string, number> = {}
      for (const d of allDonos || []) { byTok[d.distributor_token] = (byTok[d.distributor_token] || 0) + (Number(d.amount) || 0) }
      const { data: mems } = await supabase.from('org_members').select('name, distributor_link_token').eq('org_id', org.id)
      const tokName: Record<string, string> = Object.fromEntries((mems || []).map(m => [m.distributor_link_token, m.name]))
      const ranked = Object.entries(byTok).map(([tok, amt]) => ({ name: tokName[tok] || 'Member', amt, isMe: tok === token })).sort((a, b) => b.amt - a.amt)
      setLeaders(ranked.slice(0, 3))
    })()
  }, [org?.id, token])

  function copy() { navigator.clipboard.writeText(`https://${shareUrl}`); setCopied(true); setTimeout(() => setCopied(false), 2000) }

  if (!org) return <div style={{ padding: 60, textAlign: 'center', color: '#94A3B8', fontFamily: "'DM Sans', system-ui, sans-serif" }}>Loading…</div>

  const card: React.CSSProperties = { background: '#fff', border: '1px solid #E8ECF4', borderRadius: 16, padding: 20, marginBottom: 16 }
  const sectionTitle: React.CSSProperties = { fontSize: 15, fontWeight: 800, color: '#0D1F6E', marginBottom: 12 }
  const shareText = `Support ${org.name}!`

  return (
    <div style={{ padding: '24px 28px', maxWidth: 720, margin: '0 auto', fontFamily: "'DM Sans', system-ui, sans-serif" }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
        {org.logo_url
          ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={org.logo_url} alt={org.name} style={{ width: 44, height: 44, borderRadius: '50%', objectFit: 'cover' }} />
          : <div style={{ width: 44, height: 44, borderRadius: '50%', background: '#0D1F6E', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 18 }}>{org.name?.charAt(0)}</div>}
        <div>
          <div style={{ fontSize: 20, fontWeight: 800, color: '#0D1F6E' }}>Welcome back, {firstName}</div>
          <Link href={`/${slug}/pay`} style={{ fontSize: 13, fontWeight: 600, color: '#2B5CE6', textDecoration: 'none' }}>{org.name} →</Link>
        </div>
      </div>

      {/* My payments */}
      <div id="payments" style={card}>
        <div style={sectionTitle}>My payments</div>
        {payments.length === 0 ? (
          <div style={{ fontSize: 13.5, color: '#94A3B8' }}>No payments due right now.</div>
        ) : payments.map((p, i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 0', borderBottom: i < payments.length - 1 ? '1px solid #F1F5F9' : 'none' }}>
            <div>
              <div style={{ fontSize: 14, fontWeight: 700, color: '#0D1F6E' }}>{p.pool.name}</div>
              <div style={{ fontSize: 12, color: '#64748B' }}>{p.status === 'paid' ? `Paid ${usd(p.amount_paid)}` : `Due ${usd(p.amount_due)}`}</div>
            </div>
            {p.status === 'paid'
              ? <span style={{ fontSize: 11, fontWeight: 700, padding: '4px 10px', borderRadius: 6, background: '#ECFDF5', color: '#059669' }}>Paid</span>
              : <Link href={`/${slug}/pay/${p.pool.slug || p.pool.id}`} style={{ fontSize: 12.5, fontWeight: 700, color: '#fff', background: '#0D1F6E', padding: '8px 14px', borderRadius: 8, textDecoration: 'none' }}>Pay →</Link>}
          </div>
        ))}
      </div>

      {/* My share link */}
      <div id="share" style={card}>
        <div style={sectionTitle}>Help {org.name} fundraise</div>
        {token ? (
          <>
            {/* One-tap share — native/OS sheet when available, else copies the link */}
            <button onClick={async () => { if (!await nativeShare({ url: `https://${shareUrl}`, text: shareMessages.distributor(org.name), title: org.name })) copy() }} style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, background: '#2B5CE6', color: '#fff', border: 'none', borderRadius: 10, padding: '12px', fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', marginBottom: 10 }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><line x1="8.59" y1="13.51" x2="15.42" y2="17.49" /><line x1="15.41" y1="6.51" x2="8.59" y2="10.49" /></svg>
              Share my link
            </button>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#F0F4FF', border: '1px solid rgba(43,92,230,0.2)', borderRadius: 10, padding: '8px 8px 8px 12px', marginBottom: 10 }}>
              <span style={{ flex: 1, fontSize: 12.5, fontWeight: 600, color: '#0D1F6E', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{shareUrl}</span>
              <button onClick={copy} style={{ flexShrink: 0, background: '#0D1F6E', color: '#fff', border: 'none', borderRadius: 8, padding: '7px 12px', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>{copied ? 'Copied!' : 'Copy link'}</button>
            </div>
            <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
              <a href={`sms:?body=${encodeURIComponent(shareText + ' https://' + shareUrl)}`} style={{ flex: 1, textAlign: 'center', background: '#059669', color: '#fff', borderRadius: 8, padding: '8px', fontSize: 12, fontWeight: 700, textDecoration: 'none' }}>SMS</a>
              <a href={`https://wa.me/?text=${encodeURIComponent(shareText + ' https://' + shareUrl)}`} target="_blank" style={{ flex: 1, textAlign: 'center', background: '#25D366', color: '#fff', borderRadius: 8, padding: '8px', fontSize: 12, fontWeight: 700, textDecoration: 'none' }}>WhatsApp</a>
              <button onClick={copy} style={{ flex: 1, background: '#0D1F6E', color: '#fff', border: 'none', borderRadius: 8, padding: '8px', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>Copy</button>
            </div>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#059669' }}>{usd(stats.raised)} raised via your link · {stats.supporters} supporter{stats.supporters === 1 ? '' : 's'}</div>
          </>
        ) : (
          <div style={{ fontSize: 13.5, color: '#94A3B8' }}>Your share link activates once your membership is approved.</div>
        )}
      </div>

      {/* Upcoming events */}
      {events.length > 0 && (
        <div style={card}>
          <div style={sectionTitle}>Upcoming events</div>
          {events.map((e, i) => (
            <div key={e.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 0', borderBottom: i < events.length - 1 ? '1px solid #F1F5F9' : 'none' }}>
              <div>
                <div style={{ fontSize: 14, fontWeight: 700, color: '#0D1F6E' }}>{e.name}</div>
                {e.event_date && <div style={{ fontSize: 12, color: '#64748B' }}>{new Date(e.event_date).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</div>}
              </div>
              <Link href={`/${slug}/pay/${e.slug || e.id}`} style={{ fontSize: 12.5, fontWeight: 700, color: '#fff', background: '#0D1F6E', padding: '8px 14px', borderRadius: 8, textDecoration: 'none' }}>Get tickets →</Link>
            </div>
          ))}
        </div>
      )}

      {/* Leaderboard teaser */}
      {leaders.length > 0 && (
        <div style={card}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
            <div style={sectionTitle}>Top fundraisers</div>
            <span style={{ fontSize: 12, fontWeight: 600, color: '#CBD5E1' }}>Full leaderboard →</span>
          </div>
          {leaders.map((l, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 0', borderBottom: i < leaders.length - 1 ? '1px solid #F1F5F9' : 'none' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ width: 22, height: 22, borderRadius: '50%', background: l.isMe ? '#0D1F6E' : '#EEF1FC', color: l.isMe ? '#fff' : '#2B5CE6', fontSize: 11, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{i + 1}</span>
                <span style={{ fontSize: 13.5, fontWeight: l.isMe ? 800 : 600, color: '#0D1F6E' }}>{l.name}{l.isMe ? ' (you)' : ''}</span>
              </div>
              <span style={{ fontSize: 13, fontWeight: 700, color: '#64748B' }}>{usd(l.amt)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
