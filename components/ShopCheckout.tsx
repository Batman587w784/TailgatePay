'use client'
// components/ShopCheckout.tsx
// Public spirit-shop product checkout — bottom sheet + Stripe Payment Element.
// Mirrors the pool checkout flow: collect options/buyer/shipping → PaymentIntent → pay.

import { useState } from 'react'
import { Elements, PaymentElement, useStripe, useElements } from '@stripe/react-stripe-js'
import confetti from 'canvas-confetti'
import { stripePromise, appearance } from './InlineCheckoutForm'

const usd = (n: number) => `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const cardFee = (n: number) => Math.round(n * 100 * 0.029 + 30) / 100

const STATES = ['AL','AK','AZ','AR','CA','CO','CT','DE','FL','GA','HI','ID','IL','IN','IA','KS','KY','LA','ME','MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ','NM','NY','NC','ND','OH','OK','OR','PA','RI','SC','SD','TN','TX','UT','VT','VA','WA','WV','WI','WY']
const SIZES = ['XS', 'S', 'M', 'L', 'XL', '2XL']

const inp: React.CSSProperties = {
  width: '100%', padding: '12px 14px', border: '1.5px solid #E2E8F0', borderRadius: 12,
  fontSize: 16, fontFamily: 'inherit', outline: 'none', boxSizing: 'border-box', color: '#0F172A', background: '#fff',
}

interface Product { id: string; name: string; price: number; image_url?: string | null }
interface OrgLite { id: string; name: string; slug: string }

// ── Payment step (inside <Elements>) ─────────────────────────────
function ShopPayForm({ total, buyerName, buyerEmail, onSuccess }: {
  total: number; buyerName: string; buyerEmail: string; onSuccess: () => void
}) {
  const stripe = useStripe()
  const elements = useElements()
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!stripe || !elements) return
    setError(''); setSubmitting(true)
    const result = await stripe.confirmPayment({
      elements,
      confirmParams: { return_url: window.location.href, payment_method_data: { billing_details: { name: buyerName, email: buyerEmail } } },
      redirect: 'if_required',
    })
    if (result.error) { setError(result.error.message || 'Payment failed. Please try again.'); setSubmitting(false); return }
    if (result.paymentIntent?.status === 'succeeded') { onSuccess() }
    else { setError('Payment is processing — you’ll get a confirmation shortly.'); setSubmitting(false) }
  }

  return (
    <form onSubmit={submit}>
      <div style={{ margin: '4px 0 12px' }}><PaymentElement options={{ layout: 'tabs' }} /></div>
      {error && <div style={{ color: '#DC2626', fontSize: 12.5, marginBottom: 10 }}>{error}</div>}
      <button type="submit" disabled={!stripe || submitting} style={{ width: '100%', minHeight: 52, padding: 14, borderRadius: 12, border: 'none', background: submitting ? '#94A3B8' : '#0D1F6E', color: '#fff', fontSize: 15, fontWeight: 800, cursor: submitting ? 'wait' : 'pointer', fontFamily: 'inherit' }}>
        {submitting ? 'Processing…' : `Complete order ${usd(total)} →`}
      </button>
    </form>
  )
}

export function ShopCheckout({ product, org, onClose }: { product: Product; org: OrgLite; onClose: () => void }) {
  const needsSize = /t-shirt|hoodie|tee/i.test(product.name)
  const [size, setSize] = useState('M')
  const [qty, setQty] = useState(1)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [street, setStreet] = useState('')
  const [city, setCity] = useState('')
  const [stateAbbr, setStateAbbr] = useState('')
  const [zip, setZip] = useState('')

  const [step, setStep] = useState<'details' | 'pay'>('details')
  const [clientSecret, setClientSecret] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  const unit = Number(product.price) || 0
  const subtotal = unit * qty
  const fee = cardFee(subtotal)
  const total = subtotal + fee
  const variantName = needsSize ? size : 'One size'

  async function startIntent() {
    setError('')
    if (!name.trim()) return setError('Please enter your name')
    if (!email.trim()) return setError('Please enter your email')
    if (!street.trim() || !city.trim() || !stateAbbr || !/^\d{5}$/.test(zip)) return setError('Please complete your shipping address')
    setStarting(true)
    try {
      const res = await fetch('/api/shop/checkout', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          org_id: org.id, product_id: product.id, variant_name: variantName, quantity: qty,
          buyer_name: name, buyer_email: email,
          shipping_address: { street, city, state: stateAbbr, zip },
        }),
      })
      const data = await res.json()
      if (!res.ok || !data.clientSecret) throw new Error(data.error || 'Could not start checkout')
      setClientSecret(data.clientSecret)
      setStep('pay')
    } catch (e: any) { setError(e.message || 'Could not start checkout') } finally { setStarting(false) }
  }

  function onPaid() { setDone(true); try { confetti({ particleCount: 130, spread: 75, origin: { y: 0.6 } }) } catch {} }

  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.5)', zIndex: 1200, display: 'flex', alignItems: 'flex-end', justifyContent: 'center', fontFamily: "'DM Sans', system-ui, sans-serif" }}>
      <div onClick={e => e.stopPropagation()} style={{ background: '#fff', width: '100%', maxWidth: 560, maxHeight: '90vh', overflowY: 'auto', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, boxShadow: '0 -10px 40px rgba(0,0,0,0.2)' }}>
        {done ? (
          <div style={{ textAlign: 'center', padding: '20px 6px' }}>
            <div style={{ width: 64, height: 64, borderRadius: '50%', background: '#059669', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 14px' }}>
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
            </div>
            <div style={{ fontSize: 24, fontWeight: 800, color: '#059669', marginBottom: 6 }}>Order placed!</div>
            <div style={{ fontSize: 14, color: '#047857', marginBottom: 4 }}>{name}, your {product.name} is on its way.</div>
            <div style={{ fontSize: 13, color: '#64748B' }}>Confirmation sent to {email}</div>
            <div style={{ fontSize: 12.5, color: '#94A3B8', marginTop: 6, marginBottom: 18 }}>Ships in 3-5 business days via Printful</div>
            <div style={{ padding: 14, background: '#EEF1FC', borderRadius: 12, border: '1px solid #C7D0E8', textAlign: 'left', marginBottom: 16 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.4px', marginBottom: 8 }}>Support {org.name} year-round</div>
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 800, color: '#0D1F6E' }}>{org.name} Discount Card</div>
                  <div style={{ fontSize: 12, color: '#64748B', marginTop: 2 }}>$25/year &middot; {org.name} earns $12.50/card</div>
                </div>
                <a href={`/${org.slug}/support`} style={{ flexShrink: 0, background: '#2B5CE6', color: '#fff', fontSize: 12, fontWeight: 700, padding: '8px 12px', borderRadius: 8, whiteSpace: 'nowrap', textDecoration: 'none' }}>Get card →</a>
              </div>
            </div>
            <button onClick={onClose} style={{ width: '100%', minHeight: 48, borderRadius: 12, border: '1.5px solid #E2E8F0', background: '#fff', color: '#0D1F6E', fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>Continue shopping</button>
          </div>
        ) : (
          <>
            {/* Product summary */}
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 18 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {product.image_url
                ? <img src={product.image_url} alt={product.name} style={{ width: 64, height: 64, borderRadius: 12, objectFit: 'cover', background: '#F1F5F9' }} />
                : <div style={{ width: 64, height: 64, borderRadius: 12, background: '#F1F5F9' }} />}
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 15, fontWeight: 800, color: '#0D1F6E' }}>{product.name}</div>
                <div style={{ fontSize: 13, color: '#64748B' }}>{usd(unit)}</div>
              </div>
              <button onClick={onClose} aria-label="Close" style={{ background: 'none', border: 'none', fontSize: 22, color: '#94A3B8', cursor: 'pointer' }}>×</button>
            </div>

            {step === 'pay' && clientSecret ? (
              <>
                <div style={{ background: '#F8FAFF', borderRadius: 12, padding: '12px 14px', marginBottom: 14, fontSize: 13.5 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}><span style={{ color: '#64748B' }}>Item ({qty})</span><span style={{ fontWeight: 700, color: '#0D1F6E' }}>{usd(subtotal)}</span></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}><span style={{ color: '#64748B' }}>Card processing fee</span><span style={{ fontWeight: 700, color: '#0D1F6E' }}>{usd(fee)}</span></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid #E8ECF4', paddingTop: 6 }}><span style={{ fontWeight: 800, color: '#0D1F6E' }}>Total</span><span style={{ fontWeight: 800, color: '#0D1F6E' }}>{usd(total)}</span></div>
                </div>
                <Elements stripe={stripePromise} options={{ clientSecret, appearance }}>
                  <ShopPayForm total={total} buyerName={name} buyerEmail={email} onSuccess={onPaid} />
                </Elements>
                <button onClick={() => { setStep('details'); setClientSecret(null) }} style={{ width: '100%', marginTop: 8, padding: 8, background: 'none', border: 'none', color: '#94A3B8', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>Back</button>
              </>
            ) : (
              <>
                {/* Options */}
                {needsSize && (
                  <>
                    <div style={{ fontSize: 12.5, fontWeight: 700, color: '#0D1F6E', marginBottom: 6 }}>Size</div>
                    <div style={{ display: 'flex', gap: 6, marginBottom: 14, flexWrap: 'wrap' }}>
                      {SIZES.map(s => (
                        <button key={s} onClick={() => setSize(s)} style={{ minWidth: 46, padding: '8px 0', borderRadius: 8, border: '1.5px solid', borderColor: size === s ? '#0D1F6E' : '#E2E8F0', background: size === s ? '#0D1F6E' : '#fff', color: size === s ? '#fff' : '#64748B', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>{s}</button>
                      ))}
                    </div>
                  </>
                )}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                  <span style={{ fontSize: 13, color: '#475569', fontWeight: 600 }}>Quantity</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                    <button onClick={() => setQty(q => Math.max(1, q - 1))} style={{ width: 34, height: 34, borderRadius: 8, border: '1.5px solid #E2E8F0', background: '#fff', fontSize: 18, color: '#0D1F6E', cursor: 'pointer' }}>−</button>
                    <span style={{ fontSize: 15, fontWeight: 800, color: '#0D1F6E', minWidth: 18, textAlign: 'center' }}>{qty}</span>
                    <button onClick={() => setQty(q => Math.min(10, q + 1))} style={{ width: 34, height: 34, borderRadius: 8, border: '1.5px solid #E2E8F0', background: '#fff', fontSize: 18, color: '#0D1F6E', cursor: 'pointer' }}>+</button>
                  </div>
                </div>
                <div style={{ fontSize: 13.5, fontWeight: 700, color: '#0D1F6E', marginBottom: 16 }}>Subtotal: {usd(subtotal)}</div>

                {/* Buyer */}
                <input style={{ ...inp, marginBottom: 8 }} placeholder="Your name" value={name} onChange={e => setName(e.target.value)} />
                <input style={{ ...inp, marginBottom: 14 }} type="email" placeholder="Email for order confirmation" value={email} onChange={e => setEmail(e.target.value)} />

                {/* Shipping */}
                <div style={{ fontSize: 12.5, fontWeight: 700, color: '#0D1F6E', marginBottom: 6 }}>Shipping address</div>
                <input style={{ ...inp, marginBottom: 8 }} placeholder="Street address" value={street} onChange={e => setStreet(e.target.value)} />
                <input style={{ ...inp, marginBottom: 8 }} placeholder="City" value={city} onChange={e => setCity(e.target.value)} />
                <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
                  <select value={stateAbbr} onChange={e => setStateAbbr(e.target.value)} style={{ ...inp, flex: 1, marginBottom: 0 }}>
                    <option value="">State</option>
                    {STATES.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                  <input style={{ ...inp, flex: 1, marginBottom: 0 }} placeholder="ZIP" inputMode="numeric" maxLength={5} value={zip} onChange={e => setZip(e.target.value.replace(/\D/g, ''))} />
                </div>

                {/* Fee breakdown */}
                <div style={{ background: '#F8FAFF', borderRadius: 12, padding: '12px 14px', marginBottom: 6, fontSize: 13.5 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}><span style={{ color: '#64748B' }}>Item</span><span style={{ fontWeight: 700, color: '#0D1F6E' }}>{usd(subtotal)}</span></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}><span style={{ color: '#64748B' }}>Card processing fee</span><span style={{ fontWeight: 700, color: '#0D1F6E' }}>{usd(fee)}</span></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid #E8ECF4', paddingTop: 6 }}><span style={{ fontWeight: 800, color: '#0D1F6E' }}>Total</span><span style={{ fontWeight: 800, color: '#0D1F6E' }}>{usd(total)}</span></div>
                </div>
                <div style={{ fontSize: 11.5, color: '#94A3B8', marginBottom: 14 }}>{org.name} earns a portion of every sale.</div>

                {error && <div style={{ color: '#DC2626', fontSize: 12.5, marginBottom: 10 }}>{error}</div>}
                <button onClick={startIntent} disabled={starting} style={{ width: '100%', minHeight: 52, borderRadius: 12, border: 'none', background: starting ? '#94A3B8' : '#0D1F6E', color: '#fff', fontSize: 15, fontWeight: 800, cursor: starting ? 'wait' : 'pointer', fontFamily: 'inherit' }}>
                  {starting ? 'Starting…' : 'Continue to payment →'}
                </button>
              </>
            )}
          </>
        )}
      </div>
    </div>
  )
}
