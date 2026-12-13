'use client'
// app/dashboard/pools/new/page.tsx
// Clean multi-step pool creation: pick type → details → advanced → success.
// Four canonical types: collection | fundraiser | event | concession.

import { useState, useRef, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import Link from 'next/link'
import { QRCodeCanvas } from 'qrcode.react'
import { capture } from '@/lib/posthog'
import { presetsFor } from '@/lib/coverPresets'

type PoolType = 'collection' | 'fundraiser' | 'event' | 'concession'

const COVER_GRADIENTS = [
  { id: 'navy',     style: 'linear-gradient(135deg, #0D1F6E 0%, #2B5CE6 100%)' },
  { id: 'royal',    style: 'linear-gradient(135deg, #1E3A8A 0%, #3B82F6 100%)' },
  { id: 'midnight', style: 'linear-gradient(135deg, #0A0F1E 0%, #1E3A8A 100%)' },
  { id: 'ocean',    style: 'linear-gradient(135deg, #0C4A6E 0%, #38BDF8 100%)' },
  { id: 'indigo',   style: 'linear-gradient(135deg, #312E81 0%, #6366F1 100%)' },
  { id: 'steel',    style: 'linear-gradient(135deg, #1E293B 0%, #2B5CE6 100%)' },
]

const TYPES: Record<PoolType, { label: string; desc: string; icon: React.ReactNode }> = {
  collection: { label: 'Collection', desc: 'Collect a set amount from each person — dues, registration, fees', icon: <><path d="M9 2h6a1 1 0 011 1v1h2a1 1 0 011 1v15a1 1 0 01-1 1H5a1 1 0 01-1-1V5a1 1 0 011-1h2V3a1 1 0 011-1z" /><path d="M9 4h6" /><path d="M8 11h8M8 15h6" /></> },
  fundraiser: { label: 'Fundraiser', desc: 'Raise money toward a goal — any amount, GoFundMe style', icon: <path d="M20.8 4.6a5.5 5.5 0 00-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 00-7.8 7.8l1.1 1.1L12 21.2l7.8-7.7 1.1-1.1a5.5 5.5 0 000-7.8z" /> },
  event: { label: 'Event Tickets', desc: 'Sell tickets with QR codes and check-in', icon: <><path d="M3 7a2 2 0 012-2h14a2 2 0 012 2v3a2 2 0 000 4v3a2 2 0 01-2 2H5a2 2 0 01-2-2v-3a2 2 0 000-4z" /><line x1="13" y1="5" x2="13" y2="19" strokeDasharray="2 2" /></> },
  concession: { label: 'Concession Stand', desc: 'Sell items from a menu — fast checkout', icon: <><path d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4z" /><line x1="3" y1="6" x2="21" y2="6" /><path d="M16 10a4 4 0 01-8 0" /></> },
}

const DEFAULT_ORDER: PoolType[] = ['collection', 'fundraiser', 'event', 'concession']
function typeOrder(orgType: string): PoolType[] {
  const t = (orgType || '').toLowerCase()
  if (/greek|frat|soror/.test(t)) return ['collection', 'event', 'fundraiser', 'concession']
  if (/sport|team|athlet/.test(t)) return ['concession', 'event', 'collection', 'fundraiser']
  if (/school/.test(t)) return ['fundraiser', 'event', 'collection', 'concession']
  if (/nonprofit|charity|church/.test(t)) return ['fundraiser', 'event', 'collection', 'concession']
  return DEFAULT_ORDER
}

const SEARCH_SEED: Record<string, string> = { collection: 'team meeting', fundraiser: 'celebration community', event: 'event crowd', concession: 'food stand' }

interface Field { id: string; type: string; label: string; required: boolean }
const FIELD_TYPES = [
  { id: 'text', label: 'Short answer' }, { id: 'textarea', label: 'Long answer' },
  { id: 'phone', label: 'Phone' }, { id: 'email', label: 'Email' }, { id: 'date', label: 'Date' },
]

const inp: React.CSSProperties = { width: '100%', padding: '12px 14px', border: '1.5px solid #E2E8F0', borderRadius: 10, fontSize: 16, fontFamily: 'inherit', color: '#0F172A', background: '#fff', outline: 'none', boxSizing: 'border-box' }
const label: React.CSSProperties = { display: 'block', fontSize: 12.5, fontWeight: 700, color: '#0D1F6E', marginBottom: 6 }

export default function NewPoolPage() {
  const supabase = createClient()
  const router = useRouter()
  const fileRef = useRef<HTMLInputElement>(null)

  const [step, setStep] = useState(1)
  const [org, setOrg] = useState<{ id: string; slug: string; org_type: string; goal: number | null } | null>(null)
  const [type, setType] = useState<PoolType>('collection')
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState('')

  // Basics
  const [name, setName] = useState('')
  const [coverGrad, setCoverGrad] = useState('navy')
  const [coverUrl, setCoverUrl] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [coverTab, setCoverTab] = useState<'presets' | 'search' | 'upload'>('presets')
  const [searchQ, setSearchQ] = useState('')
  const [searchType, setSearchType] = useState<'photo' | 'video'>('photo')
  const [searchResults, setSearchResults] = useState<{ id: number; thumb_url: string; full_url: string; type: string }[]>([])
  const [searching, setSearching] = useState(false)

  // Type-specific
  const [amount, setAmount] = useState('')
  const [due, setDue] = useState('')
  const [everyone, setEveryone] = useState(false)
  const [goal, setGoal] = useState('')
  const [story, setStory] = useState('')
  const [eventDate, setEventDate] = useState('')
  const [eventLocation, setEventLocation] = useState('')
  const [tiers, setTiers] = useState<{ name: string; price: string; capacity: string }[]>([{ name: 'General', price: '', capacity: '' }])
  const [menu, setMenu] = useState<{ name: string; price: string; image_url?: string; description?: string; options?: { name: string; price: string }[] }[]>([{ name: '', price: '' }])
  const [imgItem, setImgItem] = useState<number | null>(null)
  const [imgQ, setImgQ] = useState('')
  const [imgResults, setImgResults] = useState<{ id: number; thumb_url: string; full_url: string; type: string }[]>([])
  const [imgBusy, setImgBusy] = useState(false)
  const imgFileRef = useRef<HTMLInputElement>(null)

  // Advanced
  const [advOpen, setAdvOpen] = useState(false)
  const [acceptCash, setAcceptCash] = useState(false)
  const [requireInfo, setRequireInfo] = useState(false)
  const [fields, setFields] = useState<Field[]>([])
  const [agreeOn, setAgreeOn] = useState(false)
  const [agreeText, setAgreeText] = useState('I certify the information above is accurate and agree to the team policies and liability waiver.')
  const [budgetAcct, setBudgetAcct] = useState('')
  const [budgetAccts, setBudgetAccts] = useState<{ id: string; name: string }[]>([])

  // Success
  const [createdSlug, setCreatedSlug] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) { router.push('/start'); return }
      const sres = await fetch('/api/session')
      const { session } = await sres.json().catch(() => ({ session: null }))
      if (!session?.org) { router.push('/start'); return }
      setOrg({ id: session.org.id, slug: session.org.slug, org_type: session.org.org_type || '', goal: session.org.fundraising_goal_amount ?? null })
      const { data: accts } = await supabase.from('budget_accounts').select('id, name').eq('org_id', session.org.id).order('created_at', { ascending: true })
      setBudgetAccts(accts || [])
    })()
  }, [])

  async function searchCovers(q: string, t: 'photo' | 'video') {
    setSearching(true); setSearchResults([])
    try { const res = await fetch(`/api/covers?q=${encodeURIComponent(q)}&type=${t}`); const data = await res.json(); setSearchResults(data.results || []) } catch { /* ignore */ }
    setSearching(false)
  }

  async function handlePhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]; if (!file) return
    setUploading(true)
    try {
      const fd = new FormData(); fd.append('file', file); fd.append('kind', 'pool')
      const res = await fetch('/api/upload', { method: 'POST', body: fd })
      const data = await res.json()
      if (res.ok && data.url) setCoverUrl(`${data.url}?t=${Date.now()}`)
    } catch { /* ignore */ }
    setUploading(false)
  }

  // tier + menu helpers
  const addTier = () => setTiers(t => t.length < 4 ? [...t, { name: '', price: '', capacity: '' }] : t)
  const updTier = (i: number, k: 'name' | 'price' | 'capacity', v: string) => setTiers(t => t.map((x, idx) => idx === i ? { ...x, [k]: v } : x))
  const delTier = (i: number) => setTiers(t => t.filter((_, idx) => idx !== i))
  const addItem = () => setMenu(m => [...m, { name: '', price: '', description: '' }])
  const updItem = (i: number, k: 'name' | 'price' | 'description', v: string) => setMenu(m => m.map((x, idx) => idx === i ? { ...x, [k]: v } : x))
  const delItem = (i: number) => setMenu(m => m.filter((_, idx) => idx !== i))
  const setItemImage = (i: number, url: string) => setMenu(m => m.map((x, idx) => idx === i ? { ...x, image_url: url } : x))
  // Optional per-item choices (variants) — e.g. Soda → Root Beer / Coke / Sprite.
  // Each choice can add to the item price (add-on), defaulting to 0.
  const addOption = (i: number) => setMenu(m => m.map((x, idx) => idx === i ? { ...x, options: [...(x.options || []), { name: '', price: '' }] } : x))
  const updOption = (i: number, j: number, k: 'name' | 'price', v: string) => setMenu(m => m.map((x, idx) => idx === i ? { ...x, options: (x.options || []).map((o, oj) => oj === j ? { ...o, [k]: v } : o) } : x))
  const delOption = (i: number, j: number) => setMenu(m => m.map((x, idx) => idx === i ? { ...x, options: (x.options || []).filter((_, oj) => oj !== j) } : x))
  async function searchItemImg(q: string) {
    setImgBusy(true); setImgResults([])
    try { const res = await fetch(`/api/covers?q=${encodeURIComponent(q || 'food')}&type=photo`); const d = await res.json(); setImgResults(d.results || []) } catch { /* ignore */ }
    setImgBusy(false)
  }
  async function uploadItemImg(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]; if (!file || imgItem === null) return
    try { const fd = new FormData(); fd.append('file', file); fd.append('kind', 'pool'); const res = await fetch('/api/upload', { method: 'POST', body: fd }); const d = await res.json(); if (res.ok && d.url) { setItemImage(imgItem, d.url); setImgItem(null) } } catch { /* ignore */ }
  }
  const addField = () => setFields(p => [...p, { id: Date.now().toString(), type: 'text', label: '', required: false }])
  const updField = (id: string, k: keyof Field, v: any) => setFields(p => p.map(f => f.id === id ? { ...f, [k]: v } : f))
  const delField = (id: string) => setFields(p => p.filter(f => f.id !== id))

  function validate(): string {
    if (!name.trim()) return 'Give your payment a name'
    if (type === 'collection' && !(parseFloat(amount) > 0)) return 'Set an amount per person'
    if (type === 'event') {
      if (!eventDate) return 'Set an event date'
      if (!tiers.some(t => t.name.trim() && parseFloat(t.price) >= 0)) return 'Add at least one ticket tier'
    }
    if (type === 'concession' && !menu.some(m => m.name.trim() && parseFloat(m.price) >= 0)) return 'Add at least one menu item'
    return ''
  }

  async function create() {
    if (!org) return
    const v = validate()
    if (v) { setErr(v); return }
    setErr(''); setLoading(true)

    const bg = COVER_GRADIENTS.find(c => c.id === coverGrad)?.style ?? COVER_GRADIENTS[0].style
    const cleanTiers = tiers.filter(t => t.name.trim() && t.price !== '').map(t => ({ name: t.name.trim(), price: parseFloat(t.price) || 0, capacity: t.capacity ? parseInt(t.capacity) : null, sold: 0 }))
    const cleanMenu = menu.filter(m => m.name.trim() && m.price !== '').map((m, i) => ({ id: String(i + 1), name: m.name.trim(), price: parseFloat(m.price) || 0, image_url: m.image_url || null, description: (m.description || '').slice(0, 60) || null, options: (m.options || []).map(o => ({ name: o.name.trim().replace(/\|/g, ''), price: parseFloat(o.price) || 0 })).filter(o => o.name), available: true }))

    const { data, error } = await supabase.from('tailgate_pools').insert({
      org_id: org.id, name: name.trim(), type,
      description: type === 'fundraiser' ? (story || null) : null,
      amount_per_person: type === 'collection' && amount ? parseFloat(amount) : null,
      target_amount: type === 'fundraiser' && goal ? parseFloat(goal) : null,
      due_date: type === 'collection' ? (due || null) : null,
      event_date: type === 'event' && eventDate ? new Date(eventDate).toISOString() : null,
      event_location: type === 'event' ? (eventLocation || null) : null,
      ticket_types: type === 'event' ? cleanTiers : [],
      ticket_capacity: type === 'event' && cleanTiers.length && cleanTiers.every(t => t.capacity != null) ? cleanTiers.reduce((s, t) => s + (t.capacity || 0), 0) : null,
      tickets_sold: 0,
      menu_items: type === 'concession' ? cleanMenu : [],
      collected_amount: 0, is_active: true,
      is_public: type === 'collection' ? !everyone : true,
      accept_cash: acceptCash,
      agreement_text: agreeOn ? agreeText : null,
      cover_gradient: coverUrl ? null : bg,
      cover_image_url: coverUrl || null,
      form_fields: requireInfo && fields.length > 0 ? fields : null,
      // Only sent when assigned, so creation works before the pool_budget_link migration runs.
      ...(budgetAcct ? { budget_account_id: budgetAcct } : {}),
      settings: { require_info: requireInfo },
    }).select('id, slug').single()

    if (error) { setErr(error.message); setLoading(false); return }
    // Make sure fundraising is on — the goal follows the rolling $500 ladder (don't store one).
    if (!org.goal) { supabase.from('orgs').update({ fundraising_enabled: true }).eq('id', org.id).then(() => {}) }
    capture('pool_created', { type, has_cover: !!coverUrl })
    setCreatedSlug(data?.slug || data?.id || null)
    setLoading(false)
    setStep(4)
  }

  if (!org) return <div style={{ padding: 60, textAlign: 'center', color: '#94A3B8', fontFamily: "'DM Sans', system-ui, sans-serif" }}>Loading…</div>

  const shareUrl = `tailgatepay.com/${org.slug}/pay/${createdSlug || ''}`
  const wrap: React.CSSProperties = { padding: '28px 24px 60px', maxWidth: 620, margin: '0 auto', fontFamily: "'DM Sans', system-ui, sans-serif" }
  const cardBox: React.CSSProperties = { background: '#fff', border: '1px solid #E8ECF4', borderRadius: 16, padding: 20, marginBottom: 16 }

  // ── STEP 1: pick type ──
  if (step === 1) return (
    <div style={wrap}>
      <Link href="/dashboard/pools" style={{ fontSize: 13, color: '#94A3B8', textDecoration: 'none' }}>← Collections</Link>
      <h1 style={{ fontSize: 24, fontWeight: 800, color: '#0D1F6E', margin: '10px 0 20px' }}>What are you collecting for?</h1>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 14 }}>
        {typeOrder(org.org_type).map(t => (
          <button key={t} onClick={() => { setType(t); setStep(2) }} style={{ textAlign: 'left', background: '#fff', border: '1.5px solid #E8ECF4', borderRadius: 16, padding: 20, cursor: 'pointer', fontFamily: 'inherit', transition: 'all 0.12s' }}>
            <div style={{ width: 46, height: 46, borderRadius: 12, background: '#EEF1FC', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 12 }}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#2B5CE6" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{TYPES[t].icon}</svg>
            </div>
            <div style={{ fontSize: 16, fontWeight: 800, color: '#0D1F6E', marginBottom: 4 }}>{TYPES[t].label}</div>
            <div style={{ fontSize: 13, color: '#64748B', lineHeight: 1.5 }}>{TYPES[t].desc}</div>
          </button>
        ))}
      </div>
    </div>
  )

  // ── STEP 4: success ──
  if (step === 4) return (
    <div style={wrap}>
      <div style={{ ...cardBox, textAlign: 'center', padding: '32px 24px' }}>
        <div style={{ width: 60, height: 60, borderRadius: '50%', background: '#ECFDF5', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', marginBottom: 14 }}>
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#059669" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
        </div>
        <h1 style={{ fontSize: 22, fontWeight: 800, color: '#0D1F6E', marginBottom: 16 }}>Your {TYPES[type].label} is live!</h1>
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 14 }}>
          <div style={{ padding: 10, background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12 }}><QRCodeCanvas value={`https://${shareUrl}`} size={140} level="M" fgColor="#0D1F6E" /></div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#F0F4FF', border: '1px solid rgba(43,92,230,0.2)', borderRadius: 10, padding: '8px 8px 8px 12px', marginBottom: 16 }}>
          <span style={{ flex: 1, fontSize: 12.5, fontWeight: 600, color: '#0D1F6E', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{shareUrl}</span>
          <button onClick={() => { navigator.clipboard.writeText(`https://${shareUrl}`); setCopied(true); setTimeout(() => setCopied(false), 2000) }} style={{ flexShrink: 0, background: '#0D1F6E', color: '#fff', border: 'none', borderRadius: 8, padding: '7px 13px', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>{copied ? 'Copied!' : 'Copy link'}</button>
        </div>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
          <a href={`https://${shareUrl}`} target="_blank" style={{ background: '#2B5CE6', color: '#fff', borderRadius: 10, padding: '11px 18px', fontSize: 13.5, fontWeight: 700, textDecoration: 'none' }}>View it →</a>
          <Link href="/dashboard/pools/new" onClick={() => window.location.reload()} style={{ border: '1.5px solid #E2E8F0', color: '#0D1F6E', borderRadius: 10, padding: '11px 18px', fontSize: 13.5, fontWeight: 700, textDecoration: 'none' }}>Create another</Link>
          <Link href="/dashboard/pools" style={{ border: '1.5px solid #E2E8F0', color: '#64748B', borderRadius: 10, padding: '11px 18px', fontSize: 13.5, fontWeight: 700, textDecoration: 'none' }}>Go to dashboard</Link>
        </div>
      </div>
    </div>
  )

  // ── STEP 2 + 3: details + advanced ──
  return (
    <div style={wrap}>
      <button onClick={() => setStep(1)} style={{ background: 'none', border: 'none', fontSize: 13, color: '#94A3B8', cursor: 'pointer', fontFamily: 'inherit', padding: 0 }}>← Pick a different type</button>
      <h1 style={{ fontSize: 22, fontWeight: 800, color: '#0D1F6E', margin: '10px 0 4px' }}>{TYPES[type].label}</h1>
      <p style={{ fontSize: 13.5, color: '#64748B', marginBottom: 20 }}>{TYPES[type].desc}</p>

      {/* Name + cover */}
      <div style={cardBox}>
        <label style={label}>Name</label>
        <input style={inp} placeholder={type === 'collection' ? 'e.g. Fall 2026 Dues' : type === 'event' ? 'e.g. Spring Formal' : 'e.g. Help us get to State'} value={name} onChange={e => setName(e.target.value)} />

        <label style={{ ...label, marginTop: 16 }}>Cover</label>
        <div style={{ height: 96, borderRadius: 12, marginBottom: 10, background: coverUrl ? `center/cover no-repeat url(${coverUrl})` : (COVER_GRADIENTS.find(c => c.id === coverGrad)?.style) }} />

        {/* Tabs */}
        <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
          {(['presets', 'search', 'upload'] as const).map(t => (
            <button key={t} onClick={() => {
              setCoverTab(t)
              if (t === 'search' && searchResults.length === 0) { const seed = `${name.trim() ? name.trim() + ' ' : ''}${SEARCH_SEED[type] || 'celebration'}`.trim(); setSearchQ(seed); searchCovers(seed, searchType) }
              if (t === 'upload') fileRef.current?.click()
            }} style={{ fontSize: 12.5, fontWeight: 700, padding: '7px 14px', borderRadius: 8, border: 'none', cursor: 'pointer', background: coverTab === t ? '#0D1F6E' : '#F0F2F7', color: coverTab === t ? '#fff' : '#64748B', fontFamily: 'inherit', textTransform: 'capitalize' }}>{t}</button>
          ))}
          <input ref={fileRef} type="file" accept="image/*,image/gif" style={{ display: 'none' }} onChange={handlePhoto} />
        </div>

        {/* Presets — branded presets + gradients */}
        {coverTab === 'presets' && (
          <div>
            {presetsFor(type).length > 0 && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, marginBottom: 8 }}>
                {presetsFor(type).map(p => (
                  <button key={p.url} onClick={() => setCoverUrl(p.url)} title={p.name} style={{ height: 56, borderRadius: 8, border: coverUrl === p.url ? '2px solid #0D1F6E' : '1px solid #E2E8F0', cursor: 'pointer', background: `center/cover no-repeat url(${p.url})` }} />
                ))}
              </div>
            )}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {COVER_GRADIENTS.map(g => (
                <button key={g.id} onClick={() => { setCoverGrad(g.id); setCoverUrl(null) }} style={{ width: 34, height: 34, borderRadius: 8, background: g.style, border: coverGrad === g.id && !coverUrl ? '2.5px solid #0D1F6E' : '2px solid #fff', cursor: 'pointer', boxShadow: '0 0 0 1px #E2E8F0' }} />
              ))}
            </div>
          </div>
        )}

        {/* Search — Pexels photos / videos */}
        {coverTab === 'search' && (
          <div>
            <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
              <input value={searchQ} onChange={e => setSearchQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') searchCovers(searchQ, searchType) }} placeholder="Search photos…" style={{ ...inp, marginBottom: 0 }} />
              <button onClick={() => searchCovers(searchQ, searchType)} style={{ flexShrink: 0, background: '#0D1F6E', color: '#fff', border: 'none', borderRadius: 10, padding: '0 16px', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>Go</button>
            </div>
            <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
              {(['photo', 'video'] as const).map(tt => (
                <button key={tt} onClick={() => { setSearchType(tt); searchCovers(searchQ || (SEARCH_SEED[type] || 'celebration'), tt) }} style={{ fontSize: 11.5, fontWeight: 700, padding: '5px 12px', borderRadius: 6, border: 'none', cursor: 'pointer', background: searchType === tt ? '#2B5CE6' : '#F0F2F7', color: searchType === tt ? '#fff' : '#64748B', fontFamily: 'inherit' }}>{tt === 'photo' ? 'Photos' : 'Videos'}</button>
              ))}
            </div>
            {searching ? (
              <div style={{ fontSize: 12.5, color: '#94A3B8', padding: 12 }}>Searching…</div>
            ) : searchResults.length === 0 ? (
              <div style={{ fontSize: 12.5, color: '#94A3B8', padding: 12 }}>No results — try another search. (Add PEXELS_API_KEY to enable.)</div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, maxHeight: 200, overflowY: 'auto' }}>
                {searchResults.map(r => {
                  const chosen = r.type === 'video' ? r.thumb_url : r.full_url
                  return (
                    <button key={r.id} onClick={() => setCoverUrl(chosen)} style={{ position: 'relative', height: 56, borderRadius: 8, border: coverUrl === chosen ? '2px solid #0D1F6E' : 'none', cursor: 'pointer', background: `center/cover no-repeat url(${r.thumb_url})` }}>
                      {r.type === 'video' && <span style={{ position: 'absolute', bottom: 3, right: 3, fontSize: 9, background: 'rgba(0,0,0,0.6)', color: '#fff', padding: '1px 4px', borderRadius: 3 }}>▶</span>}
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {/* Upload */}
        {coverTab === 'upload' && (
          <div>
            <button onClick={() => fileRef.current?.click()} style={{ width: '100%', padding: '12px', borderRadius: 10, border: '1.5px dashed #E2E8F0', background: '#FAFBFF', color: '#64748B', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>{uploading ? 'Uploading…' : 'Choose an image or GIF →'}</button>
            {coverUrl && <div style={{ fontSize: 11.5, color: '#059669', marginTop: 6 }}>Image selected.</div>}
          </div>
        )}
      </div>

      {/* Type-specific fields */}
      <div style={cardBox}>
        {type === 'collection' && (<>
          <label style={label}>Amount per person</label>
          <div style={{ position: 'relative', marginBottom: 14 }}><span style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#64748B' }}>$</span><input style={{ ...inp, paddingLeft: 26 }} type="number" placeholder="150" value={amount} onChange={e => setAmount(e.target.value)} /></div>
          <label style={label}>Due date (optional)</label>
          <input style={{ ...inp, marginBottom: 14 }} type="date" value={due} onChange={e => setDue(e.target.value)} />
          <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 13.5, color: '#475569', cursor: 'pointer' }}>
            <span>Collect from everyone (vs. anyone with the link)</span>
            <input type="checkbox" checked={everyone} onChange={e => setEveryone(e.target.checked)} />
          </label>
        </>)}

        {type === 'fundraiser' && (<>
          <label style={label}>Goal amount (optional)</label>
          <div style={{ position: 'relative', marginBottom: 4 }}><span style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#64748B' }}>$</span><input style={{ ...inp, paddingLeft: 26 }} type="number" placeholder="5,000" value={goal} onChange={e => setGoal(e.target.value)} /></div>
          <div style={{ fontSize: 12, color: '#94A3B8', marginBottom: 14 }}>Leave blank for open-ended.</div>
          <label style={label}>Story (optional)</label>
          <textarea style={{ ...inp, height: 90, resize: 'vertical' }} placeholder="Tell people why you're raising money" value={story} onChange={e => setStory(e.target.value)} />
        </>)}

        {type === 'event' && (<>
          <label style={label}>Event date &amp; time</label>
          <input style={{ ...inp, marginBottom: 14 }} type="datetime-local" value={eventDate} onChange={e => setEventDate(e.target.value)} />
          <label style={label}>Location (optional)</label>
          <input style={{ ...inp, marginBottom: 16 }} placeholder="Bridgeport High School Gym" value={eventLocation} onChange={e => setEventLocation(e.target.value)} />
          <label style={label}>Ticket tiers</label>
          {tiers.map((t, i) => (
            <div key={i} style={{ display: 'flex', gap: 8, marginBottom: 8, alignItems: 'center' }}>
              <input style={{ ...inp, flex: 2 }} placeholder="General" value={t.name} onChange={e => updTier(i, 'name', e.target.value)} />
              <div style={{ position: 'relative', flex: 1 }}><span style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#64748B' }}>$</span><input style={{ ...inp, paddingLeft: 22 }} type="number" placeholder="25" value={t.price} onChange={e => updTier(i, 'price', e.target.value)} /></div>
              <input style={{ ...inp, flex: 1 }} type="number" placeholder="Cap" value={t.capacity} onChange={e => updTier(i, 'capacity', e.target.value)} />
              {tiers.length > 1 && <button onClick={() => delTier(i)} style={{ background: 'none', border: 'none', color: '#CBD5E1', fontSize: 18, cursor: 'pointer' }}>×</button>}
            </div>
          ))}
          {tiers.length < 4 && <button onClick={addTier} style={{ width: '100%', padding: 8, borderRadius: 8, border: '1.5px dashed #E2E8F0', background: '#fff', color: '#94A3B8', fontSize: 12.5, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>+ Add tier</button>}
        </>)}

        {type === 'concession' && (<>
          <label style={label}>Menu items</label>
          {menu.map((m, i) => (
            <div key={i} style={{ marginBottom: 10 }}>
              <div style={{ display: 'flex', gap: 8, marginBottom: 6, alignItems: 'center' }}>
                <input style={{ ...inp, flex: 2, marginBottom: 0 }} placeholder="Hot Dog" value={m.name} onChange={e => updItem(i, 'name', e.target.value)} />
                <div style={{ position: 'relative', flex: 1 }}><span style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#64748B' }}>$</span><input style={{ ...inp, paddingLeft: 22, marginBottom: 0 }} type="number" placeholder="3" value={m.price} onChange={e => updItem(i, 'price', e.target.value)} /></div>
                <button type="button" title="Add image" onClick={() => { setImgItem(i); setImgQ(m.name || ''); searchItemImg(m.name || 'food') }} style={{ flexShrink: 0, width: 40, height: 40, borderRadius: 8, border: '1.5px solid #E2E8F0', cursor: 'pointer', background: m.image_url ? `center/cover no-repeat url(${m.image_url})` : '#F0F2F7', color: '#94A3B8', fontSize: 18 }}>{m.image_url ? '' : '+'}</button>
                {menu.length > 1 && <button onClick={() => delItem(i)} style={{ background: 'none', border: 'none', color: '#CBD5E1', fontSize: 18, cursor: 'pointer' }}>×</button>}
              </div>
              <input style={{ ...inp, fontSize: 13, padding: '8px 12px', marginBottom: 0 }} maxLength={60} placeholder="Short description (optional, 60 char max)" value={m.description || ''} onChange={e => updItem(i, 'description', e.target.value)} />
              {/* Optional choices (variants) — only takes up space if the group adds them */}
              {(m.options && m.options.length > 0) ? (
                <div style={{ marginTop: 8, padding: '8px 10px', background: '#FAFBFF', border: '1px solid #EEF1FC', borderRadius: 8 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#64748B', marginBottom: 6 }}>Choices — buyer picks one (add-on price optional)</div>
                  {m.options.map((opt, j) => (
                    <div key={j} style={{ display: 'flex', gap: 6, marginBottom: 5, alignItems: 'center' }}>
                      <input style={{ ...inp, fontSize: 13, padding: '7px 11px', marginBottom: 0, flex: 1 }} placeholder="e.g. Root Beer" value={opt.name} onChange={e => updOption(i, j, 'name', e.target.value)} />
                      <div style={{ position: 'relative', width: 78, flexShrink: 0 }}>
                        <span style={{ position: 'absolute', left: 8, top: '50%', transform: 'translateY(-50%)', color: '#94A3B8', fontSize: 12.5 }}>+$</span>
                        <input style={{ ...inp, fontSize: 13, padding: '7px 8px 7px 27px', marginBottom: 0, width: '100%' }} type="number" min="0" step="0.5" placeholder="0" value={opt.price} onChange={e => updOption(i, j, 'price', e.target.value)} />
                      </div>
                      <button type="button" title="Remove choice" onClick={() => delOption(i, j)} style={{ flexShrink: 0, background: 'none', border: 'none', color: '#CBD5E1', fontSize: 17, cursor: 'pointer' }}>×</button>
                    </div>
                  ))}
                  <button type="button" onClick={() => addOption(i)} style={{ background: 'none', border: 'none', color: '#2B5CE6', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', padding: '2px 0' }}>+ Add another choice</button>
                </div>
              ) : (
                <button type="button" onClick={() => addOption(i)} style={{ marginTop: 6, background: 'none', border: 'none', color: '#94A3B8', fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', padding: '2px 0' }}>+ Add choices (flavors, sizes…)</button>
              )}
            </div>
          ))}
          <button onClick={addItem} style={{ width: '100%', padding: 8, borderRadius: 8, border: '1.5px dashed #E2E8F0', background: '#fff', color: '#94A3B8', fontSize: 12.5, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>+ Add item</button>
        </>)}
      </div>

      {/* Budget account (a starting question, not buried in Advanced) */}
      {budgetAccts.length > 0 && (
        <div style={cardBox}>
          <label style={label}>Budget account</label>
          <select value={budgetAcct} onChange={e => setBudgetAcct(e.target.value)} style={inp}>
            <option value="">General balance</option>
            {budgetAccts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          <div style={{ fontSize: 11.5, color: '#94A3B8', marginTop: 6 }}>Money this collection collects is tracked under this team&apos;s budget. You can change it later.</div>
        </div>
      )}

      {/* Advanced */}
      <div style={cardBox}>
        <button onClick={() => setAdvOpen(o => !o)} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', padding: 0 }}>
          <span style={{ fontSize: 14, fontWeight: 700, color: '#0D1F6E' }}>Advanced options</span>
          <span style={{ color: '#94A3B8', transform: advOpen ? 'rotate(180deg)' : 'none' }}>▾</span>
        </button>
        {advOpen && (
          <div style={{ marginTop: 14 }}>
            <Tog label="Accept cash payments (log manually)" value={acceptCash} onChange={setAcceptCash} />
            {/* Name + email are always collected at checkout (via Stripe). This toggle adds your own questions. */}
            <Tog label="Require or answer additional questions" value={requireInfo} onChange={setRequireInfo} />
            <Tog label="Add an agreement / waiver" value={agreeOn} onChange={setAgreeOn} />
            {agreeOn && <textarea style={{ ...inp, height: 64, resize: 'vertical', marginBottom: 12 }} value={agreeText} onChange={e => setAgreeText(e.target.value)} />}
            {requireInfo && (
              <div style={{ marginTop: 4 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: '#0D1F6E', marginBottom: 8 }}>Custom fields</div>
                {fields.map(f => (
                  <div key={f.id} style={{ display: 'flex', gap: 8, marginBottom: 8, alignItems: 'center' }}>
                    <input style={{ ...inp, flex: 2 }} placeholder="Field label" value={f.label} onChange={e => updField(f.id, 'label', e.target.value)} />
                    <select style={{ ...inp, flex: 1 }} value={f.type} onChange={e => updField(f.id, 'type', e.target.value)}>{FIELD_TYPES.map(ft => <option key={ft.id} value={ft.id}>{ft.label}</option>)}</select>
                    <button onClick={() => delField(f.id)} style={{ background: 'none', border: 'none', color: '#CBD5E1', fontSize: 18, cursor: 'pointer' }}>×</button>
                  </div>
                ))}
                <button onClick={addField} style={{ width: '100%', padding: 8, borderRadius: 8, border: '1.5px dashed #E2E8F0', background: '#fff', color: '#94A3B8', fontSize: 12.5, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>+ Add field</button>
              </div>
            )}
          </div>
        )}
      </div>

      {err && <div style={{ color: '#DC2626', fontSize: 13, marginBottom: 12 }}>{err}</div>}
      <button onClick={create} disabled={loading} style={{ width: '100%', minHeight: 52, background: loading ? '#94A3B8' : '#0D1F6E', color: '#fff', border: 'none', borderRadius: 12, fontSize: 15, fontWeight: 800, cursor: loading ? 'wait' : 'pointer', fontFamily: 'inherit' }}>{loading ? 'Creating…' : `Create ${TYPES[type].label} →`}</button>

      {/* Menu item image picker */}
      {imgItem !== null && (
        <div onClick={() => setImgItem(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.5)', zIndex: 1200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div onClick={e => e.stopPropagation()} style={{ background: '#fff', borderRadius: 16, padding: 20, width: '100%', maxWidth: 420 }}>
            <div style={{ fontSize: 15, fontWeight: 800, color: '#0D1F6E', marginBottom: 12 }}>Item image</div>
            <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
              <input value={imgQ} onChange={e => setImgQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') searchItemImg(imgQ) }} placeholder="Search photos (e.g. hot dog)" style={{ ...inp, marginBottom: 0 }} />
              <button onClick={() => searchItemImg(imgQ)} style={{ flexShrink: 0, background: '#0D1F6E', color: '#fff', border: 'none', borderRadius: 10, padding: '0 14px', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>Go</button>
              <button onClick={() => imgFileRef.current?.click()} style={{ flexShrink: 0, background: '#F0F2F7', color: '#0D1F6E', border: 'none', borderRadius: 10, padding: '0 12px', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>Upload</button>
              <input ref={imgFileRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={uploadItemImg} />
            </div>
            {imgBusy ? <div style={{ fontSize: 12.5, color: '#94A3B8', padding: 12 }}>Searching…</div> : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, maxHeight: 220, overflowY: 'auto' }}>
                {imgResults.map(r => <button key={r.id} onClick={() => { setItemImage(imgItem, r.full_url); setImgItem(null) }} style={{ height: 60, borderRadius: 8, border: 'none', cursor: 'pointer', background: `center/cover no-repeat url(${r.thumb_url})` }} />)}
              </div>
            )}
            <button onClick={() => setImgItem(null)} style={{ width: '100%', marginTop: 12, padding: 10, background: 'none', border: 'none', color: '#94A3B8', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>Done</button>
          </div>
        </div>
      )}
    </div>
  )
}

function Tog({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 13.5, color: '#475569', cursor: 'pointer', marginBottom: 12 }}>
      <span>{label}</span>
      <button type="button" onClick={() => onChange(!value)} aria-label={label} style={{ width: 40, height: 24, borderRadius: 999, border: 'none', cursor: 'pointer', background: value ? '#2B5CE6' : '#CBD5E1', position: 'relative', flexShrink: 0 }}>
        <span style={{ position: 'absolute', top: 3, left: value ? 19 : 3, width: 18, height: 18, borderRadius: '50%', background: '#fff', transition: 'left 0.15s' }} />
      </button>
    </label>
  )
}
