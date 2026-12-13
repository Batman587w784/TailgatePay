'use client'
// components/ConcessionMenu.tsx — dashboard menu editor for concession pools.
// Add/remove items, edit name/price/description (60 char), set images, save to menu_items.

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'

const inp: React.CSSProperties = { padding: '9px 11px', border: '1.5px solid #E2E8F0', borderRadius: 9, fontSize: 14, fontFamily: 'inherit', color: '#0F172A', background: '#fff', outline: 'none', boxSizing: 'border-box' }

export function ConcessionMenu({ poolId, initial }: { poolId: string; initial: any[] }) {
  const supabase = createClient()
  const [items, setItems] = useState<any[]>(Array.isArray(initial) ? initial : [])
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const [imgIdx, setImgIdx] = useState<number | null>(null)
  const [imgQ, setImgQ] = useState('')
  const [imgResults, setImgResults] = useState<any[]>([])
  const [imgBusy, setImgBusy] = useState(false)

  const upd = (i: number, k: string, v: any) => setItems(arr => arr.map((x, idx) => idx === i ? { ...x, [k]: v } : x))
  const add = () => setItems(arr => [...arr, { id: `n${arr.length}_${arr.reduce((s, x) => s + (x.name ? 1 : 0), 0)}`, name: '', price: 0, description: '', image_url: null, available: true }])
  const del = (i: number) => setItems(arr => arr.filter((_, idx) => idx !== i))
  // Optional per-item choices (variants) — e.g. Soda → Root Beer / Coke / Sprite.
  // Each choice can add to the item price (add-on, default 0). Legacy string choices are normalized on edit.
  const addOpt = (i: number) => setItems(arr => arr.map((x, idx) => idx === i ? { ...x, options: [...(x.options || []), { name: '', price: '' }] } : x))
  const updOpt = (i: number, j: number, k: 'name' | 'price', v: string) => setItems(arr => arr.map((x, idx) => idx === i ? { ...x, options: (x.options || []).map((o: any, oj: number) => { const base = typeof o === 'string' ? { name: o, price: '' } : { name: o?.name || '', price: o?.price ?? '' }; return oj === j ? { ...base, [k]: v } : base }) } : x))
  const delOpt = (i: number, j: number) => setItems(arr => arr.map((x, idx) => idx === i ? { ...x, options: (x.options || []).filter((_: any, oj: number) => oj !== j) } : x))

  async function searchImg(q: string) {
    setImgBusy(true); setImgResults([])
    try { const r = await fetch(`/api/covers?q=${encodeURIComponent(q || 'food')}&type=photo`); const d = await r.json(); setImgResults(d.results || []) } catch { /* ignore */ }
    setImgBusy(false)
  }
  async function uploadImg(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; if (!f || imgIdx === null) return
    try { const fd = new FormData(); fd.append('file', f); fd.append('kind', 'pool'); const r = await fetch('/api/upload', { method: 'POST', body: fd }); const d = await r.json(); if (r.ok && d.url) { upd(imgIdx, 'image_url', d.url); setImgIdx(null) } } catch { /* ignore */ }
  }
  async function save() {
    setSaving(true)
    const clean = items.filter(m => (m.name || '').trim()).map((m, i) => ({ id: m.id || String(i + 1), name: m.name.trim(), price: Number(m.price) || 0, description: (m.description || '').slice(0, 60) || null, options: Array.isArray(m.options) ? m.options.map((o: any) => ({ name: (typeof o === 'string' ? o : (o?.name || '')).trim().replace(/\|/g, ''), price: typeof o === 'string' ? 0 : (parseFloat(o?.price) || 0) })).filter((o: any) => o.name) : [], image_url: m.image_url || null, available: m.available !== false }))
    await supabase.from('tailgate_pools').update({ menu_items: clean }).eq('id', poolId)
    setItems(clean); setSaving(false); setSaved(true); setTimeout(() => setSaved(false), 2000)
  }

  return (
    <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, padding: 20, marginBottom: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
        <div style={{ fontSize: 15, fontWeight: 800, color: '#0D1F6E' }}>Menu</div>
        <button onClick={save} disabled={saving} style={{ background: saved ? '#059669' : '#0D1F6E', color: '#fff', border: 'none', borderRadius: 8, padding: '8px 16px', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>{saved ? '✓ Saved' : saving ? 'Saving…' : 'Save menu'}</button>
      </div>

      {items.map((m, i) => (
        <div key={i} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '10px 0', borderBottom: '1px solid #F1F5F9' }}>
          <button type="button" onClick={() => { setImgIdx(i); setImgQ(m.name || ''); searchImg(m.name || 'food') }} title="Set image" style={{ flexShrink: 0, width: 52, height: 52, borderRadius: 9, border: '1.5px solid #E2E8F0', cursor: 'pointer', background: m.image_url ? `center/cover no-repeat url(${m.image_url})` : '#F0F2F7', color: '#94A3B8', fontSize: 18 }}>{m.image_url ? '' : '+'}</button>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', gap: 8, marginBottom: 6 }}>
              <input style={{ ...inp, flex: 1, minWidth: 0 }} placeholder="Item name" value={m.name || ''} onChange={e => upd(i, 'name', e.target.value)} />
              <div style={{ position: 'relative', width: 84, flexShrink: 0 }}><span style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#64748B' }}>$</span><input style={{ ...inp, paddingLeft: 22, width: '100%' }} type="number" placeholder="0" value={m.price ?? ''} onChange={e => upd(i, 'price', e.target.value)} /></div>
            </div>
            <input style={{ ...inp, width: '100%', fontSize: 13 }} maxLength={60} placeholder="Short description (optional, 60 char max)" value={m.description || ''} onChange={e => upd(i, 'description', e.target.value)} />
            {/* Optional choices (variants) — only takes up space if added */}
            {(Array.isArray(m.options) && m.options.length > 0) ? (
              <div style={{ marginTop: 8, padding: '8px 10px', background: '#FAFBFF', border: '1px solid #EEF1FC', borderRadius: 8 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#64748B', marginBottom: 6 }}>Choices — buyer picks one (add-on price optional)</div>
                {m.options.map((opt: any, j: number) => {
                  const oName = typeof opt === 'string' ? opt : (opt?.name || '')
                  const oPrice = typeof opt === 'string' ? '' : (opt?.price ?? '')
                  return (
                  <div key={j} style={{ display: 'flex', gap: 6, marginBottom: 5, alignItems: 'center' }}>
                    <input style={{ ...inp, fontSize: 13, padding: '7px 11px', flex: 1, minWidth: 0 }} placeholder="e.g. Root Beer" value={oName} onChange={e => updOpt(i, j, 'name', e.target.value)} />
                    <div style={{ position: 'relative', width: 72, flexShrink: 0 }}>
                      <span style={{ position: 'absolute', left: 8, top: '50%', transform: 'translateY(-50%)', color: '#94A3B8', fontSize: 12.5 }}>+$</span>
                      <input style={{ ...inp, fontSize: 13, padding: '7px 8px 7px 27px', width: '100%' }} type="number" min="0" step="0.5" placeholder="0" value={oPrice} onChange={e => updOpt(i, j, 'price', e.target.value)} />
                    </div>
                    <button type="button" title="Remove choice" onClick={() => delOpt(i, j)} style={{ flexShrink: 0, background: 'none', border: 'none', color: '#CBD5E1', fontSize: 17, cursor: 'pointer' }}>×</button>
                  </div>
                  )
                })}
                <button type="button" onClick={() => addOpt(i)} style={{ background: 'none', border: 'none', color: '#2B5CE6', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', padding: '2px 0' }}>+ Add another choice</button>
              </div>
            ) : (
              <button type="button" onClick={() => addOpt(i)} style={{ display: 'block', marginTop: 6, background: 'none', border: 'none', color: '#94A3B8', fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', padding: '2px 0' }}>+ Add choices (flavors, sizes…)</button>
            )}
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#475569', marginTop: 8, cursor: 'pointer' }}>
              <input type="checkbox" checked={m.available !== false} onChange={e => upd(i, 'available', e.target.checked)} /> Available
            </label>
          </div>
          <button onClick={() => del(i)} title="Remove" style={{ flexShrink: 0, background: 'none', border: 'none', color: '#CBD5E1', fontSize: 20, cursor: 'pointer' }}>×</button>
        </div>
      ))}

      <button onClick={add} style={{ width: '100%', marginTop: 12, padding: 9, borderRadius: 8, border: '1.5px dashed #E2E8F0', background: '#fff', color: '#94A3B8', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>+ Add item</button>

      {imgIdx !== null && (
        <div onClick={() => setImgIdx(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.5)', zIndex: 1200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, fontFamily: "'DM Sans', system-ui, sans-serif" }}>
          <div onClick={e => e.stopPropagation()} style={{ background: '#fff', borderRadius: 16, padding: 20, width: '100%', maxWidth: 420 }}>
            <div style={{ fontSize: 15, fontWeight: 800, color: '#0D1F6E', marginBottom: 12 }}>Item image</div>
            <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
              <input value={imgQ} onChange={e => setImgQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') searchImg(imgQ) }} placeholder="Search photos…" style={{ ...inp, flex: 1 }} />
              <button onClick={() => searchImg(imgQ)} style={{ flexShrink: 0, background: '#0D1F6E', color: '#fff', border: 'none', borderRadius: 9, padding: '0 14px', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>Go</button>
              <label style={{ flexShrink: 0, background: '#F0F2F7', color: '#0D1F6E', borderRadius: 9, padding: '9px 12px', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>Upload<input type="file" accept="image/*" style={{ display: 'none' }} onChange={uploadImg} /></label>
            </div>
            {imgBusy ? <div style={{ fontSize: 12.5, color: '#94A3B8', padding: 12 }}>Searching…</div> : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, maxHeight: 220, overflowY: 'auto' }}>
                {imgResults.map(r => <button key={r.id} onClick={() => { upd(imgIdx, 'image_url', r.full_url); setImgIdx(null) }} style={{ height: 60, borderRadius: 8, border: 'none', cursor: 'pointer', background: `center/cover no-repeat url(${r.thumb_url})` }} />)}
              </div>
            )}
            <button onClick={() => setImgIdx(null)} style={{ width: '100%', marginTop: 12, padding: 10, background: 'none', border: 'none', color: '#94A3B8', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>Done</button>
          </div>
        </div>
      )}
    </div>
  )
}
