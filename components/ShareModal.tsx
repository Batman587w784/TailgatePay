'use client'
// components/ShareModal.tsx
// One share UI used everywhere (donation success, and a Share button on every public
// page). Same options across the app: Facebook · WhatsApp · Messenger · Email ·
// LinkedIn · X · Copy Link · QR Code. The QR auto-customizes to the org/page URL.

import { useState, useRef } from 'react'
import { QRCodeCanvas } from 'qrcode.react'
import { nativeShare } from '@/lib/share'

type Href = (url: string, text: string, org: string) => string
const OPTIONS: { key: string; label: string; bg: string; icon: string; href: Href }[] = [
  { key: 'facebook',  label: 'Facebook',  bg: '#1877F2', icon: 'f',  href: (u) => `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(u)}` },
  { key: 'whatsapp',  label: 'WhatsApp',  bg: '#25D366', icon: '✆',  href: (u, t) => `https://wa.me/?text=${encodeURIComponent(t + ' ' + u)}` },
  { key: 'email',     label: 'Email',     bg: '#64748B', icon: '✉',  href: (u, t, org) => `mailto:?subject=${encodeURIComponent('Support ' + org)}&body=${encodeURIComponent(t + ' ' + u)}` },
  { key: 'linkedin',  label: 'LinkedIn',  bg: '#0A66C2', icon: 'in', href: (u) => `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(u)}` },
  { key: 'x',         label: 'X',         bg: '#000000', icon: '𝕏',  href: (u, t) => `https://twitter.com/intent/tweet?text=${encodeURIComponent(t)}&url=${encodeURIComponent(u)}` },
]

function Circle({ bg, children }: { bg: string; children: React.ReactNode }) {
  return <span style={{ width: 46, height: 46, borderRadius: '50%', background: bg, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, fontWeight: 800 }}>{children}</span>
}

// The reusable grid (copy link + options + branded QR). Used inside the modal and on the success screen.
// `headline` + `imageUrl` let a pool share show the pool's own name + cover (falls back to the org).
export function ShareGrid({ url, orgName, shareText, headline, imageUrl }: { url: string; orgName: string; shareText: string; headline?: string; imageUrl?: string }) {
  const [view, setView] = useState<'grid' | 'qr'>('grid')
  const [copied, setCopied] = useState(false)
  const qrWrap = useRef<HTMLDivElement>(null)
  const heading = headline || orgName

  const copy = () => { navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000) }
  // "More" → the phone's native share sheet (every app the user has). Falls back to copy on desktop.
  const shareNative = async () => {
    try {
      if (typeof navigator !== 'undefined' && (navigator as any).share) await (navigator as any).share({ title: orgName, text: shareText, url })
      else copy()
    } catch { /* user dismissed the sheet */ }
  }

  const saveImage = () => {
    const c = qrWrap.current?.querySelector('canvas')
    if (!c) return
    const a = document.createElement('a')
    a.download = `${heading.replace(/\s+/g, '-').toLowerCase()}-tailgate-qr.png`
    a.href = c.toDataURL('image/png')
    a.click()
  }
  const printPoster = () => {
    const c = qrWrap.current?.querySelector('canvas')
    if (!c) return
    const d = c.toDataURL('image/png')
    const esc = (s: string) => s.replace(/[<>&"]/g, ch => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[ch] as string))
    const sub = headline ? `${esc(orgName)} · Scan to pay on Tailgate` : 'Scan to support us on Tailgate'
    const img = imageUrl ? `<img src="${esc(imageUrl)}" style="width:340px;height:190px;object-fit:cover;border-radius:16px;margin:0 auto 18px;display:block"/>` : ''
    const w = window.open('', '_blank')
    if (!w) return
    w.document.write(`<html><head><title>${esc(heading)} — Scan</title></head><body style="font-family:system-ui;text-align:center;padding:48px;color:#0D1F6E">${img}<h1 style="font-size:32px;margin-bottom:6px">${esc(heading)}</h1><p style="font-size:18px;color:#475569;margin-top:0">${sub}</p><img src="${d}" style="width:340px;height:340px;margin-top:16px"/></body></html>`)
    w.document.close()
    setTimeout(() => w.print(), 300)
  }

  if (view === 'qr') {
    return (
      <div>
        <button onClick={() => setView('grid')} style={{ background: 'none', border: 'none', color: '#64748B', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', marginBottom: 12 }}>← Back</button>
        <div ref={qrWrap} style={{ position: 'relative', borderRadius: 16, overflow: 'hidden', padding: 22, ...(imageUrl ? { backgroundImage: `url(${imageUrl})`, backgroundSize: 'cover', backgroundPosition: 'center' } : { background: '#0D1F6E' }) }}>
          {/* The cover bleeds through behind a navy gradient — cohesive, never overpowering */}
          {imageUrl && <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(135deg, rgba(13,31,110,0.92) 0%, rgba(13,31,110,0.66) 52%, rgba(43,92,230,0.5) 100%)' }} />}
          <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 18 }}>
            <div style={{ flex: 1, color: '#fff', minWidth: 0 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'rgba(255,255,255,0.8)' }}>Scan to {headline ? 'pay' : 'support'}</div>
              <div style={{ fontSize: 18, fontWeight: 800, lineHeight: 1.2, marginTop: 4, textShadow: imageUrl ? '0 1px 6px rgba(0,0,0,0.35)' : 'none' }}>{heading}</div>
              {headline && <div style={{ fontSize: 12.5, color: 'rgba(255,255,255,0.82)', marginTop: 2 }}>{orgName}</div>}
              <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.7)', marginTop: 8 }}>Powered by Tailgate</div>
            </div>
            <div style={{ background: '#fff', borderRadius: 12, padding: 10, flexShrink: 0 }}>
              <QRCodeCanvas value={url} size={132} />
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
          <button onClick={printPoster} style={{ flex: 1, padding: '12px', borderRadius: 999, border: '1.5px solid #E2E8F0', background: '#fff', color: '#0D1F6E', fontSize: 13.5, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>Print poster</button>
          <button onClick={saveImage} style={{ flex: 1, padding: '12px', borderRadius: 999, border: 'none', background: '#0D1F6E', color: '#fff', fontSize: 13.5, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>Save image</button>
        </div>
      </div>
    )
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#F0F4FF', border: '1px solid rgba(43,92,230,0.2)', borderRadius: 999, padding: '6px 6px 6px 14px', marginBottom: 16 }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: '#0D1F6E', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{url.replace(/^https?:\/\//, '')}</span>
        <button onClick={copy} style={{ flexShrink: 0, background: '#0D1F6E', color: '#fff', border: 'none', borderRadius: 999, padding: '8px 16px', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>{copied ? 'Copied!' : 'Copy link'}</button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12 }}>
        {OPTIONS.map(o => (
          <button key={o.key} onClick={() => window.open(o.href(url, shareText, orgName), '_blank')}
            style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, fontFamily: 'inherit' }}>
            <Circle bg={o.bg}>{o.icon}</Circle>
            <span style={{ fontSize: 10.5, color: '#64748B', fontWeight: 600 }}>{o.label}</span>
          </button>
        ))}
        <button onClick={copy} style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, fontFamily: 'inherit' }}>
          <Circle bg="#94A3B8">⧉</Circle>
          <span style={{ fontSize: 10.5, color: '#64748B', fontWeight: 600 }}>{copied ? 'Copied!' : 'Copy Link'}</span>
        </button>
        <button onClick={() => setView('qr')} style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, fontFamily: 'inherit' }}>
          <Circle bg="#334155">▦</Circle>
          <span style={{ fontSize: 10.5, color: '#64748B', fontWeight: 600 }}>QR Code</span>
        </button>
        <button onClick={shareNative} title="More sharing options" style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, fontFamily: 'inherit' }}>
          <Circle bg="#475569"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></svg></Circle>
          <span style={{ fontSize: 10.5, color: '#64748B', fontWeight: 600 }}>More</span>
        </button>
      </div>
    </div>
  )
}

export function ShareModal({ open, onClose, url, orgName, shareText, title = 'Reach more supporters by sharing', subtitle, headline, imageUrl }: {
  open: boolean; onClose: () => void; url: string; orgName: string; shareText: string; title?: string; subtitle?: string; headline?: string; imageUrl?: string
}) {
  if (!open) return null
  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, fontFamily: "'DM Sans', system-ui, sans-serif" }}>
      <div onClick={e => e.stopPropagation()} style={{ background: '#fff', borderRadius: 18, padding: 22, width: '100%', maxWidth: 440, boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 4 }}>
          <div style={{ fontSize: 17, fontWeight: 800, color: '#0D1F6E' }}>{title}</div>
          <button onClick={onClose} style={{ background: '#F0F2F7', border: 'none', borderRadius: '50%', width: 30, height: 30, cursor: 'pointer', color: '#64748B', fontSize: 16, lineHeight: 1, flexShrink: 0 }}>×</button>
        </div>
        <div style={{ fontSize: 13, color: '#64748B', marginBottom: 16 }}>{subtitle || `Share your link — every share brings ${orgName} closer.`}</div>
        <ShareGrid url={url} orgName={orgName} shareText={shareText} headline={headline} imageUrl={imageUrl} />
      </div>
    </div>
  )
}

export function ShareButton({ url, orgName, shareText, label = 'Share', solid = false, fullWidth = false }: {
  url: string; orgName: string; shareText: string; label?: string; solid?: boolean; fullWidth?: boolean
}) {
  const [open, setOpen] = useState(false)
  // One tap: native/OS share sheet when available, otherwise the in-app modal.
  async function onShare() {
    const handled = await nativeShare({ url, text: shareText, title: orgName })
    if (!handled) setOpen(true)
  }
  return (
    <>
      <button onClick={onShare} title="Share" style={{
        display: fullWidth ? 'flex' : 'inline-flex', width: fullWidth ? '100%' : undefined, justifyContent: 'center',
        alignItems: 'center', gap: label ? 7 : 0, padding: label ? '9px 16px' : '9px 11px',
        borderRadius: fullWidth ? 10 : 999, cursor: 'pointer', fontFamily: 'inherit',
        fontSize: 13, fontWeight: 700,
        border: solid ? 'none' : '1.5px solid #E2E8F0',
        background: solid ? '#0D1F6E' : '#fff',
        color: solid ? '#fff' : '#0D1F6E',
      }}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><line x1="8.59" y1="13.51" x2="15.42" y2="17.49" /><line x1="15.41" y1="6.51" x2="8.59" y2="10.49" /></svg>
        {label && <span>{label}</span>}
      </button>
      <ShareModal open={open} onClose={() => setOpen(false)} url={url} orgName={orgName} shareText={shareText} />
    </>
  )
}
