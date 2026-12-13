'use client'
// components/PublicNav.tsx
// Public org tabs: Support | Pay | Shop.
// Mobile → a fixed bottom tab bar (always visible, like the dashboard).
// Desktop → an inline bar near the top, now with icons.

import Link from 'next/link'
import { useState, useEffect } from 'react'
import { useIsMobile } from '@/lib/useIsMobile'

export type PublicTab = 'pools' | 'donate' | 'shop' | 'cards'

interface Flags {
  donations_enabled?: boolean
  shop_enabled?: boolean
  cards_enabled?: boolean
}

// Heart (Support) · Dollar (Pay) · Bag (Shop)
function TabIcon({ tab, size = 22 }: { tab: 'donate' | 'pools' | 'shop'; size?: number }) {
  const p = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
  if (tab === 'donate') return <svg {...p}><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.6l-1-1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8z" /></svg>
  if (tab === 'shop') return <svg {...p}><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" /><path d="M3 6h18" /><path d="M16 10a4 4 0 0 1-8 0" /></svg>
  return <svg {...p}><line x1="12" y1="1" x2="12" y2="23" /><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" /></svg>
}

export function PublicNav({ slug, active, flags }: { slug: string; active: PublicTab; flags: Flags }) {
  const isMobile = useIsMobile()
  // 'cards' content now lives under the Support tab, so a card page highlights Support.
  const activeKey = active === 'cards' ? 'donate' : active

  // Carry a stored distributor token over to Support/Shop (set on the Pay page).
  const [dist, setDist] = useState('')
  useEffect(() => { try { setDist(sessionStorage.getItem('tg_distributor') || '') } catch {} }, [])
  const d = dist ? `?d=${encodeURIComponent(dist)}` : ''

  // On mobile the bar is fixed at the bottom — pad the page so it never covers content.
  useEffect(() => {
    if (!isMobile) return
    const prev = document.body.style.paddingBottom
    document.body.style.paddingBottom = 'calc(66px + env(safe-area-inset-bottom))'
    return () => { document.body.style.paddingBottom = prev }
  }, [isMobile])

  const tabs = [
    { key: 'donate' as const, label: 'Support', href: `/${slug}/support${d}`, show: !!flags.donations_enabled || !!flags.cards_enabled },
    { key: 'pools' as const,  label: 'Pay',     href: `/${slug}/pay`,         show: true },
    { key: 'shop' as const,   label: 'Shop',    href: `/${slug}/shop${d}`,    show: !!flags.shop_enabled },
  ].filter(t => t.show)

  // Nothing but Pay — no point showing a single-tab bar
  if (tabs.length < 2) return null

  // ── Mobile: fixed bottom tab bar (always visible) ──
  if (isMobile) {
    return (
      <nav style={{ position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 900, background: '#fff', borderTop: '1px solid #E8ECF4', display: 'flex', boxShadow: '0 -2px 12px rgba(13,31,110,0.06)', paddingBottom: 'env(safe-area-inset-bottom)', fontFamily: "'DM Sans', system-ui, sans-serif" }}>
        {tabs.map(t => {
          const on = t.key === activeKey
          return (
            <Link key={t.key} href={t.href} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3, padding: '9px 4px 8px', textDecoration: 'none', color: on ? '#0D1F6E' : '#94A3B8' }}>
              <TabIcon tab={t.key} size={22} />
              <span style={{ fontSize: 11, fontWeight: 700 }}>{t.label}</span>
            </Link>
          )
        })}
      </nav>
    )
  }

  // ── Desktop: inline top bar with icons ──
  return (
    <div style={{ display: 'flex', gap: 6, background: '#fff', border: '1px solid #E8ECF4', borderRadius: 10, padding: 5, marginTop: 16 }}>
      {tabs.map(t => {
        const on = t.key === activeKey
        return (
          <Link key={t.key} href={t.href} style={{
            flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7,
            padding: '9px 16px', borderRadius: 7,
            fontSize: 13, fontWeight: 700, textDecoration: 'none', whiteSpace: 'nowrap',
            background: on ? '#0D1F6E' : 'transparent',
            color: on ? '#fff' : '#64748B',
          }}>
            <TabIcon tab={t.key} size={16} />
            {t.label}
          </Link>
        )
      })}
    </div>
  )
}
