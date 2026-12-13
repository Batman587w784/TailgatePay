// lib/accounts.ts
// Identifier-flexible supporter accounts. PHONE is primary, email optional secondary.
// On every payment we silently attach the payer to an account (invisible to them):
//   1. Match an existing user by EXACT phone.
//   2. Else match by EXACT email; if that record has no phone, attach the phone
//      (merge email → phone).
//   3. Backfill a missing email onto a phone-matched record.
//   4. No match → create an invisible account (claimed=false, created_via='payment').
// History is keyed by donor_phone / donor_email on the transaction rows, so this never
// needs a user_id FK — claiming a phone/email later surfaces full cross-org history.
// Everything here is best-effort: a failure must NEVER block a payment.

type SupabaseLike = any

// Store phones as 10-digit US digits (matches the onboarding/users convention).
export function normPhone(p?: string | null): string | null {
  if (!p) return null
  let d = String(p).replace(/\D/g, '')
  if (d.length === 11 && d.startsWith('1')) d = d.slice(1)
  return d.length >= 10 ? d.slice(-10) : (d || null)
}
export function normEmail(e?: string | null): string | null {
  const v = (e || '').trim().toLowerCase()
  return v.includes('@') ? v : null
}

export interface AttachResult { matched: boolean; created: boolean; merged: boolean; userId?: string }

// Auto-attach (and invisibly create) the supporter account for a payment.
export async function attachAccountOnPayment(
  supabase: SupabaseLike,
  opts: { phone?: string | null; email?: string | null; name?: string | null; createdVia?: string },
): Promise<AttachResult> {
  const res: AttachResult = { matched: false, created: false, merged: false }
  try {
    const phone = normPhone(opts.phone)
    const email = normEmail(opts.email)
    if (!phone && !email) return res

    // 1. Exact phone match (primary).
    let user: any = null
    if (phone) {
      const { data } = await supabase.from('users').select('id, phone, email').eq('phone', phone).limit(1).maybeSingle()
      user = data || null
    }

    // 2. Else exact email match; attach the phone if that record has none (merge email → phone).
    if (!user && email) {
      const { data } = await supabase.from('users').select('id, phone, email').ilike('email', email).limit(1).maybeSingle()
      if (data) {
        user = data
        if (phone && !data.phone) {
          await supabase.from('users').update({ phone }).eq('id', data.id)
          res.merged = true
          console.info(`[accounts] merged phone ${phone} onto email-matched user ${data.id}`)
        }
      }
    }

    if (user) {
      res.matched = true
      res.userId = user.id
      // Backfill a missing email onto a phone-matched record.
      if (email && !user.email) await supabase.from('users').update({ email }).eq('id', user.id)
      return res
    }

    // 3. No match → invisible account.
    const id = (globalThis as any).crypto?.randomUUID?.()
    const { data: inserted, error } = await supabase
      .from('users')
      .insert({ ...(id ? { id } : {}), phone, email, claimed: false, created_via: opts.createdVia || 'payment' })
      .select('id')
      .maybeSingle()
    if (!error && inserted) { res.created = true; res.userId = inserted.id; console.info(`[accounts] created invisible account ${inserted.id} (${phone || email})`) }
    return res
  } catch (e: any) {
    // Most likely cause: public.users has a FK to auth.users so a shadow insert is rejected.
    // That's fine — history is phone/email-keyed and still works; the account materializes
    // on claim. Never let this break a payment.
    console.warn('[accounts] attachAccountOnPayment non-fatal:', e?.message)
    return res
  }
}
