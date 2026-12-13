'use client'
// components/InlineCheckoutForm.tsx
// Inline pool checkout using Stripe's embedded Payment Element — no redirect.
//   <PoolCheckout> = lifecycle wrapper. Step 1 collects name/email, THEN creates the
//                    PaymentIntent (so the card vaults to a per-email Customer and a
//                    logged-in supporter sees their saved cards for one-click re-pay).
//   <InlineCheckoutForm> = the Payment Element step (must live inside <Elements>).

import { useState, useEffect } from 'react'
import { loadStripe, Appearance } from '@stripe/stripe-js'
import { Elements, PaymentElement, useStripe, useElements } from '@stripe/react-stripe-js'
import confetti from 'canvas-confetti'
import { QRCodeCanvas } from 'qrcode.react'
import { saveAs } from 'file-saver'
import { FeeBreakdown } from './FeeBreakdown'
import { createClient } from '@/lib/supabase/client'
import { capture } from '@/lib/posthog'

export const stripePromise = loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY!)

// Match the Tailgate design system
export const appearance: Appearance = {
  theme: 'stripe',
  variables: {
    colorPrimary:    '#2B5CE6',
    colorBackground: '#ffffff',
    colorText:       '#0D1F6E',
    colorDanger:     '#DC2626',
    fontFamily:      'DM Sans, system-ui, sans-serif',
    borderRadius:    '8px',
  },
}

const usd = (n: number) => `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

const inp: React.CSSProperties = {
  width: '100%', padding: '12px 14px', border: '1.5px solid #E2E8F0', borderRadius: 10,
  fontSize: 16, fontFamily: 'inherit', outline: 'none', marginBottom: 8, boxSizing: 'border-box',
  color: '#0F172A', background: '#fff', // 16px prevents iOS zoom; dark-on-white stays readable
}

interface PoolLike {
  id: string
  name: string
  amount_per_person: number | null
}

// ── Payment step (inside <Elements>) — name/email already collected ─────────────
function InlineCheckoutForm({ poolId, amount, name, email, phone, onSuccess, onBack, ticket, formResponses, message }: {
  poolId: string
  amount: number
  name: string
  email: string
  phone?: string
  onSuccess: (name: string, tickets?: any[], ref?: string) => void
  onBack: () => void
  ticket?: { type: string; quantity: number }
  formResponses?: any
  message?: string
}) {
  const stripe   = useStripe()
  const elements = useElements()
  const [error, setError]   = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    if (!stripe || !elements) return

    setSubmitting(true)
    const result = await stripe.confirmPayment({
      elements,
      confirmParams: {
        return_url: window.location.href,
        payment_method_data: { billing_details: { name, email } },
      },
      redirect: 'if_required', // only redirects for 3D Secure — otherwise stays on page
    })

    if (result.error) {
      setError(result.error.message || 'Payment failed. Please try again.')
      setSubmitting(false)
      return
    }

    if (result.paymentIntent && result.paymentIntent.status === 'succeeded') {
      // Record the contribution (idempotent; the webhook is the backup).
      let issued: any[] | undefined
      try {
        const res = await fetch('/api/pools/contribute', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            pool_id: poolId,
            name,
            email,
            ...(phone ? { phone } : {}),
            stripe_payment_intent_id: result.paymentIntent.id,
            amount_paid: amount,
            ...(ticket ? { ticket_type: ticket.type, quantity: ticket.quantity } : {}),
            ...(formResponses ? { form_responses: formResponses } : {}),
            ...(message ? { message } : {}),
          }),
        })
        const data = await res.json().catch(() => ({}))
        issued = data.tickets
      } catch { /* webhook will reconcile */ }
      onSuccess(name, issued, result.paymentIntent.id)
    } else {
      setError('Payment is processing — you’ll get a confirmation shortly.')
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <FeeBreakdown amount={amount} />

      <div style={{ margin: '4px 0 12px' }}>
        <PaymentElement options={{ layout: 'tabs' }} />
      </div>

      {error && <div style={{ color: '#DC2626', fontSize: 12.5, marginBottom: 10 }}>{error}</div>}

      <button type="submit" disabled={!stripe || submitting} style={{
        width: '100%', minHeight: 52, padding: '14px', borderRadius: 12, border: 'none',
        background: submitting ? '#94A3B8' : '#0D1F6E', color: '#fff',
        fontSize: 15, fontWeight: 800, cursor: submitting ? 'wait' : 'pointer', fontFamily: 'inherit',
      }}>
        {submitting ? 'Processing…' : `Pay ${usd(amount + Math.round(amount * 100 * 0.029 + 30) / 100)} →`}
      </button>
      <button type="button" onClick={onBack} style={{
        width: '100%', marginTop: 8, padding: '8px', background: 'none', border: 'none',
        color: '#94A3B8', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
      }}>
        Back
      </button>
    </form>
  )
}

// ── Lifecycle wrapper ──────────────────────────────────────────────
export function PoolCheckout({ pool, orgName, orgSlug, onClose, onPaid, cardsEnabled, acceptCash, collectMessage, collectPhone, ticket, concession }: {
  pool: PoolLike
  orgName: string
  orgSlug: string
  onClose: () => void
  onPaid?: (amount: number) => void
  cardsEnabled?: boolean
  acceptCash?: boolean
  collectMessage?: boolean
  collectPhone?: boolean
  ticket?: { type: string; unitPrice: number; quantity: number; eventDate?: string | null; eventLocation?: string | null }
  concession?: { items: { name: string; price: number; quantity: number }[]; total: number }
}) {
  const amount = concession ? concession.total : (ticket ? ticket.unitPrice * ticket.quantity : (pool.amount_per_person != null ? Number(pool.amount_per_person) : 0))
  const supabase = createClient()

  // Itemized order lines — shown on the success receipt (proof for a cashier).
  const orderLines: { label: string; qty: number; unit: number }[] =
    concession ? concession.items.map(i => ({ label: i.name, qty: i.quantity, unit: i.price }))
    : ticket   ? [{ label: ticket.type, qty: ticket.quantity, unit: ticket.unitPrice }]
    : [{ label: pool.name, qty: 1, unit: amount }]

  const [step, setStep] = useState<'details' | 'pay'>('details')
  const [name, setName]   = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [clientSecret, setClientSecret] = useState<string | null>(null)
  const [custSessionSecret, setCustSessionSecret] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)
  const [cashSubmitting, setCashSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [paidName, setPaidName] = useState<string | null>(null)
  const [paidMode, setPaidMode] = useState<'card' | 'cash'>('card')
  const [confRef, setConfRef] = useState('')
  const [confTime, setConfTime] = useState('')
  const [copied, setCopied] = useState(false)
  const [tickets, setTickets] = useState<any[] | null>(null)
  const [walletMsg, setWalletMsg] = useState('')
  const [message, setMessage] = useState('')

  // Prefill a logged-in supporter's email so their saved cards (matched to that
  // verified email) show up for one-click re-pay.
  useEffect(() => {
    ;(async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (user?.email) setEmail(prev => prev || user.email!)
    })()
  }, [])

  async function startIntent(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    if (!name.trim())  { setError('Please enter your name'); return }
    if (collectPhone && !phone.trim()) { setError('Please enter your phone number'); return }
    if (!collectPhone && !email.trim()) { setError('Please enter your email'); return }
    setStarting(true)
    try {
      // Pass the supporter's login token (if any) so the server can safely enable
      // one-click re-pay with their saved cards (only when the verified email matches).
      const { data: { session } } = await supabase.auth.getSession()
      const headers: Record<string, string> = { 'Content-Type': 'application/json' }
      if (session?.access_token) headers.Authorization = `Bearer ${session.access_token}`
      const res = await fetch('/api/stripe/checkout', {
        method: 'POST',
        headers,
        body: JSON.stringify({ pool_id: pool.id, amount, method: 'card', contributorName: name, contributorEmail: email, contributorPhone: phone, ...(ticket ? { type: 'ticket', ticket_type: ticket.type, quantity: ticket.quantity } : {}) }),
      })
      const data = await res.json()
      if (!res.ok || !data.clientSecret) throw new Error(data.error || 'Could not start checkout')
      setClientSecret(data.clientSecret)
      setCustSessionSecret(data.customerSessionClientSecret || null)
      setStep('pay')
    } catch (e: any) {
      setError(e.message || 'Could not start checkout')
    } finally {
      setStarting(false)
    }
  }

  function handleSuccess(n: string, t?: any[], ref?: string) {
    setPaidName(n)
    setPaidMode('card')
    setConfRef(ref ? `#${ref.slice(-6).toUpperCase()}` : '')
    setConfTime(new Date().toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))
    if (t) setTickets(t)
    onPaid?.(amount)
    capture('payment_completed', { method: 'card', amount, ticket: !!ticket })
    try { confetti({ particleCount: 130, spread: 75, origin: { y: 0.6 } }) } catch {}
  }

  // Cash: no Stripe. Log the order, then show the yellow "show the cashier" receipt.
  async function payCash() {
    setError('')
    if (!name.trim()) { setError('Please enter your name'); return }
    if (collectPhone && !phone.trim()) { setError('Please enter your phone number'); return }
    setCashSubmitting(true)
    try {
      const res = await fetch('/api/pools/contribute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pool_id: pool.id, name, email: email || null, phone: phone || null, amount_paid: amount, payment_method: 'cash', confirmed: false,
          ...(ticket ? { ticket_type: ticket.type, quantity: ticket.quantity, form_responses: { ticket_type: ticket.type, quantity: ticket.quantity } } : {}),
          ...(concession ? { form_responses: { cart: concession.items, total: concession.total } } : {}),
          ...(message.trim() ? { message: message.trim() } : {}),
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Could not record cash order')
      setPaidName(name)
      setPaidMode('cash')
      setConfRef(`#C${Math.abs(Date.now()).toString(36).slice(-5).toUpperCase()}`)
      setConfTime(new Date().toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))
      // Cash is unconfirmed until the cashier collects it — no optimistic collected bump.
      capture('payment_completed', { method: 'cash', amount, ticket: !!ticket })
    } catch (e: any) {
      setError(e.message || 'Could not record cash order')
    } finally {
      setCashSubmitting(false)
    }
  }

  const shareUrl = `https://tailgatepay.com/go/${pool.id}`

  // Ticket success state (card only — cash tickets aren't issued until a cashier confirms)
  if (paidName && ticket && paidMode === 'card') {
    const t = tickets?.[0]
    const addToWallet = async () => {
      if (!t) return
      try {
        const r = await fetch(`/api/tickets/${t.id}/apple-wallet`)
        if (r.status === 503) { setWalletMsg('Apple Wallet coming soon'); setTimeout(() => setWalletMsg(''), 2500); return }
        if (r.ok) { const blob = await r.blob(); saveAs(blob, `${t.ticket_number}.pkpass`) }
      } catch { setWalletMsg('Apple Wallet coming soon'); setTimeout(() => setWalletMsg(''), 2500) }
    }
    const saveQR = () => {
      const canvas = document.querySelector('#tg-ticket-qr canvas') as HTMLCanvasElement | null
      canvas?.toBlob(blob => { if (blob) saveAs(blob, `${t?.ticket_number || 'ticket'}.png`) })
    }
    const shareTicket = () => {
      const url = t ? `https://tailgatepay.com/tickets/${t.id}` : shareUrl
      navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000)
    }
    return (
      <div style={{ background: '#fff', borderRadius: 12, padding: '24px 18px', textAlign: 'center' }}>
        <div style={{ width: 64, height: 64, borderRadius: '50%', background: '#EEF1FC', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 14px' }}>
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="#0D1F6E" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M3 7a2 2 0 012-2h14a2 2 0 012 2v3a2 2 0 000 4v3a2 2 0 01-2 2H5a2 2 0 01-2-2v-3a2 2 0 000-4z" /><line x1="13" y1="5" x2="13" y2="19" strokeDasharray="2 2" /></svg>
        </div>
        <div style={{ fontSize: 22, fontWeight: 800, color: '#059669', marginBottom: 12 }}>Your ticket is confirmed!</div>
        <div style={{ background: '#F0F2F7', borderRadius: 12, padding: 14, textAlign: 'left', marginBottom: 14 }}>
          <div style={{ fontSize: 15, fontWeight: 800, color: '#0D1F6E' }}>{pool.name}</div>
          {ticket.eventDate && <div style={{ fontSize: 13, color: '#475569', marginTop: 2 }}>{new Date(ticket.eventDate).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</div>}
          {ticket.eventLocation && <div style={{ fontSize: 12.5, color: '#94A3B8' }}>{ticket.eventLocation}</div>}
        </div>
        {t && (
          <>
            <div style={{ fontSize: 13, fontFamily: 'monospace', color: '#0D1F6E', fontWeight: 700 }}>Ticket #{t.ticket_number}</div>
            <div style={{ fontSize: 13, color: '#64748B', marginBottom: 14 }}>{paidName} · {t.ticket_type}</div>
            <div id="tg-ticket-qr" style={{ display: 'flex', justifyContent: 'center', marginBottom: 8 }}>
              <QRCodeCanvas value={t.qr_code_data} size={200} level="H" />
            </div>
          </>
        )}
        <div style={{ fontSize: 13, color: '#94A3B8', fontStyle: 'italic', marginBottom: 4 }}>Show this QR code at the door</div>
        <div style={{ fontSize: 12, color: '#CBD5E1', marginBottom: 14 }}>Confirmation sent to {email}</div>
        {tickets && tickets.length > 1 && <div style={{ fontSize: 12, color: '#64748B', marginBottom: 10 }}>+{tickets.length - 1} more ticket(s) emailed to you.</div>}
        {walletMsg && <div style={{ fontSize: 12.5, color: '#2B5CE6', marginBottom: 10 }}>{walletMsg}</div>}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
          <button onClick={saveQR} style={{ background: '#0D1F6E', color: '#fff', border: 'none', borderRadius: 10, padding: '10px 14px', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>Save QR Code</button>
          <button onClick={addToWallet} style={{ background: '#fff', color: '#0D1F6E', border: '1.5px solid #E2E8F0', borderRadius: 10, padding: '10px 14px', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>Add to Apple Wallet</button>
          <button onClick={shareTicket} style={{ background: '#fff', color: '#0D1F6E', border: '1.5px solid #E2E8F0', borderRadius: 10, padding: '10px 14px', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>{copied ? 'Copied!' : 'Share'}</button>
        </div>
      </div>
    )
  }

  // Success state — large itemized receipt. Green = card (paid). Yellow = cash (show the cashier).
  if (paidName) {
    const cash = paidMode === 'cash'
    const C = cash
      ? { main: '#B45309', soft: '#92400E', bg: '#FFFBEB', border: '#FDE68A', circle: '#D97706', chip: '#FEF3C7' }
      : { main: '#059669', soft: '#047857', bg: '#ECFDF5', border: '#A7F3D0', circle: '#059669', chip: '#D1FAE5' }
    return (
      <div style={{ background: C.bg, border: `1.5px solid ${C.border}`, borderRadius: 16, padding: '26px 20px', textAlign: 'center' }}>
        <div style={{ width: 80, height: 80, borderRadius: '50%', background: C.circle, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px', boxShadow: `0 8px 24px ${cash ? 'rgba(217,119,6,0.3)' : 'rgba(5,150,105,0.3)'}` }}>
          {cash
            ? <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="6" width="20" height="12" rx="2" /><circle cx="12" cy="12" r="2.5" /><path d="M6 12h.01M18 12h.01" /></svg>
            : <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>}
        </div>

        <div style={{ fontSize: 13, fontWeight: 800, letterSpacing: '0.7px', textTransform: 'uppercase', color: C.main, marginBottom: 6 }}>
          {cash ? 'Show this to the cashier' : 'Payment confirmed'}
        </div>
        <div style={{ fontSize: 14, color: C.soft, marginBottom: 2, lineHeight: 1.5 }}>
          {cash ? `${paidName}, hand the cashier your cash for this order.` : `${paidName}, you're all set for ${pool.name}.`}
        </div>
        <div style={{ fontSize: 46, fontWeight: 800, color: '#0D1F6E', margin: '12px 0 2px', letterSpacing: '-1.5px' }}>{usd(amount)}</div>
        <div style={{ fontSize: 13, fontWeight: 600, color: C.soft, marginBottom: 18 }}>{orgName} &middot; {pool.name}</div>

        {/* Itemized order — the cashier reads this */}
        <div style={{ background: '#fff', border: `1px solid ${C.border}`, borderRadius: 14, padding: '14px 16px', textAlign: 'left', marginBottom: 14 }}>
          <div style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.5px', color: '#94A3B8', marginBottom: 8 }}>Your order</div>
          {orderLines.map((l, i) => (
            <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '8px 0', borderBottom: i < orderLines.length - 1 ? '1px solid #F1F5F9' : 'none' }}>
              <div style={{ fontSize: 14.5, color: '#0F172A', fontWeight: 600 }}>
                <span style={{ display: 'inline-block', minWidth: 28, color: C.main, fontWeight: 800 }}>{l.qty}×</span>{l.label}
              </div>
              <div style={{ fontSize: 14.5, color: '#0F172A', fontWeight: 700, whiteSpace: 'nowrap' }}>{usd(l.unit * l.qty)}</div>
            </div>
          ))}
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8, paddingTop: 10, borderTop: '2px solid #EEF1F6' }}>
            <div style={{ fontSize: 15, fontWeight: 800, color: '#0D1F6E' }}>{cash ? 'Total due in cash' : 'Total paid'}</div>
            <div style={{ fontSize: 15, fontWeight: 800, color: C.main }}>{usd(amount)}</div>
          </div>
        </div>

        {/* Status + reference */}
        <div style={{ marginBottom: 16 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, color: C.main, background: C.chip, padding: '6px 14px', borderRadius: 999, textTransform: 'uppercase', letterSpacing: '0.4px' }}>
            {cash ? 'Cash · awaiting cashier' : 'Paid · Card'}
          </span>
          {(confRef || confTime) && <div style={{ fontSize: 12, color: '#94A3B8', marginTop: 8 }}>{[confRef, confTime].filter(Boolean).join(' · ')}</div>}
          {cash && <div style={{ fontSize: 12.5, color: C.soft, fontWeight: 600, marginTop: 6 }}>The cashier confirms your order once they collect the cash.</div>}
        </div>

        <button
          onClick={() => { navigator.clipboard.writeText(shareUrl); setCopied(true); setTimeout(() => setCopied(false), 2000) }}
          style={{ background: '#0D1F6E', color: '#fff', border: 'none', borderRadius: 10, padding: '11px 20px', fontSize: 13.5, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
          {copied ? 'Link copied!' : `Share ${pool.name} →`}
        </button>

        {/* Year-round upsell — card (if enabled) or a donation nudge */}
        {cardsEnabled ? (
          <div style={{ marginTop: 16, padding: 14, background: '#EEF1FC', borderRadius: 12, border: '1px solid #C7D0E8', textAlign: 'left' }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.4px', marginBottom: 8 }}>Support {orgName} year-round</div>
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
              <div>
                <div style={{ fontSize: 14, fontWeight: 800, color: '#0D1F6E', lineHeight: 1.2 }}>{orgName} Discount Card</div>
                <div style={{ fontSize: 12, color: '#64748B', marginTop: 2 }}>$25/year &middot; {orgName} earns $12.50/card</div>
              </div>
              <a href={`/${orgSlug}/support`} onClick={() => capture('card_upsell_clicked', { org: orgName })} style={{ flexShrink: 0, background: '#2B5CE6', color: '#fff', fontSize: 12, fontWeight: 700, padding: '8px 12px', borderRadius: 8, whiteSpace: 'nowrap', textDecoration: 'none' }}>Get card →</a>
            </div>
          </div>
        ) : (
          <div style={{ marginTop: 16 }}>
            <a href={`/${orgSlug}/support`} style={{ fontSize: 13, fontWeight: 700, color: '#2B5CE6', textDecoration: 'none' }}>Want to support {orgName} more? Make a donation →</a>
          </div>
        )}
      </div>
    )
  }

  // Payment step — Payment Element (with saved cards for the verified owner)
  if (step === 'pay' && clientSecret) {
    return (
      <Elements stripe={stripePromise} options={{ clientSecret, customerSessionClientSecret: custSessionSecret || undefined, appearance }}>
        <InlineCheckoutForm
          poolId={pool.id}
          amount={amount}
          name={name}
          email={email}
          phone={phone}
          onSuccess={handleSuccess}
          onBack={() => { setStep('details'); setClientSecret(null); setCustSessionSecret(null) }}
          ticket={ticket ? { type: ticket.type, quantity: ticket.quantity } : undefined}
          formResponses={concession ? { cart: concession.items, total: concession.total } : undefined}
          message={message.trim() || undefined}
        />
      </Elements>
    )
  }

  // Details step — collect name/email BEFORE creating the intent
  return (
    <form onSubmit={startIntent}>
      <input style={inp} placeholder="Your name *" value={name} onChange={e => setName(e.target.value)} />
      {collectPhone && <input style={inp} placeholder="Phone (for order updates) *" type="tel" inputMode="tel" value={phone} onChange={e => setPhone(e.target.value)} />}
      <input style={inp} placeholder={collectPhone ? 'Email (optional)' : 'Email (for receipt) *'} type="email" value={email} onChange={e => setEmail(e.target.value)} />

      {collectMessage && (
        <div style={{ marginBottom: 8 }}>
          <textarea
            style={{ ...inp, marginBottom: 4, minHeight: 64, resize: 'vertical', lineHeight: 1.4 }}
            placeholder="Leave a note of support (optional)"
            maxLength={280}
            value={message}
            onChange={e => setMessage(e.target.value)}
          />
          <div style={{ fontSize: 11, color: '#94A3B8', textAlign: 'right' }}>Shown on {orgName}&apos;s supporters wall</div>
        </div>
      )}

      <FeeBreakdown amount={amount} />

      {error && <div style={{ color: '#DC2626', fontSize: 12.5, margin: '6px 0 10px' }}>{error}</div>}

      <button type="submit" disabled={starting || cashSubmitting} style={{
        width: '100%', minHeight: 52, marginTop: 4, padding: '14px', borderRadius: 12, border: 'none',
        background: starting ? '#94A3B8' : '#0D1F6E', color: '#fff',
        fontSize: 15, fontWeight: 800, cursor: starting ? 'wait' : 'pointer', fontFamily: 'inherit',
      }}>
        {starting ? 'Starting…' : `Continue to payment →`}
      </button>

      {acceptCash && (ticket || concession) && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '14px 0 10px' }}>
            <div style={{ flex: 1, height: 1, background: '#E8ECF4' }} /><span style={{ fontSize: 12, color: '#94A3B8' }}>or</span><div style={{ flex: 1, height: 1, background: '#E8ECF4' }} />
          </div>
          <button type="button" onClick={payCash} disabled={cashSubmitting || starting} style={{
            width: '100%', minHeight: 52, padding: '14px', borderRadius: 12, border: '1.5px solid #FDE68A',
            background: cashSubmitting ? '#FEF3C7' : '#FFFBEB', color: '#B45309',
            fontSize: 15, fontWeight: 800, cursor: cashSubmitting ? 'wait' : 'pointer', fontFamily: 'inherit',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
          }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="6" width="20" height="12" rx="2" /><circle cx="12" cy="12" r="2.5" /><path d="M6 12h.01M18 12h.01" /></svg>
            {cashSubmitting ? 'Recording…' : `Pay ${usd(amount)} cash at the counter`}
          </button>
          <div style={{ fontSize: 11.5, color: '#94A3B8', textAlign: 'center', marginTop: 6 }}>You&apos;ll get a screen to show the cashier — no card needed.</div>
        </>
      )}
      <button type="button" onClick={onClose} style={{
        width: '100%', marginTop: 8, padding: '8px', background: 'none', border: 'none',
        color: '#94A3B8', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
      }}>
        Cancel
      </button>
    </form>
  )
}
