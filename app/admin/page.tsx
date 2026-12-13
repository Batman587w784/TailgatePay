'use client'
// app/admin/page.tsx
// Platform superadmin console (Sean): view + edit every organization.
// Access is enforced server-side in /api/admin/orgs (users.role = 'superadmin').

import { useState, useEffect } from 'react'
import { SMS_HEAVY_THRESHOLD, SMS_MONTHLY_BACKSTOP } from '@/lib/smsLimit'

interface OrgRow {
  id: string; name: string; slug: string; org_type: string; city: string; state_abbr: string
  is_active: boolean; fundraising_raised: number; fundraising_goal_amount: number | null
  stripe_connected: boolean; pools: number; members: number; collected: number; donated: number; created_at: string
  cards_enabled?: boolean; shop_enabled?: boolean
  card_buy_link?: string | null; card_buy_slug?: string | null; card_status?: string | null
  sms_sent_this_month?: number | null; sms_monthly_cap?: number | null
}

const usd = (n: number) => `$${(Number(n) || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}`

// The org's full discount-card buy link. Accepts a pasted URL with or without the protocol.
function normalizeLink(v: string): string {
  const s = (v || '').trim()
  if (!s) return ''
  if (/^https?:\/\//i.test(s)) return s
  return `https://${s.replace(/^\/+/, '')}`
}
// Legacy fallback so orgs activated under the old slug system still show a link.
function legacyLink(o: { card_buy_link?: string | null; card_buy_slug?: string | null }): string {
  return o.card_buy_link || (o.card_buy_slug ? `https://tailgatecards.com/activate/o/${o.card_buy_slug}` : '')
}

export default function AdminPage() {
  const [orgs, setOrgs] = useState<OrgRow[]>([])
  const [loading, setLoading] = useState(true)
  const [authorized, setAuthorized] = useState(true)
  const [editing, setEditing] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [goal, setGoal] = useState('')
  const [q, setQ] = useState('')
  const [spend, setSpend] = useState<{ twilio_est: number; total_est: number; blast_recipients: number; sms_count: number; email_count: number } | null>(null)
  const [tab, setTab] = useState<'orgs' | 'revenue' | 'transactions' | 'users' | 'cards' | 'sms'>('orgs')
  const [platform, setPlatform] = useState<any>(null)
  const [activeOnly, setActiveOnly] = useState(false)
  const [txnType, setTxnType] = useState('all')
  const [userQ, setUserQ] = useState('')
  const [cardRequests, setCardRequests] = useState<any[]>([])
  const [cardLink, setCardLink] = useState('')
  const [cardStatus, setCardStatus] = useState('none')

  useEffect(() => {
    (async () => {
      const res = await fetch('/api/admin/orgs')
      if (res.status === 403) { setAuthorized(false); setLoading(false); return }
      const data = await res.json()
      setOrgs(data.orgs || [])
      try { const sr = await fetch('/api/admin/spend-check'); if (sr.ok) setSpend(await sr.json()) } catch { /* ignore */ }
      try { const pr = await fetch('/api/admin/platform'); if (pr.ok) setPlatform(await pr.json()) } catch { /* ignore */ }
      try { const cr = await fetch('/api/admin/card-requests'); if (cr.ok) setCardRequests((await cr.json()).requests || []) } catch { /* ignore */ }
      setLoading(false)
    })()
  }, [])

  async function patch(id: string, fields: Record<string, any>) {
    setOrgs(prev => prev.map(o => o.id === id ? { ...o, ...fields } : o))
    await fetch('/api/admin/orgs', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, ...fields }) })
  }

  function startEdit(o: OrgRow) { setEditing(o.id); setName(o.name); setGoal(o.fundraising_goal_amount ? String(o.fundraising_goal_amount) : ''); setCardLink(legacyLink(o)); setCardStatus(o.card_status || 'none') }
  async function saveEdit(id: string) {
    const link = normalizeLink(cardLink) || null
    // Pasting a link auto-activates the program (the only way cards go live).
    const status = link && cardStatus !== 'active' ? 'active' : cardStatus
    await patch(id, { name, fundraising_goal_amount: goal ? Number(goal) : null, card_buy_link: link, card_status: status })
    setEditing(null)
  }

  if (loading) return <Center>Loading…</Center>
  if (!authorized) return <Center>You don&apos;t have access to this page.</Center>

  const filtered = orgs.filter(o => (!activeOnly || o.is_active) && (!q || o.name.toLowerCase().includes(q.toLowerCase()) || o.slug.toLowerCase().includes(q.toLowerCase())))
  function exportTxns() {
    const rows = (platform?.transactions || []).map((t: any) => [new Date(t.date).toLocaleString(), t.org_name, t.type, t.gross, t.fee, t.net].map(v => `"${String(v).replace(/"/g, '""')}"`).join(','))
    const csv = ['Date,Org,Type,Gross,Platform fee,Net to org', ...rows].join('\n')
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'platform_transactions.csv'; a.click()
  }
  const txns = (platform?.transactions || []).filter((t: any) => txnType === 'all' || t.type === txnType)
  const recentUsers = (platform?.users?.recent || []).filter((u: any) => !userQ || `${u.phone} ${u.email}`.toLowerCase().includes(userQ.toLowerCase()))
  const totalCollected = orgs.reduce((s, o) => s + (o.collected || 0), 0)
  const totalDonated = orgs.reduce((s, o) => s + (o.donated || 0), 0)

  return (
    <div style={{ minHeight: '100vh', background: '#F0F2F7', fontFamily: "'DM Sans', system-ui, sans-serif", padding: '28px 20px 60px' }}>
      <div style={{ maxWidth: 1000, margin: '0 auto' }}>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 6 }}>
          <h1 style={{ fontSize: 24, fontWeight: 800, color: '#0D1F6E' }}>Superadmin</h1>
          <span style={{ fontSize: 12, fontWeight: 700, color: '#7C3AED', background: '#F5F3FF', padding: '3px 10px', borderRadius: 6 }}>Platform</span>
        </div>
        <p style={{ fontSize: 13.5, color: '#64748B', marginBottom: 20 }}>{orgs.length} organizations · {usd(totalCollected)} collected · {usd(totalDonated)} donated</p>

        {/* Platform stats bar */}
        <div style={{ display: 'flex', gap: 28, flexWrap: 'wrap', background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, padding: 16, marginBottom: 18 }}>
          {[
            { k: 'Total orgs', v: String(orgs.length) },
            { k: 'Total users', v: platform ? String(platform.users.stats.total) : '—' },
            { k: 'Total raised', v: usd(totalCollected + totalDonated) },
            { k: 'Platform revenue', v: platform ? usd(platform.revenue.allTime) : '—' },
          ].map(s => (
            <div key={s.k}>
              <div style={{ fontSize: 11, color: '#94A3B8', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.3px' }}>{s.k}</div>
              <div style={{ fontSize: 20, fontWeight: 800, color: '#0D1F6E' }}>{s.v}</div>
            </div>
          ))}
        </div>

        {/* Tabs — horizontally scrollable so all five fit on a phone */}
        <div style={{ display: 'flex', gap: 6, marginBottom: 18, borderBottom: '1px solid #E8ECF4', overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
          {(['orgs', 'revenue', 'transactions', 'users', 'cards', 'sms'] as const).map(t => (
            <button key={t} onClick={() => setTab(t)} style={{ flexShrink: 0, padding: '9px 16px', border: 'none', background: 'none', borderBottom: tab === t ? '2px solid #2B5CE6' : '2px solid transparent', color: tab === t ? '#0D1F6E' : '#94A3B8', fontSize: 13.5, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', textTransform: 'capitalize', whiteSpace: 'nowrap' }}>{t === 'cards' ? `Card Requests${cardRequests.length ? ` (${cardRequests.length})` : ''}` : t === 'sms' ? `SMS Usage${orgs.filter(o => Number(o.sms_sent_this_month || 0) >= SMS_HEAVY_THRESHOLD).length ? ` (${orgs.filter(o => Number(o.sms_sent_this_month || 0) >= SMS_HEAVY_THRESHOLD).length})` : ''}` : t}</button>
          ))}
        </div>

        {tab === 'orgs' && (<>
        {spend && (
          <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, padding: 16, marginBottom: 20 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 10 }}>Platform spend (est. · 30 days)</div>
            <div style={{ display: 'flex', gap: 28, flexWrap: 'wrap' }}>
              {[
                { label: 'Twilio (SMS)', value: `$${spend.twilio_est.toFixed(2)}` },
                { label: 'Blast recipients', value: spend.blast_recipients.toLocaleString() },
                { label: 'Confirmation texts', value: spend.sms_count.toLocaleString() },
                { label: 'Emails (donations)', value: spend.email_count.toLocaleString() },
                { label: 'Total est.', value: `$${spend.total_est.toFixed(2)}` },
              ].map(s => (
                <div key={s.label}>
                  <div style={{ fontSize: 11, color: '#94A3B8', marginBottom: 2 }}>{s.label}</div>
                  <div style={{ fontSize: 18, fontWeight: 800, color: '#0D1F6E' }}>{s.value}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 18, flexWrap: 'wrap' }}>
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search orgs by name or slug…"
            style={{ flex: 1, minWidth: 220, maxWidth: 360, padding: '10px 14px', border: '1.5px solid #E2E8F0', borderRadius: 10, fontSize: 14, fontFamily: 'inherit', color: '#0F172A', background: '#fff', outline: 'none' }} />
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: '#64748B', cursor: 'pointer' }}>
            <input type="checkbox" checked={activeOnly} onChange={e => setActiveOnly(e.target.checked)} /> Active only
          </label>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {filtered.map(o => (
            <div key={o.id} style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, padding: '16px 18px' }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 3, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 16, fontWeight: 800, color: '#0D1F6E' }}>{o.name}</span>
                    <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 5, background: o.is_active ? '#ECFDF5' : '#FEF2F2', color: o.is_active ? '#059669' : '#DC2626' }}>{o.is_active ? 'Active' : 'Inactive'}</span>
                    <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 5, background: o.stripe_connected ? '#EEF1FC' : '#FFF7ED', color: o.stripe_connected ? '#2B5CE6' : '#B45309' }}>{o.stripe_connected ? 'Stripe ✓' : 'No Stripe'}</span>
                  </div>
                  <div style={{ fontSize: 12.5, color: '#94A3B8' }}>
                    /{o.slug} · {o.org_type || '—'}{o.city ? ` · ${o.city}, ${o.state_abbr}` : ''}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                  <a href={`/pay/${o.slug}`} target="_blank" style={{ fontSize: 12, fontWeight: 700, color: '#2B5CE6', textDecoration: 'none', padding: '6px 10px' }}>View →</a>
                  <button onClick={() => patch(o.id, { is_active: !o.is_active })} style={{ fontSize: 12, fontWeight: 700, color: '#64748B', background: '#F0F2F7', border: 'none', borderRadius: 7, padding: '6px 12px', cursor: 'pointer', fontFamily: 'inherit' }}>{o.is_active ? 'Deactivate' : 'Activate'}</button>
                  <button onClick={() => startEdit(o)} style={{ fontSize: 12, fontWeight: 700, color: '#0D1F6E', background: '#EEF1FC', border: 'none', borderRadius: 7, padding: '6px 12px', cursor: 'pointer', fontFamily: 'inherit' }}>Edit</button>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 20, marginTop: 12, flexWrap: 'wrap' }}>
                {[
                  { k: 'Pools', v: String(o.pools) },
                  { k: 'Members', v: String(o.members) },
                  { k: 'Pool collected', v: usd(o.collected) },
                  { k: 'Donated', v: usd(o.donated) },
                  { k: 'Goal', v: o.fundraising_goal_amount ? usd(o.fundraising_goal_amount) : '—' },
                  { k: 'Raised', v: usd(o.fundraising_raised) },
                  { k: 'Cards', v: o.cards_enabled ? 'On' : 'Off' },
                  { k: 'Shop', v: o.shop_enabled ? 'On' : 'Off' },
                  { k: 'SMS sent', v: `${Number(o.sms_sent_this_month || 0).toLocaleString()}${Number(o.sms_sent_this_month || 0) >= SMS_HEAVY_THRESHOLD ? ' · heavy' : ''}` },
                ].map(s => (
                  <div key={s.k}>
                    <div style={{ fontSize: 10.5, color: '#94A3B8', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.3px' }}>{s.k}</div>
                    <div style={{ fontSize: 14, fontWeight: 800, color: '#0D1F6E' }}>{s.v}</div>
                  </div>
                ))}
              </div>

              {editing === o.id && (
                <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid #F1F5F9', display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                  <div>
                    <label style={lbl}>Org name</label>
                    <input value={name} onChange={e => setName(e.target.value)} style={inp} />
                  </div>
                  <div>
                    <label style={lbl}>Goal ($)</label>
                    <input value={goal} inputMode="numeric" onChange={e => setGoal(e.target.value.replace(/[^0-9]/g, ''))} style={{ ...inp, width: 120 }} />
                  </div>
                  <div>
                    <label style={lbl}>Card buy link</label>
                    <input value={cardLink} onChange={e => setCardLink(e.target.value)} placeholder="paste full tailgatecards.com link" style={{ ...inp, width: 260 }} />
                  </div>
                  <div>
                    <label style={lbl}>Card status</label>
                    <select value={cardStatus} onChange={e => setCardStatus(e.target.value)} style={{ ...inp, width: 130 }}>
                      {['none', 'requested', 'active'].map(s => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </div>
                  <button onClick={() => saveEdit(o.id)} style={{ padding: '10px 18px', borderRadius: 9, border: 'none', background: '#0D1F6E', color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>Save</button>
                  <button onClick={() => setEditing(null)} style={{ padding: '10px 14px', borderRadius: 9, border: 'none', background: 'none', color: '#94A3B8', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>Cancel</button>
                </div>
              )}
            </div>
          ))}
        </div>
        </>)}

        {tab === 'revenue' && platform && <RevenueTab platform={platform} />}
        {tab === 'transactions' && platform && <TransactionsTab txns={txns} txnType={txnType} setTxnType={setTxnType} onExport={exportTxns} />}
        {tab === 'users' && platform && <UsersTab users={recentUsers} stats={platform.users.stats} userQ={userQ} setUserQ={setUserQ} />}
        {tab === 'cards' && <CardRequestsTab requests={cardRequests} onActivated={(id: string) => setCardRequests(r => r.filter((x: any) => x.id !== id))} />}
        {tab === 'sms' && <SmsUsageTab orgs={orgs} />}
      </div>
    </div>
  )
}

function SmsUsageTab({ orgs }: { orgs: OrgRow[] }) {
  // Heaviest senders first so Sean can spot who to watch before they near the backstop.
  const ranked = [...orgs]
    .map(o => ({ ...o, sent: Number(o.sms_sent_this_month || 0) }))
    .sort((a, b) => b.sent - a.sent)
  const senders = ranked.filter(o => o.sent > 0)

  return (
    <div>
      <div style={{ fontSize: 14, fontWeight: 800, color: '#0D1F6E', marginBottom: 4 }}>SMS usage this month</div>
      <div style={{ fontSize: 12.5, color: '#64748B', marginBottom: 12 }}>Sorted by texts sent. “Heavy” = over {SMS_HEAVY_THRESHOLD.toLocaleString()}/mo (runaway backstop is {SMS_MONTHLY_BACKSTOP.toLocaleString()}). Outreach is manual.</div>
      {senders.length === 0 ? (
        <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, padding: 24, textAlign: 'center', fontSize: 13.5, color: '#94A3B8' }}>No texts sent this month yet.</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {senders.map(o => {
            const heavy = o.sent >= SMS_HEAVY_THRESHOLD
            const pct = Math.min(100, Math.round((o.sent / SMS_MONTHLY_BACKSTOP) * 100))
            return (
              <div key={o.id} style={{ background: '#fff', border: `1px solid ${heavy ? '#FCD9B6' : '#E8ECF4'}`, borderRadius: 12, padding: '12px 14px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 8 }}>
                  <span style={{ fontSize: 14, fontWeight: 800, color: '#0D1F6E', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{o.name}</span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                    {heavy && <span style={{ fontSize: 10.5, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.4px', color: '#B45309', background: '#FFF7ED', padding: '2px 8px', borderRadius: 6 }}>Heavy</span>}
                    <span style={{ fontSize: 14, fontWeight: 800, color: heavy ? '#B45309' : '#0D1F6E' }}>{o.sent.toLocaleString()}</span>
                  </span>
                </div>
                <div style={{ height: 6, background: '#F0F2F7', borderRadius: 999, overflow: 'hidden' }}>
                  <div style={{ height: '100%', width: `${pct}%`, background: heavy ? '#B45309' : '#2B5CE6', borderRadius: 999 }} />
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

const tdS: React.CSSProperties = { padding: '10px 12px', fontSize: 13, color: '#0D1F6E' }

function CardRequestsTab({ requests, onActivated }: { requests: any[]; onActivated: (id: string) => void }) {
  const [links, setLinks] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<string | null>(null)
  async function activate(r: any) {
    const link = normalizeLink(links[r.id] || '')
    if (!link) return
    setBusy(r.id)
    const res = await fetch('/api/admin/card-requests', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ request_id: r.id, org_id: r.org_id, card_buy_link: link }) })
    setBusy(null)
    if (res.ok) onActivated(r.id)
    else alert('Could not activate')
  }
  if (requests.length === 0) return <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, padding: 40, textAlign: 'center', color: '#94A3B8', fontSize: 14 }}>No open card requests.</div>
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {requests.map(r => (
        <div key={r.id} style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, padding: '16px 18px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontSize: 15, fontWeight: 800, color: '#0D1F6E' }}>{r.org_name || 'Org'}</div>
              <div style={{ fontSize: 12.5, color: '#94A3B8' }}>{[r.contact_email, r.contact_phone, r.area].filter(Boolean).join(' · ') || 'No contact info'} · {new Date(r.created_at).toLocaleDateString()}</div>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input value={links[r.id] || ''} onChange={e => setLinks(s => ({ ...s, [r.id]: e.target.value }))} placeholder="paste full tailgatecards.com link" style={{ ...inp, width: 240 }} />
              <button onClick={() => activate(r)} disabled={busy === r.id || !normalizeLink(links[r.id] || '')} style={{ padding: '9px 16px', borderRadius: 9, border: 'none', background: '#0D1F6E', color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', opacity: normalizeLink(links[r.id] || '') ? 1 : 0.5 }}>{busy === r.id ? 'Activating…' : 'Activate'}</button>
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}

function RevenueTab({ platform }: { platform: any }) {
  const r = platform.revenue
  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 12, marginBottom: 20 }}>
        {[{ k: 'All time', v: usd(r.allTime) }, { k: 'This month', v: usd(r.thisMonth) }, { k: 'This week', v: usd(r.thisWeek) }, { k: 'Avg / txn', v: usd(r.avg) }].map(s => (
          <div key={s.k} style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, padding: 16 }}>
            <div style={{ fontSize: 11, color: '#94A3B8', fontWeight: 600, textTransform: 'uppercase' }}>{s.k}</div>
            <div style={{ fontSize: 22, fontWeight: 800, color: '#0D1F6E' }}>{s.v}</div>
          </div>
        ))}
      </div>
      <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, padding: 16, marginBottom: 16 }}>
        <div style={{ fontSize: 14, fontWeight: 800, color: '#0D1F6E', marginBottom: 12 }}>Revenue by type</div>
        {r.byType.length === 0 ? <div style={{ fontSize: 13, color: '#94A3B8' }}>No revenue recorded yet.</div> : r.byType.map((t: any) => (
          <div key={t.type} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid #F1F5F9' }}>
            <span style={{ fontSize: 13.5, fontWeight: 700, color: '#0D1F6E', textTransform: 'capitalize', width: 100 }}>{t.type}</span>
            <span style={{ fontSize: 12.5, color: '#64748B', flex: 1 }}>{t.count} txns</span>
            <span style={{ fontSize: 13, fontWeight: 700, color: '#0D1F6E', width: 90, textAlign: 'right' }}>{usd(t.total)}</span>
            <span style={{ fontSize: 12, color: '#94A3B8', width: 50, textAlign: 'right' }}>{t.pct}%</span>
          </div>
        ))}
      </div>
      <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, padding: 16 }}>
        <div style={{ fontSize: 14, fontWeight: 800, color: '#0D1F6E', marginBottom: 12 }}>Top orgs by revenue</div>
        {r.topOrgs.length === 0 ? <div style={{ fontSize: 13, color: '#94A3B8' }}>No revenue recorded yet.</div> : r.topOrgs.map((o: any, i: number) => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid #F1F5F9' }}>
            <span style={{ fontSize: 13.5, color: '#0D1F6E' }}><span style={{ color: '#2B5CE6', fontWeight: 800, marginRight: 8 }}>{i + 1}</span>{o.name}</span>
            <span style={{ fontSize: 13, fontWeight: 700, color: '#64748B' }}>{usd(o.revenue)} · {o.count} txns</span>
          </div>
        ))}
      </div>
    </>
  )
}

function TransactionsTab({ txns, txnType, setTxnType, onExport }: any) {
  return (
    <>
      <div style={{ display: 'flex', gap: 10, marginBottom: 14, alignItems: 'center' }}>
        <select value={txnType} onChange={e => setTxnType(e.target.value)} style={{ padding: '9px 12px', border: '1.5px solid #E2E8F0', borderRadius: 9, fontSize: 13.5, fontFamily: 'inherit', color: '#0F172A', background: '#fff' }}>
          {['all', 'pool', 'shop', 'ticket', 'donation'].map(t => <option key={t} value={t}>{t === 'all' ? 'All types' : t}</option>)}
        </select>
        <button onClick={onExport} style={{ padding: '9px 16px', borderRadius: 9, border: '1.5px solid #E2E8F0', background: '#fff', color: '#0D1F6E', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>Export CSV</button>
      </div>
      <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
        {txns.length === 0 ? <div style={{ padding: 40, textAlign: 'center', color: '#94A3B8', fontSize: 13 }}>No transactions yet.</div> : (
          <table style={{ width: '100%', minWidth: 560, borderCollapse: 'collapse' }}>
            <thead><tr style={{ borderBottom: '1px solid #F1F5F9' }}>{['Date', 'Org', 'Type', 'Gross', 'Fee', 'Net'].map(h => <th key={h} style={{ padding: '10px 12px', fontSize: 11, fontWeight: 700, color: '#94A3B8', textAlign: 'left', textTransform: 'uppercase' }}>{h}</th>)}</tr></thead>
            <tbody>{txns.map((t: any, i: number) => (
              <tr key={i} style={{ borderBottom: '1px solid #F8FAFF' }}>
                <td style={tdS}>{new Date(t.date).toLocaleDateString()}</td>
                <td style={tdS}>{t.org_name}</td>
                <td style={{ ...tdS, textTransform: 'capitalize' }}>{t.type}</td>
                <td style={tdS}>{usd(t.gross)}</td>
                <td style={{ ...tdS, color: '#059669', fontWeight: 700 }}>{usd(t.fee)}</td>
                <td style={tdS}>{usd(t.net)}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>
    </>
  )
}

function UsersTab({ users, stats, userQ, setUserQ }: any) {
  const [promoted, setPromoted] = useState<string[]>([])
  async function makeSuper(id: string) {
    await fetch('/api/admin/platform', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user_id: id }) })
    setPromoted(p => [...p, id])
  }
  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 12, marginBottom: 16 }}>
        {[{ k: 'Total users', v: stats.total }, { k: 'Total orgs', v: stats.totalOrgs }, { k: 'New this week', v: stats.newWeek }, { k: 'New this month', v: stats.newMonth }].map(s => (
          <div key={s.k} style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, padding: 16 }}>
            <div style={{ fontSize: 11, color: '#94A3B8', fontWeight: 600, textTransform: 'uppercase' }}>{s.k}</div>
            <div style={{ fontSize: 22, fontWeight: 800, color: '#0D1F6E' }}>{s.v}</div>
          </div>
        ))}
      </div>
      <input value={userQ} onChange={e => setUserQ(e.target.value)} placeholder="Search by phone or email…" style={{ width: '100%', maxWidth: 360, padding: '10px 14px', border: '1.5px solid #E2E8F0', borderRadius: 10, fontSize: 14, fontFamily: 'inherit', color: '#0F172A', background: '#fff', outline: 'none', marginBottom: 16 }} />
      <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
        <table style={{ width: '100%', minWidth: 720, borderCollapse: 'collapse' }}>
          <thead><tr style={{ borderBottom: '1px solid #F1F5F9' }}>{['Name', 'Phone', 'Email', 'Org', 'Role', 'Joined', ''].map(h => <th key={h} style={{ padding: '10px 12px', fontSize: 11, fontWeight: 700, color: '#94A3B8', textAlign: 'left', textTransform: 'uppercase' }}>{h}</th>)}</tr></thead>
          <tbody>{users.map((u: any) => {
            const isSuper = u.role === 'superadmin' || promoted.includes(u.id)
            return (
              <tr key={u.id} style={{ borderBottom: '1px solid #F8FAFF' }}>
                <td style={tdS}>{u.name}</td>
                <td style={{ ...tdS, color: '#64748B' }}>{u.phone}</td>
                <td style={{ ...tdS, color: '#64748B' }}>{u.email}</td>
                <td style={{ ...tdS, color: '#64748B' }}>{u.org || '—'}</td>
                <td style={tdS}><span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 5, background: isSuper ? '#F5F3FF' : '#F0F2F7', color: isSuper ? '#7C3AED' : '#64748B' }}>{isSuper ? 'superadmin' : u.role}</span></td>
                <td style={{ ...tdS, color: '#94A3B8' }}>{new Date(u.created_at).toLocaleDateString()}</td>
                <td style={{ ...tdS, textAlign: 'right' }}>{!isSuper && <button onClick={() => makeSuper(u.id)} style={{ fontSize: 11.5, fontWeight: 700, color: '#7C3AED', background: '#F5F3FF', border: 'none', borderRadius: 6, padding: '5px 10px', cursor: 'pointer', fontFamily: 'inherit' }}>Make superadmin</button>}</td>
              </tr>
            )
          })}</tbody>
        </table>
      </div>
    </>
  )
}

function Center({ children }: { children: React.ReactNode }) {
  return <div style={{ minHeight: '100vh', background: '#F0F2F7', fontFamily: "'DM Sans', system-ui, sans-serif", display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#64748B', fontSize: 15, fontWeight: 600 }}>{children}</div>
}

const lbl: React.CSSProperties = { display: 'block', fontSize: 11.5, fontWeight: 600, color: '#0D1F6E', marginBottom: 5 }
const inp: React.CSSProperties = { width: 220, padding: '9px 12px', border: '1.5px solid #E2E8F0', borderRadius: 9, fontSize: 14, fontFamily: 'inherit', color: '#0F172A', background: '#fff', outline: 'none' }
