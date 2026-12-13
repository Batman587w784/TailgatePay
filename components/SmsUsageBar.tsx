'use client'
// components/SmsUsageBar.tsx
// Light, informational SMS usage on the blast / reminders area: "X texts sent this
// month." No per-org cap, no scary messaging — there's only a high runaway backstop
// orgs basically never hit.

import { useState, useEffect } from 'react'

export function SmsUsageBar({ orgId }: { orgId: string }) {
  const [sent, setSent] = useState<number | null>(null)

  useEffect(() => {
    if (!orgId) return
    ;(async () => {
      try { const r = await fetch(`/api/sms/usage?org_id=${orgId}`); if (r.ok) { const j = await r.json(); setSent(Number(j.sent) || 0) } } catch { /* best-effort */ }
    })()
  }, [orgId])

  if (sent === null) return null

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#F8FAFF', border: '1px solid #E8ECF4', borderRadius: 10, padding: '9px 12px', marginBottom: 14 }}>
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#2B5CE6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>
      <span style={{ fontSize: 12.5, fontWeight: 600, color: '#475569' }}>
        <strong style={{ color: '#0D1F6E' }}>{sent.toLocaleString()}</strong> {sent === 1 ? 'text' : 'texts'} sent this month
      </span>
    </div>
  )
}
