// lib/share.ts
// One-tap share helper used everywhere. Order of preference:
//   1. Native app — Capacitor Share plugin, when the wrapped runtime provides it.
//   2. Web — navigator.share (the OS share sheet on mobile browsers).
//   3. Fallback — the caller opens the in-app ShareModal (Facebook/WhatsApp/Copy/QR).
// No hard Capacitor dependency: we detect it on window at runtime, so this builds and
// runs on the web today and lights up the native sheet automatically once wrapped.

export interface ShareData { url: string; text: string; title?: string }

// Friendly per-surface messages. The URL is passed separately to the share sheet, so
// these are the text part only ("… : <url>" is assembled by the share target).
export const shareMessages = {
  pool:        (org: string, pool: string) => `Help ${org} with ${pool} — pay here:`,
  fundraiser:  (org: string) => `Support ${org}'s fundraiser:`,
  org:         (org: string) => `Support ${org}:`,
  distributor: (org: string) => `Support ${org} through my link:`,
  leaderboard: (org: string) => `Support ${org}'s fundraiser:`,
}

// Attempt a native / OS share sheet. Returns true if it was handled (or the user
// cancelled an opened sheet) — false means the caller should fall back to ShareModal.
export async function nativeShare(data: ShareData): Promise<boolean> {
  if (typeof window === 'undefined') return false
  const { url, text, title } = data

  // 1. Capacitor Share (native app wrap) — runtime-detected, no import dependency.
  try {
    const cap = (window as any).Capacitor
    const ShareP = cap?.Plugins?.Share
    if (cap?.isNativePlatform?.() && ShareP?.share) {
      await ShareP.share({ title: title || text, text, url, dialogTitle: 'Share' })
      return true
    }
  } catch { /* fall through to web */ }

  // 2. Web Share API.
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      await navigator.share({ title, text, url })
      return true
    }
  } catch (err: any) {
    // The user dismissed the sheet — treat as handled so we don't also pop the modal.
    if (err?.name === 'AbortError') return true
    // Any other error → fall back to the in-app modal.
  }

  return false
}

// Can we one-tap share without the in-app modal? (Native app or a Web Share browser.)
export function canNativeShare(): boolean {
  if (typeof window === 'undefined') return false
  try {
    const cap = (window as any).Capacitor
    if (cap?.isNativePlatform?.() && cap?.Plugins?.Share?.share) return true
  } catch { /* ignore */ }
  return typeof navigator !== 'undefined' && typeof navigator.share === 'function'
}
