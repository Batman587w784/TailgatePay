// lib/ratelimit.ts
// In-memory rate limiting (rate-limiter-flexible). Works without Redis — good for MVP.
// NOTE: memory store is per-server-instance; on multi-instance/serverless this is
// best-effort. Move to a Redis/Upstash store before heavy horizontal scaling.

import { RateLimiterMemory } from 'rate-limiter-flexible'

export const rateLimiters = {
  // OTP — most critical, Twilio costs money per SMS
  otp: new RateLimiterMemory({ points: 3, duration: 300, blockDuration: 900 }),

  // General API — per IP
  api: new RateLimiterMemory({ points: 60, duration: 60 }),

  // Payments — per IP
  payment: new RateLimiterMemory({ points: 10, duration: 60, blockDuration: 300 }),

  // Email sending — per org
  email: new RateLimiterMemory({ points: 5, duration: 60, blockDuration: 300 }),

  // SMS blast — per org
  blast: new RateLimiterMemory({ points: 3, duration: 86400, blockDuration: 86400 }),

  // Instant payouts — per org (3 per hour)
  payout: new RateLimiterMemory({ points: 3, duration: 3600, blockDuration: 3600 }),
}

export async function checkRateLimit(
  limiter: RateLimiterMemory,
  key: string
): Promise<{ allowed: boolean; retryAfter?: number }> {
  try {
    await limiter.consume(key)
    return { allowed: true }
  } catch (err: any) {
    return { allowed: false, retryAfter: Math.ceil((err?.msBeforeNext || 1000) / 1000) }
  }
}

/** Best-effort client IP from forwarding headers. */
export function clientIp(req: Request): string {
  return (req.headers.get('x-forwarded-for') || '').split(',')[0].trim()
    || req.headers.get('x-real-ip')
    || 'unknown'
}
