// lib/fullstory.ts
// FullStory session replay. No-ops unless NEXT_PUBLIC_FULLSTORY_ORG_ID is set.
// Cast to `any` keeps this version-agnostic across @fullstory/browser releases.

import * as FullStory from '@fullstory/browser'

export function initFullStory() {
  if (typeof window !== 'undefined' && process.env.NEXT_PUBLIC_FULLSTORY_ORG_ID) {
    try { (FullStory as any).init({ orgId: process.env.NEXT_PUBLIC_FULLSTORY_ORG_ID }) } catch { /* no-op */ }
  }
}

export function identifyUser(userId: string, userVars: Record<string, any>) {
  if (typeof window !== 'undefined' && process.env.NEXT_PUBLIC_FULLSTORY_ORG_ID) {
    try { (FullStory as any).identify(userId, userVars) } catch { /* no-op */ }
  }
}
