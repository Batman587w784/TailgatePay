// lib/sentry.ts — guarded server/client error capture.
// No-ops until NEXT_PUBLIC_SENTRY_DSN is set (Sean adds the DSN later, or runs the
// Sentry wizard for full instrumentation). Safe to call from any API route catch block.

import * as Sentry from '@sentry/nextjs'

let inited = false

export function captureError(e: unknown) {
  try {
    const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN
    if (!dsn) return
    if (!inited) { Sentry.init({ dsn }); inited = true }
    Sentry.captureException(e)
  } catch { /* never let telemetry break the request */ }
}
