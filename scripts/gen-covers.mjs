// scripts/gen-covers.mjs
// Generates 24 square SVG cover tiles (6 per pool type) into public/covers/
// and rewrites lib/coverPresets.ts to reference them. Run: node scripts/gen-covers.mjs

import { writeFileSync, mkdirSync } from 'fs'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(root, 'public', 'covers')
mkdirSync(OUT, { recursive: true })

const ICONS = {
  collection: 'M8 4h8a1 1 0 011 1v1h1a2 2 0 012 2v11a2 2 0 01-2 2H6a2 2 0 01-2-2V8a2 2 0 012-2h1V5a1 1 0 011-1z M9 5h6 M8 12h8 M8 16h6',
  fundraiser: 'M20.8 4.6a5.5 5.5 0 00-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 00-7.8 7.8l1.1 1.1L12 21.2l7.8-7.7 1.1-1.1a5.5 5.5 0 000-7.8z',
  event: 'M3 7a2 2 0 012-2h14a2 2 0 012 2v3a2 2 0 000 4v3a2 2 0 01-2 2H5a2 2 0 01-2-2v-3a2 2 0 000-4z M13 5v14',
  concession: 'M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4z M3 6h18 M16 10a4 4 0 01-8 0',
}
const LABEL = { collection: 'COLLECTION', fundraiser: 'FUNDRAISER', event: 'EVENT', concession: 'CONCESSION' }

// [category, title, gradientFrom, gradientTo, accent]
const TILES = [
  ['collection', 'Dues Are In',        '#0D1F6E', '#2B5CE6', '#93C5FD'],
  ['collection', 'Registration Open',  '#1E3A8A', '#3B82F6', '#BFDBFE'],
  ['collection', 'Team Fees',          '#0C4A6E', '#2B5CE6', '#7DD3FC'],
  ['collection', 'Season Pass',        '#1E293B', '#2B5CE6', '#A5B4FC'],
  ['collection', 'Pay Your Share',     '#312E81', '#4F46E5', '#C7D2FE'],
  ['collection', 'All In',             '#0D1F6E', '#1E40AF', '#93C5FD'],

  ['fundraiser', 'Reach the Goal',     '#064E3B', '#059669', '#6EE7B7'],
  ['fundraiser', 'Every Dollar Counts','#0F766E', '#14B8A6', '#99F6E4'],
  ['fundraiser', 'Fund the Future',    '#0D1F6E', '#0D9488', '#5EEAD4'],
  ['fundraiser', 'Rally Together',     '#065F46', '#10B981', '#A7F3D0'],
  ['fundraiser', 'Give Back',          '#134E4A', '#0D9488', '#5EEAD4'],
  ['fundraiser', 'Make It Happen',     '#0D1F6E', '#059669', '#6EE7B7'],

  ['event',      'Game Day',           '#312E81', '#7C3AED', '#C4B5FD'],
  ['event',      'Big Night',          '#1E1B4B', '#6366F1', '#A5B4FC'],
  ['event',      'Save the Date',      '#4C1D95', '#8B5CF6', '#DDD6FE'],
  ['event',      'Get Your Tickets',   '#3730A3', '#6D28D9', '#C4B5FD'],
  ['event',      'Under the Lights',   '#1E1B4B', '#7C3AED', '#C4B5FD'],
  ['event',      'The Main Event',     '#0D1F6E', '#6366F1', '#A5B4FC'],

  ['concession', 'Grab a Bite',        '#92400E', '#F59E0B', '#FCD34D'],
  ['concession', 'Snack Bar',          '#7C2D12', '#EA580C', '#FDBA74'],
  ['concession', 'Concession Stand',   '#0D1F6E', '#D97706', '#FCD34D'],
  ['concession', 'Bake Sale',          '#9A3412', '#FB923C', '#FED7AA'],
  ['concession', 'Hot & Fresh',        '#B45309', '#F59E0B', '#FDE68A'],
  ['concession', 'Fuel Up',            '#78350F', '#F97316', '#FDBA74'],
]

function wrap(title) {
  if (title.length <= 11 || !title.includes(' ')) return [title]
  const w = title.split(' ')
  let best = 1, diff = Infinity
  for (let i = 1; i < w.length; i++) {
    const d = Math.abs(w.slice(0, i).join(' ').length - w.slice(i).join(' ').length)
    if (d < diff) { diff = d; best = i }
  }
  return [w.slice(0, best).join(' '), w.slice(best).join(' ')]
}

function svg([cat, title, from, to, accent]) {
  const lines = wrap(title)
  const startY = lines.length === 2 ? 466 : 512
  const titleSvg = lines.map((l, i) =>
    `<text x="50" y="${startY + i * 60}" font-family="'DM Sans',system-ui,sans-serif" font-size="56" font-weight="800" fill="#ffffff">${l}</text>`
  ).join('\n  ')
  const pillW = LABEL[cat].length * 10.5 + 28
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600" fill="none">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient>
    <radialGradient id="h" cx="0.28" cy="0.2" r="0.95"><stop offset="0" stop-color="#ffffff" stop-opacity="0.16"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></radialGradient>
    <linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0.4" stop-color="#000000" stop-opacity="0"/><stop offset="1" stop-color="#000000" stop-opacity="0.5"/></linearGradient>
  </defs>
  <rect width="600" height="600" fill="url(#g)"/>
  <circle cx="505" cy="100" r="125" fill="#ffffff" opacity="0.06"/>
  <circle cx="545" cy="545" r="175" fill="#ffffff" opacity="0.05"/>
  <circle cx="78" cy="425" r="44" fill="${accent}" opacity="0.32"/>
  <circle cx="160" cy="140" r="16" fill="${accent}" opacity="0.55"/>
  <g transform="translate(235 165) scale(15)" stroke="#ffffff" stroke-opacity="0.11" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="${ICONS[cat]}"/></g>
  <rect width="600" height="600" fill="url(#h)"/>
  <rect width="600" height="600" fill="url(#s)"/>
  <g transform="translate(48 50)"><rect width="${pillW.toFixed(0)}" height="30" rx="8" fill="#ffffff" fill-opacity="0.2"/><text x="14" y="20" font-family="'DM Sans',system-ui,sans-serif" font-size="13" font-weight="800" letter-spacing="2" fill="#ffffff">${LABEL[cat]}</text></g>
  ${titleSvg}
</svg>`
}

const presets = { collection: [], fundraiser: [], event: [], concession: [] }
const seen = {}
for (const t of TILES) {
  const cat = t[0]
  seen[cat] = (seen[cat] || 0) + 1
  const file = `${cat}-${seen[cat]}.svg`
  writeFileSync(join(OUT, file), svg(t))
  presets[cat].push({ name: t[1], url: `/covers/${file}` })
}

const body = `// lib/coverPresets.ts
// Branded preset covers per pool type. 24 square SVG tiles live in /public/covers/
// (generated by scripts/gen-covers.mjs). Sean can also upload custom designs to the
// Supabase Storage 'pool-covers' bucket and add their URLs here.

export interface CoverPreset { name: string; url: string }

export const COVER_PRESETS: Record<string, CoverPreset[]> = ${JSON.stringify(presets, null, 2)}

export function presetsFor(type: string): CoverPreset[] {
  return COVER_PRESETS[type] || []
}
`
writeFileSync(join(root, 'lib', 'coverPresets.ts'), body)
console.log(`Wrote ${TILES.length} covers + lib/coverPresets.ts`)
