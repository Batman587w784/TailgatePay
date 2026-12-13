// lib/posthog.ts — client-side analytics. No-ops until NEXT_PUBLIC_POSTHOG_KEY is set.

import posthog from 'posthog-js'

let started = false

export function initPostHog() {
  if (started) return
  if (typeof window !== 'undefined' && process.env.NEXT_PUBLIC_POSTHOG_KEY) {
    started = true
    posthog.init(process.env.NEXT_PUBLIC_POSTHOG_KEY, {
      api_host: 'https://app.posthog.com',
      capture_pageview: true,
      capture_pageleave: true,
    })
  }
}

// Safe wrappers — silently no-op if PostHog isn't configured.
export function capture(event: string, props?: Record<string, any>) {
  try { if (process.env.NEXT_PUBLIC_POSTHOG_KEY) posthog.capture(event, props) } catch {}
}
export function identify(id: string, props?: Record<string, any>) {
  try { if (process.env.NEXT_PUBLIC_POSTHOG_KEY) posthog.identify(id, props) } catch {}
}

export { posthog }
