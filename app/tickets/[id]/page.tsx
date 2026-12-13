'use client'
// app/tickets/[id]/page.tsx — public ticket page (no login). Shows the QR for the door.

import { useEffect, useState, use } from 'react'
import { QRCodeCanvas } from 'qrcode.react'

const STATUS: Record<string, { label: string; bg: string; color: string }> = {
  valid: { label: 'Valid', bg: '#ECFDF5', color: '#059669' },
  used: { label: 'Used', bg: '#F1F5F9', color: '#64748B' },
  refunded: { label: 'Refunded', bg: '#FEF2F2', color: '#DC2626' },
}

export default function TicketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [walletMsg, setWalletMsg] = useState('')

  useEffect(() => {
    (async () => {
      try { const r = await fetch(`/api/tickets/${id}`); if (r.ok) setData(await r.json()) } catch { /* ignore */ }
      setLoading(false)
    })()
  }, [id])

  async function addToWallet() {
    try {
      const r = await fetch(`/api/tickets/${id}/apple-wallet`)
      if (r.status === 503) { setWalletMsg('Apple Wallet coming soon'); setTimeout(() => setWalletMsg(''), 2500); return }
      if (r.ok) { const blob = await r.blob(); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = `${data?.ticket?.ticket_number || 'ticket'}.pkpass`; a.click() }
    } catch { setWalletMsg('Apple Wallet coming soon'); setTimeout(() => setWalletMsg(''), 2500) }
  }

  if (loading) return <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#F0F2F7', fontFamily: "'DM Sans', system-ui, sans-serif", color: '#94A3B8' }}>Loading…</div>
  if (!data?.ticket) return <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#F0F2F7', fontFamily: "'DM Sans', system-ui, sans-serif", color: '#0D1F6E', fontWeight: 700 }}>Ticket not found</div>

  const { ticket, event, org } = data
  const st = STATUS[ticket.status] || STATUS.valid
  const when = event.event_date ? new Date(event.event_date).toLocaleString(undefined, { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''

  return (
    <div style={{ minHeight: '100vh', background: '#F0F2F7', fontFamily: "'DM Sans', system-ui, sans-serif", padding: '24px 16px' }}>
      <div style={{ maxWidth: 420, margin: '0 auto', background: '#fff', borderRadius: 18, overflow: 'hidden', border: '1px solid #E8ECF4' }}>
        <div style={{ background: '#0D1F6E', padding: '16px 20px', display: 'flex', alignItems: 'center', gap: 10 }}>
          {org.logo_url
            ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={org.logo_url} alt={org.name} style={{ width: 32, height: 32, borderRadius: '50%', objectFit: 'cover' }} />
            : <div style={{ width: 32, height: 32, borderRadius: '50%', background: 'rgba(255,255,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontWeight: 800 }}>{(org.name || 'T')[0]}</div>}
          <div style={{ color: '#fff', fontWeight: 800, fontSize: 15 }}>{org.name}</div>
        </div>

        <div style={{ padding: '24px 20px', textAlign: 'center' }}>
          <span style={{ display: 'inline-block', fontSize: 11, fontWeight: 800, padding: '3px 10px', borderRadius: 6, background: st.bg, color: st.color, marginBottom: 14 }}>{st.label}</span>
          <div style={{ fontSize: 20, fontWeight: 800, color: '#0D1F6E', marginBottom: 4 }}>{event.name}</div>
          {when && <div style={{ fontSize: 13.5, color: '#475569' }}>{when}</div>}
          {event.event_location && <div style={{ fontSize: 12.5, color: '#94A3B8', marginBottom: 6 }}>{event.event_location}</div>}

          <div style={{ height: 1, background: '#E8ECF4', margin: '16px 0' }} />
          <div style={{ fontSize: 13, fontFamily: 'monospace', fontWeight: 700, color: '#0D1F6E' }}>Ticket #{ticket.ticket_number}</div>
          <div style={{ fontSize: 13, color: '#64748B', marginBottom: 16 }}>{ticket.holder_name || ''} · {ticket.ticket_type}</div>

          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 10 }}>
            <QRCodeCanvas value={ticket.qr_code_data} size={200} level="H" fgColor="#0D1F6E" />
          </div>
          <div style={{ fontSize: 13, color: '#94A3B8', fontStyle: 'italic', marginBottom: 14 }}>Show this at the door</div>
          {walletMsg && <div style={{ fontSize: 12.5, color: '#2B5CE6', marginBottom: 10 }}>{walletMsg}</div>}
          <button onClick={addToWallet} style={{ background: '#0D1F6E', color: '#fff', border: 'none', borderRadius: 10, padding: '11px 18px', fontSize: 13.5, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>Add to Apple Wallet</button>
        </div>
      </div>
      <div style={{ textAlign: 'center', marginTop: 16, fontSize: 12, color: '#94A3B8' }}>Powered by <strong style={{ color: '#0D1F6E' }}>Tailgate</strong></div>
    </div>
  )
}
