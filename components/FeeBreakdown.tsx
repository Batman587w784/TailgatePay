'use client'
// components/FeeBreakdown.tsx
// Transparent processing-fee breakdown. Stripe's Payment Element handles method
// selection natively, so there's no toggle here — we show the card rate by default
// and a passive note that bank transfer is cheaper.
// Card: 2.9% + 30c · Bank (ACH): 0.8% capped at $5. Pools carry ZERO platform fee —
// pure pass-through, so Tailgate receives $0 from these fees.

export type PayMethod = 'card' | 'us_bank_account'

export function FeeBreakdown({ amount }: { amount: number }) {
  if (!amount || amount <= 0) return null

  const cents        = Math.round(amount * 100)
  const cardFee      = Math.round(cents * 0.029 + 30)
  const totalCharged = cents + cardFee   // payer covers the processing fee (MODEL A)
  const usd = (c: number) => `$${(c / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

  const row = (k: string, v: string, opts: { bold?: boolean; green?: boolean } = {}) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', padding: '3px 0' }}>
      <span style={{ color: '#64748B', fontWeight: opts.bold ? 700 : 500 }}>{k}</span>
      <span style={{ fontWeight: opts.bold ? 800 : 700, color: opts.green ? '#059669' : '#0D1F6E' }}>{v}</span>
    </div>
  )

  return (
    <div style={{ background: '#F8FAFF', border: '1px solid #E8ECF4', borderRadius: 8, padding: '10px 12px', marginBottom: 10, fontSize: 12.5 }}>
      {row('Amount', usd(cents))}
      {row('Card processing fee', usd(cardFee))}
      {row('Total charged', usd(totalCharged), { bold: true })}
      {row('Org receives', usd(cents), { green: true })}

      <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px dashed #E2E8F0', fontSize: 11.5, color: '#64748B', lineHeight: 1.4 }}>
        Choosing bank transfer lowers the fee to 0.8% (max $5).
      </div>

      <div style={{ marginTop: 6, fontSize: 11, color: '#94A3B8' }}>Tailgate receives $0 from these fees</div>
    </div>
  )
}
