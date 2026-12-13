// lib/stripe/customer.ts
// One Stripe Customer per supporter, keyed by email. This is what "links" a
// supporter's email to their saved payment methods: when a PaymentIntent runs
// with this customer + setup_future_usage, the card vaults to a reusable
// Customer so we can offer one-click re-pay across pools, donations, and shop.

import Stripe from 'stripe'

export async function getOrCreateCustomer(
  stripe: Stripe,
  { email, name, phone }: { email?: string; name?: string; phone?: string }
): Promise<Stripe.Customer | null> {
  const clean = (email || '').trim().toLowerCase()
  if (!clean) return null

  // Reuse an existing customer for this email so cards accumulate on one record.
  const existing = await stripe.customers.list({ email: clean, limit: 1 })
  if (existing.data.length) {
    const c = existing.data[0]
    if (name && !c.name) {
      try { await stripe.customers.update(c.id, { name }) } catch { /* non-fatal */ }
    }
    return c
  }

  return stripe.customers.create({
    email: clean,
    name: name || undefined,
    phone: phone || undefined,
  })
}

// List a supporter's saved (reusable) payment methods by email — for one-click re-pay.
export async function listSavedPaymentMethods(
  stripe: Stripe,
  email?: string
): Promise<{ customerId: string; methods: Stripe.PaymentMethod[] } | null> {
  const clean = (email || '').trim().toLowerCase()
  if (!clean) return null
  const found = await stripe.customers.list({ email: clean, limit: 1 })
  if (!found.data.length) return null
  const customerId = found.data[0].id
  const methods = await stripe.paymentMethods.list({ customer: customerId, type: 'card' })
  return { customerId, methods: methods.data }
}
