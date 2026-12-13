// lib/validators.ts — Zod schemas for API input validation.
// Never pass unvalidated user input to Supabase or Stripe.

import { z } from 'zod'

export const phoneSchema = z.string()
  .regex(/^\+?[1-9]\d{9,14}$/, 'Invalid phone number')
  .transform(p => p.replace(/\D/g, ''))

export const emailSchema = z.string().email().max(255).toLowerCase()

export const amountSchema = z.number()
  .int('Amount must be in cents')
  .min(50, 'Minimum amount is $0.50')
  .max(1000000, 'Maximum amount is $10,000')  // $10k max per transaction

export const slugSchema = z.string()
  .regex(/^[a-z0-9-]+$/, 'Invalid slug')
  .min(2).max(50)

export const messageSchema = z.string()
  .max(160, 'SMS messages max 160 characters')
  .trim()

export const poolNameSchema = z.string()
  .min(1, 'Name required')
  .max(100)
  .trim()

export const orgNameSchema = z.string()
  .min(2, 'Org name too short')
  .max(100)
  .trim()

/** Returns the first Zod error message, or a fallback. */
export function firstError(err: z.ZodError, fallback = 'Invalid input'): string {
  return err.issues[0]?.message || fallback
}
