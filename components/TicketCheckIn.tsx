'use client'
// components/TicketCheckIn.tsx — door check-in view for ticket pools.

import { useState, useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'
import { saveAs } from 'file-saver'

export function TicketCheckIn({ poolId, orgId, capacity }: { poolId: string; orgId: string; capacity?: number | null }) {
  const supabase = createClient()
  const [tickets, setTickets] = useState<any[]>([])
  const [q, setQ] = useState('')
  const [tab, setTab] = useState<'all' | 'valid' | 'used'>('all')
  const [busy, setBusy] = useState<string | null>(null)

  useEffect(() => {
    (async () => {
      const { data } = await supabase.from('tickets').select('*').eq('pool_id', poolId).order('ticket_number')
      setTickets(data || [])
    })()
  }, [poolId])

  async function act(t: any, undo = false) {
    setBusy(t.id)
    try {
      const res = await fetch('/api/tickets/check-in', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ticket_id: t.id, org_id: orgId, undo }) })
      const d = await res.json()
      if (res.ok) setTickets(ts => ts.map(x => x.id === t.id ? { ...x, status: d.status, checked_in_at: undo ? null : new Date().toISOString() } : x))
      else alert(d.error || 'Failed')
    } catch { alert('Failed') }
    setBusy(null)
  }

  function exportCSV() {
    const rows = tickets.map(t => [t.ticket_number, t.holder_name || '', t.holder_email || '', t.ticket_type || '', t.status].map(v => `"${String(v).replace(/"/g, '""')}"`).join(','))
    const csv = ['Ticket #,Name,Email,Type,Status', ...rows].join('\n')
    saveAs(new Blob([csv], { type: 'text/csv' }), 'attendees.csv')
  }

  const sold = tickets.length
  const checkedIn = tickets.filter(t => t.status === 'used').length
  const remaining = capacity ? Math.max(0, capacity - sold) : null
  const pct = sold > 0 ? Math.round((checkedIn / sold) * 100) : 0
  const ql = q.toLowerCase()
  const filtered = tickets.filter(t =>
    (tab === 'all' || t.status === (tab === 'used' ? 'used' : 'valid')) &&
    (!ql || `${t.ticket_number} ${t.holder_name || ''} ${t.holder_email || ''}`.toLowerCase().includes(ql))
  )

  const cell: React.CSSProperties = { padding: '10px 12px', fontSize: 13, color: '#0D1F6E' }

  return (
    <div>
      {/* Stats */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginBottom: 12 }}>
        {[
          { label: 'Tickets sold', value: sold },
          { label: 'Checked in', value: checkedIn },
          { label: 'Remaining', value: remaining != null ? remaining : '∞' },
        ].map(s => (
          <div key={s.label} style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 10, padding: '12px 14px' }}>
            <div style={{ fontSize: 11, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.4px', marginBottom: 4 }}>{s.label}</div>
            <div style={{ fontSize: 22, fontWeight: 800, color: '#0D1F6E' }}>{s.value}</div>
          </div>
        ))}
      </div>
      <div style={{ height: 8, background: '#F0F2F7', borderRadius: 4, overflow: 'hidden', marginBottom: 16 }}>
        <div style={{ height: '100%', width: `${pct}%`, background: 'linear-gradient(90deg,#0D1F6E,#2B5CE6)' }} />
      </div>

      {/* Controls */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search by name, email, or ticket number…" style={{ flex: 1, minWidth: 200, padding: '10px 12px', border: '1.5px solid #E2E8F0', borderRadius: 10, fontSize: 14, fontFamily: 'inherit', outline: 'none', color: '#0F172A' }} />
        <div style={{ display: 'flex', gap: 6 }}>
          {(['all', 'valid', 'used'] as const).map(f => (
            <button key={f} onClick={() => setTab(f)} style={{ padding: '8px 12px', borderRadius: 8, border: 'none', cursor: 'pointer', textTransform: 'capitalize', background: tab === f ? '#0D1F6E' : '#F0F2F7', color: tab === f ? '#fff' : '#64748B', fontSize: 12.5, fontWeight: 700, fontFamily: 'inherit' }}>{f}</button>
          ))}
        </div>
        <button onClick={exportCSV} style={{ padding: '8px 14px', borderRadius: 8, border: '1.5px solid #E2E8F0', background: '#fff', color: '#0D1F6E', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>Export</button>
      </div>

      {/* List */}
      <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, overflow: 'hidden' }}>
        {filtered.length === 0 ? (
          <div style={{ padding: 40, textAlign: 'center', color: '#94A3B8', fontSize: 13 }}>No tickets {q ? 'match your search' : 'yet'}.</div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid #F1F5F9' }}>
                {['Ticket #', 'Name', 'Type', 'Status', ''].map(h => (
                  <th key={h} style={{ padding: '10px 12px', fontSize: 11, fontWeight: 700, color: '#94A3B8', textAlign: 'left', textTransform: 'uppercase', letterSpacing: '0.4px' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map(t => {
                const used = t.status === 'used'
                return (
                  <tr key={t.id} style={{ borderBottom: '1px solid #F8FAFF', background: used ? '#FAFBFC' : '#fff' }}>
                    <td style={{ ...cell, fontFamily: 'monospace', fontWeight: 700 }}>{t.ticket_number}</td>
                    <td style={cell}>{t.holder_name || '—'}</td>
                    <td style={{ ...cell, color: '#64748B' }}>{t.ticket_type}</td>
                    <td style={cell}>
                      <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 8px', borderRadius: 5, background: used ? '#F1F5F9' : '#ECFDF5', color: used ? '#64748B' : '#059669' }}>{used ? 'Used' : 'Valid'}</span>
                      {used && t.checked_in_at && <span style={{ fontSize: 11, color: '#94A3B8', marginLeft: 8 }}>{new Date(t.checked_in_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span>}
                    </td>
                    <td style={{ ...cell, textAlign: 'right' }}>
                      {used ? (
                        <button onClick={() => act(t, true)} disabled={busy === t.id} style={{ fontSize: 12, fontWeight: 700, color: '#64748B', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}>Undo</button>
                      ) : (
                        <button onClick={() => act(t)} disabled={busy === t.id} style={{ fontSize: 12.5, fontWeight: 700, color: '#fff', background: '#059669', border: 'none', borderRadius: 7, padding: '6px 12px', cursor: 'pointer', fontFamily: 'inherit' }}>{busy === t.id ? '…' : 'Check In ✓'}</button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
