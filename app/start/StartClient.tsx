'use client'
// app/start/StartClient.tsx

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import Image from 'next/image'
import { capture, identify } from '@/lib/posthog'
import { identifyUser } from '@/lib/fullstory'
import { defaultFundraisingDescription, defaultPoolName, DEFAULT_POOL_GIF } from '@/lib/goals'

// ─────────────────────────────────────────────────────────────────
// TYPES
// ─────────────────────────────────────────────────────────────────
type OrgType = 'sports' | 'school_booster' | 'greek' | 'community' | 'nonprofit' | 'other'
type SportSubType = 'team' | 'league' | ''

interface SeasonCounts {
  fall: number | ''
  winter: number | ''
  spring: number | ''
  summer: number | ''
}

interface FormState {
  phone: string
  firstName: string
  lastName: string
  email: string
  orgType: OrgType | ''
  orgName: string
  slug: string
  zip: string
  city: string
  state: string
  heard: string
  sportSubType: SportSubType
  selectedSports: string[]
  seasonCounts: SeasonCounts
  hasOtherSeasons: boolean | null
  schoolLevel: string
  greekType: string
  greekCouncil: string
  university: string
  chapterSize: number | ''
  ifcGroupSize: number | ''
  fundraisingSeason: string
  communityType: string
  communitySize: string
  nonprofitScope: string
  audienceReach: string
  otherDescription: string
  otherReach: string
  activeSeasonsOverride: string[] | null  // null = use auto-detected, array = user customized
}

// ─────────────────────────────────────────────────────────────────
// DATA
// ─────────────────────────────────────────────────────────────────
const SPORTS_LIST = [
  { id: 'football', name: 'Football', seasons: ['fall'] },
  { id: 'soccer', name: 'Soccer', seasons: ['fall', 'spring'] },
  { id: 'basketball', name: 'Basketball', seasons: ['winter', 'spring'] },
  { id: 'baseball', name: 'Baseball', seasons: ['spring', 'summer'] },
  { id: 'softball', name: 'Softball', seasons: ['spring', 'summer'] },
  { id: 'volleyball', name: 'Volleyball', seasons: ['fall', 'winter'] },
  { id: 'lacrosse', name: 'Lacrosse', seasons: ['spring'] },
  { id: 'hockey', name: 'Hockey', seasons: ['winter'] },
  { id: 'swimming', name: 'Swimming', seasons: ['winter', 'spring'] },
  { id: 'track', name: 'Track & Field', seasons: ['spring'] },
  { id: 'wrestling', name: 'Wrestling', seasons: ['winter'] },
  { id: 'cheerleading', name: 'Cheerleading', seasons: ['fall', 'winter', 'spring'] },
  { id: 'gymnastics', name: 'Gymnastics', seasons: ['winter', 'spring'] },
  { id: 'cross_country', name: 'Cross Country', seasons: ['fall'] },
  { id: 'tennis', name: 'Tennis', seasons: ['fall', 'spring'] },
  { id: 'golf', name: 'Golf', seasons: ['spring', 'summer'] },
  { id: 'other', name: 'Other', seasons: ['fall', 'winter', 'spring', 'summer'] },
]

const ORG_TYPES = [
  { id: 'sports',         name: 'Sports',                sub: 'Team or league — any sport' },
  { id: 'school_booster', name: 'School / Booster Club', sub: 'K-12, college, parent orgs' },
  { id: 'greek',          name: 'Greek Life',            sub: 'Fraternity / sorority' },
  { id: 'community',      name: 'Community Org',         sub: 'HOA, civic, ministry, neighborhood' },
  { id: 'nonprofit',      name: 'Nonprofit',             sub: 'Registered 501(c) organizations' },
  { id: 'other',          name: 'Other',                 sub: 'Tell us what you are' },
]

const HEARD_OPTIONS = [
  'Friend or teammate', 'Coach or admin', 'Social media', 'Cold call / outreach',
  'Google search', 'AI recommendation', 'App store', 'Word of mouth',
  'Email or newsletter', 'Sports event or tournament', 'Conference or expo', 'Other',
]

const SEASON_QUICK = ['15', '25', '50', '75', '100', '150', '200', '300', '500', '750', '1,000+']
const SEASON_LABELS: Record<string, string> = { fall: 'Fall', winter: 'Winter', spring: 'Spring', summer: 'Summer' }

// ─────────────────────────────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────────────────────────────
function toSlug(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

function formatPhone(raw: string) {
  const d = raw.replace(/\D/g, '')
  if (!d) return ''
  if (d.length <= 3) return `(${d}`
  if (d.length <= 6) return `(${d.slice(0, 3)}) ${d.slice(3)}`
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6, 10)}`
}

async function lookupZip(zip: string) {
  try {
    const res = await fetch(`https://api.zippopotam.us/us/${zip}`)
    if (!res.ok) return null
    const data = await res.json()
    return { city: data.places[0]['place name'], state: data.places[0]['state abbreviation'] }
  } catch { return null }
}

function getRelevantSeasons(selectedSports: string[]): string[] {
  const all = new Set<string>()
  selectedSports.forEach(id => {
    SPORTS_LIST.find(s => s.id === id)?.seasons.forEach(s => all.add(s))
  })
  return ['fall', 'winter', 'spring', 'summer'].filter(s => all.has(s))
}

// ─────────────────────────────────────────────────────────────────
// COMPONENT
// ─────────────────────────────────────────────────────────────────
export default function StartClient() {
  const router = useRouter()
  const supabase = createClient()

  // Steps: 1=phone, 2=otp, 3=name, 4=orgType+details, 5=location+heard, 6=create
  const [step, setStep] = useState(1)
  const TOTAL_STEPS = 8

  const [loading, setLoading] = useState(false)
  const [otpError, setOtpError] = useState(false)
  const [otp, setOtp] = useState(['', '', '', '', '', ''])
  const [logoUrl, setLogoUrl] = useState<string | null>(null)
  const [logoUploading, setLogoUploading] = useState(false)

  const [form, setForm] = useState<FormState>({
    phone: '', firstName: '', lastName: '', email: '',
    orgType: '', orgName: '', slug: '', zip: '', city: '', state: '', heard: '',
    sportSubType: '', selectedSports: [], seasonCounts: { fall: '', winter: '', spring: '', summer: '' },
    hasOtherSeasons: null, schoolLevel: '',
    greekType: '', greekCouncil: '', university: '', chapterSize: '', ifcGroupSize: '', fundraisingSeason: '',
    communityType: '', communitySize: '',
    nonprofitScope: '', audienceReach: '',
    otherDescription: '', otherReach: '', activeSeasonsOverride: null,
  })

  const set = (key: keyof FormState, value: any) =>
    setForm(prev => ({ ...prev, [key]: value }))

  const toggleSport = (id: string) => {
    setForm(prev => ({
      ...prev,
      selectedSports: prev.selectedSports.includes(id)
        ? prev.selectedSports.filter(s => s !== id)
        : [...prev.selectedSports, id],
    }))
  }

  // Already logged in? Don't show the phone screen again — send them to their
  // dashboard if they have an org, or straight into onboarding if they don't.
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user || cancelled) return
      const { data: owned } = await supabase.from('orgs').select('id').eq('owner_id', user.id).maybeSingle()
      if (owned) { router.replace('/dashboard'); return }
      const { data: member } = await supabase.from('org_members').select('id').eq('user_id', user.id).eq('status', 'active').maybeSingle()
      if (member) { router.replace('/dashboard'); return }
      if (!cancelled) setStep(3) // logged in but no org yet → skip phone/OTP
    })()
    return () => { cancelled = true }
  }, [])

  // ── Auth ───────────────────────────────────────────────────────
  async function handlePhone() {
    const digits = form.phone.replace(/\D/g, '')
    if (digits.length < 10) return
    setLoading(true)
    const { error } = await supabase.auth.signInWithOtp({ phone: '+1' + digits })
    setLoading(false)
    if (error) { alert('Could not send code: ' + error.message); return }
    setStep(2)
  }

  async function handleOTP() {
    const code = otp.join('')
    if (code.length < 6) return
    setLoading(true)
    const { error, data } = await supabase.auth.verifyOtp({
      phone: '+1' + form.phone.replace(/\D/g, ''),
      token: code, type: 'sms',
    })
    if (error) { setOtpError(true); setLoading(false); return }
    setOtpError(false)

    // Check if this user already has an org → skip onboarding
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (user) {
        const { data: existingOrg } = await supabase
          .from('orgs').select('id').eq('owner_id', user.id).single()
        if (existingOrg) {
          window.location.href = '/dashboard'
          return
        }
      }
    } catch {}

    setLoading(false)
    setStep(3)
  }

  function handleOtpInput(index: number, value: string) {
    const digit = value.replace(/\D/g, '').slice(0, 1)
    const next = [...otp]; next[index] = digit; setOtp(next)
    if (digit && index < 5) document.getElementById(`oc${index + 1}`)?.focus()
  }

  function handleOtpKey(index: number, e: React.KeyboardEvent) {
    if (e.key === 'Backspace' && !otp[index] && index > 0) {
      const next = [...otp]; next[index - 1] = ''; setOtp(next)
      document.getElementById(`oc${index - 1}`)?.focus()
    }
  }

  function handleOtpPaste(e: React.ClipboardEvent) {
    e.preventDefault()
    const text = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6)
    const next = ['', '', '', '', '', '']
    for (let i = 0; i < text.length; i++) next[i] = text[i]
    setOtp(next)
    document.getElementById(`oc${Math.min(text.length, 5)}`)?.focus()
  }

  async function handleZip(value: string) {
    set('zip', value)
    if (value.length === 5) {
      const result = await lookupZip(value)
      if (result) { set('city', result.city); set('state', result.state) }
    } else { set('city', ''); set('state', '') }
  }

  // ── Logo upload (optional) ────────────────────────────────────
  // Resize to max 400px and re-encode as WebP in the browser, then store in the
  // 'org-assets' bucket via the upload API's onboarding path (no org needed yet).
  async function handleLogoFile(file: File) {
    if (!file || !file.type.startsWith('image/')) return
    setLogoUploading(true)
    try {
      const webp = await resizeToWebp(file, 400)
      const fd = new FormData()
      fd.append('file', webp, 'logo.webp')
      fd.append('kind', 'onboarding')
      const res = await fetch('/api/upload', { method: 'POST', body: fd })
      const json = await res.json()
      if (json.url) setLogoUrl(json.url)
      else alert(json.error || 'Upload failed — you can add a logo later')
    } catch {
      alert('Upload failed — you can add a logo later')
    } finally {
      setLogoUploading(false)
    }
  }

  function resizeToWebp(file: File, max: number): Promise<Blob> {
    return new Promise((resolve, reject) => {
      const img = document.createElement('img')
      const url = URL.createObjectURL(file)
      img.onload = () => {
        URL.revokeObjectURL(url)
        const scale = Math.min(1, max / Math.max(img.width, img.height))
        const w = Math.round(img.width * scale), h = Math.round(img.height * scale)
        const canvas = document.createElement('canvas')
        canvas.width = w; canvas.height = h
        const ctx = canvas.getContext('2d')
        if (!ctx) return reject(new Error('no canvas'))
        ctx.drawImage(img, 0, 0, w, h)
        canvas.toBlob(b => b ? resolve(b) : reject(new Error('encode failed')), 'image/webp', 0.9)
      }
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('bad image')) }
      img.src = url
    })
  }

  // ── Validation ────────────────────────────────────────────────
  // Step 4: org type + preliminary questions only (no reach/size yet)
  function step4Valid(): boolean {
    const t = form.orgType
    if (!t) return false
    if (t === 'sports') return form.sportSubType !== '' && form.selectedSports.length > 0
    if (t === 'school_booster') return form.schoolLevel !== ''
    if (t === 'greek') return form.greekType !== '' && form.greekCouncil !== '' && form.university.trim() !== '' && form.fundraisingSeason !== ''
    if (t === 'community') return form.communityType !== ''
    if (t === 'nonprofit') return form.nonprofitScope !== ''
    if (t === 'other') return form.otherDescription.trim() !== ''
    return false
  }

  // Step 5: reach / size estimates
  function step5Valid(): boolean {
    const t = form.orgType
    if (t === 'sports') return true
    if (t === 'school_booster') return true
    if (t === 'greek') return form.chapterSize !== ''
    if (t === 'community') return form.communitySize !== ''
    if (t === 'nonprofit') return form.audienceReach !== ''
    if (t === 'other') return form.otherReach !== ''
    return true
  }

  // ── Create ────────────────────────────────────────────────────
  async function handleCreate() {
    setLoading(true)
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { alert('Session expired — please start over'); setStep(1); setLoading(false); return }

    await supabase.from('users').upsert({ id: user.id, phone: form.phone.replace(/\D/g, ''), email: form.email || null })

    const { error } = await supabase.from('orgs').insert({
      name: form.orgName, slug: form.slug, owner_id: user.id,
      org_type: form.orgType, zip: form.zip, city: form.city, state_abbr: form.state,
      heard_from: form.heard || null, is_active: true, details: buildDetails(),
      // Donations set up automatically — a baseline description. The goal is left unset
      // so it follows the rolling $500 ladder (GoFundMe-style) until the org sets a fixed
      // one, which then overrides the ladder.
      fundraising_description: defaultFundraisingDescription(form.orgName),
      fundraising_goal_amount: null,
      fundraising_enabled: true, donations_enabled: true,
      logo_url: logoUrl,
    })
    if (error) { alert('Something went wrong: ' + error.message); setLoading(false); return }

    const { data: org } = await supabase.from('orgs').select('id').eq('slug', form.slug).single()
    if (org) {
      await supabase.from('org_members').insert({ org_id: org.id, user_id: user.id, role: 'admin' })

      // Default "General Fund" pool — a real working fundraiser that accepts donations
      // immediately. No fixed target_amount: the goal follows the org's rolling ladder.
      // Cover = the logo if uploaded, else a friendly "let's get started" GIF. Seeded with
      // one greyed sample-supporter row (is_sample → never counted, removed on the first
      // real payment). Non-fatal if the default_pool migration hasn't run yet.
      const { data: pool } = await supabase.from('tailgate_pools').insert({
        org_id: org.id, name: defaultPoolName(form.orgName), type: 'fundraiser',
        description: defaultFundraisingDescription(form.orgName),
        target_amount: null, collected_amount: 0, is_active: true, is_public: true,
        cover_image_url: logoUrl || DEFAULT_POOL_GIF, cover_gradient: null,
        // The one pool whose payments roll up into the org's HEADLINE fundraising total.
        is_default_fund: true,
      }).select('id').single()
      if (pool) {
        await supabase.from('pool_contributors').insert({
          pool_id: pool.id, name: 'Sample Supporter', status: 'paid',
          amount_due: 25, amount_paid: 25, is_sample: true,
          paid_at: new Date().toISOString(),
        })
      }
      await supabase.from('orgs').update({ default_pool_created: true }).eq('id', org.id)

      // Referral token + attribution (non-fatal if the sprint4_referrals migration isn't run yet).
      const referralToken = Math.random().toString(36).slice(2, 10)
      let referredByOrgId: string | null = null
      const refTok = new URLSearchParams(window.location.search).get('ref')
      if (refTok) {
        const { data: refOrg } = await supabase.from('orgs').select('id').eq('referral_token', refTok).maybeSingle()
        referredByOrgId = refOrg?.id ?? null
      }
      await supabase.from('orgs').update({ referral_token: referralToken, referred_by_org_id: referredByOrgId }).eq('id', org.id)

      identify(user.id, { org_type: form.orgType, city: form.city, state: form.state })
      identifyUser(user.id, { orgName: form.orgName, orgType: form.orgType, role: 'owner' })
      capture('org_created', { org_type: form.orgType, city: form.city, state: form.state })

      if (form.email) {
        fetch('/api/email', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'welcome', to: form.email, data: { orgName: form.orgName } }) }).catch(() => {})
      }
    }

    setLoading(false)
    router.push('/dashboard')
  }

  function buildDetails() {
    const t = form.orgType
    if (t === 'sports') return { subType: form.sportSubType, sports: form.selectedSports, activeSeasons: form.activeSeasonsOverride ?? ['fall','winter','spring','summer'].filter(s => form.selectedSports.flatMap(id => { const sp = [{ id: 'football', seasons: ['fall'] },{ id: 'soccer', seasons: ['fall','spring'] },{ id: 'basketball', seasons: ['winter','spring'] },{ id: 'baseball', seasons: ['spring','summer'] },{ id: 'softball', seasons: ['spring','summer'] },{ id: 'volleyball', seasons: ['fall','winter'] },{ id: 'lacrosse', seasons: ['spring'] },{ id: 'hockey', seasons: ['winter'] },{ id: 'swimming', seasons: ['winter','spring'] },{ id: 'track', seasons: ['spring'] },{ id: 'wrestling', seasons: ['winter'] },{ id: 'cheerleading', seasons: ['fall','winter','spring'] },{ id: 'gymnastics', seasons: ['winter','spring'] },{ id: 'cross_country', seasons: ['fall'] },{ id: 'tennis', seasons: ['fall','spring'] },{ id: 'golf', seasons: ['spring','summer'] },{ id: 'other', seasons: ['fall','winter','spring','summer'] }]; return sp.find(x => x.id === id)?.seasons ?? [] }).includes(s)), seasonCounts: form.seasonCounts }
    if (t === 'school_booster') return { level: form.schoolLevel }
    if (t === 'greek') return { type: form.greekType, council: form.greekCouncil, university: form.university, chapterSize: form.chapterSize, ifcGroupSize: form.ifcGroupSize, fundraisingSeason: form.fundraisingSeason }
    if (t === 'community') return { type: form.communityType, size: form.communitySize }
    if (t === 'nonprofit') return { scope: form.nonprofitScope, reach: form.audienceReach }
    if (t === 'other') return { description: form.otherDescription, reach: form.otherReach }
    return {}
  }

  // ─────────────────────────────────────────────────────────────
  // REUSABLE TILES
  // ─────────────────────────────────────────────────────────────
  const Tile = ({ label, sub, selected, onClick }: { label: string; sub?: string; selected: boolean; onClick: () => void }) => (
    <div className={`org-tile${selected ? ' sel' : ''}`} onClick={onClick}>
      <div className="ot-name">{label}</div>
      {sub && <div className="ot-sub">{sub}</div>}
    </div>
  )

  const SmallTile = ({ label, selected, onClick }: { label: string; selected: boolean; onClick: () => void }) => (
    <div className={`sp-tile${selected ? ' sel' : ''}`} onClick={onClick}>
      <div className="sp-name">{label}</div>
    </div>
  )

  // Chip-style button grid — used for all size/reach selectors
  const ChipGrid = ({ options, value, onChange }: { options: string[]; value: string; onChange: (v: string) => void }) => (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
      {options.map(o => (
        <button key={o} type="button" onClick={() => onChange(o)} style={{
          padding: '6px 14px', borderRadius: 8, border: '1.5px solid',
          borderColor: value === o ? '#2B5CE6' : '#E2E8F0',
          background: value === o ? '#F0F4FF' : '#fff',
          color: value === o ? '#0D1F6E' : '#64748B',
          fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
          transition: 'all 0.12s',
        }}>{o}</button>
      ))}
    </div>
  )

  // Season picker — toggle seasons + chips + zero + custom input
  const SeasonPicker = () => {
    const ALL_SEASONS = ['fall', 'winter', 'spring', 'summer']
    const autoSeasons = getRelevantSeasons(form.selectedSports)
    // If user has customized, use their override; otherwise use auto-detected
    const activeSeasons: string[] = form.activeSeasonsOverride ?? autoSeasons

    const toggleSeason = (s: string) => {
      const current = activeSeasons
      const next = current.includes(s) ? current.filter(x => x !== s) : [...current, s].filter((x, i, a) => typeof x === 'string' && a.indexOf(x) === i) as string[]
      // Keep order: fall, winter, spring, summer
      const ordered = ALL_SEASONS.filter(x => next.includes(x))
      set('activeSeasonsOverride', ordered)
    }

    // Simpler toggle
    const handleToggle = (s: string) => {
      const next = activeSeasons.includes(s)
        ? activeSeasons.filter(x => x !== s)
        : ALL_SEASONS.filter(x => activeSeasons.includes(x) || x === s)
      set('activeSeasonsOverride', next)
    }

    if (!autoSeasons.length) return null

    return (
      <div className="field">
        {/* Season toggle row */}
        <label className="field-label" style={{ marginBottom: 8 }}>Which seasons does your program run?</label>
        <div className="field-note" style={{ marginBottom: 10 }}>
          We pre-selected based on your sports. Toggle any season on or off.
        </div>
        <div style={{ display: 'flex', gap: 8, marginBottom: 20, flexWrap: 'wrap' as const }}>
          {ALL_SEASONS.map(s => {
            const isOn = activeSeasons.includes(s)
            return (
              <button key={s} type="button" onClick={() => handleToggle(s)} style={{
                padding: '7px 16px', borderRadius: 8, border: '1.5px solid',
                borderColor: isOn ? '#0D1F6E' : '#E2E8F0',
                background: isOn ? '#0D1F6E' : '#fff',
                color: isOn ? '#fff' : '#94A3B8',
                fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit',
                transition: 'all 0.15s',
              }}>{SEASON_LABELS[s]}</button>
            )
          })}
        </div>

        {/* Per-season athlete counts */}
        {activeSeasons.length > 0 && (
          <>
            <label className="field-label" style={{ marginBottom: 4 }}>Estimated athletes per active season?</label>
            <div className="field-note" style={{ marginBottom: 12 }}>Select a quick estimate, enter your own, or tap 0 if none.</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              {activeSeasons.map(season => {
                const val = String(form.seasonCounts[season as keyof SeasonCounts])
                const displayVal = (val === 'undefined' || val === '') ? '' : val
                return (
                  <div key={season}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: '#0D1F6E', marginBottom: 8, textTransform: 'uppercase' as const, letterSpacing: '0.4px' }}>
                      {SEASON_LABELS[season]}
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap' as const, gap: 6, marginBottom: 8 }}>
                      {/* Zero first */}
                      <button key="0" type="button"
                        onClick={() => set('seasonCounts', { ...form.seasonCounts, [season]: '0' })}
                        style={{
                          padding: '5px 11px', borderRadius: 7, border: '1.5px solid',
                          borderColor: displayVal === '0' ? '#DC2626' : '#E2E8F0',
                          background: displayVal === '0' ? '#FEF2F2' : '#fff',
                          color: displayVal === '0' ? '#DC2626' : '#94A3B8',
                          fontSize: 12.5, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
                        }}>0</button>
                      {SEASON_QUICK.map(q => (
                        <button key={q} type="button"
                          onClick={() => set('seasonCounts', { ...form.seasonCounts, [season]: q })}
                          style={{
                            padding: '5px 11px', borderRadius: 7, border: '1.5px solid',
                            borderColor: displayVal === q ? '#2B5CE6' : '#E2E8F0',
                            background: displayVal === q ? '#F0F4FF' : '#fff',
                            color: displayVal === q ? '#0D1F6E' : '#64748B',
                            fontSize: 12.5, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
                          }}>{q}</button>
                      ))}
                    </div>
                    <input className="inp" type="tel" placeholder="Or enter exact number..."
                      style={{ fontSize: 13 }}
                      value={displayVal}
                      onChange={e => set('seasonCounts', { ...form.seasonCounts, [season]: e.target.value })} />
                  </div>
                )
              })}
            </div>
          </>
        )}

        {activeSeasons.length === 0 && (
          <div style={{ padding: '12px 14px', background: '#FEF2F2', borderRadius: 8, fontSize: 13, color: '#DC2626', fontWeight: 500 }}>
            At least one season must be active. Tap a season above to enable it.
          </div>
        )}
      </div>
    )
  }

  // ─────────────────────────────────────────────────────────────
  // ORG DETAIL QUESTIONS — shown inline on step 4 after org type selected
  // ─────────────────────────────────────────────────────────────
  function renderOrgDetails() {
    const t = form.orgType
    if (!t) return null

    if (t === 'sports') return (
      <>
        <div className="field" style={{ marginTop: 16 }}>
          <label className="field-label">Are you a team or a league?</label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <Tile label="Team" sub="Single team or club" selected={form.sportSubType === 'team'} onClick={() => set('sportSubType', 'team')} />
            <Tile label="League" sub="Multiple teams / divisions" selected={form.sportSubType === 'league'} onClick={() => set('sportSubType', 'league')} />
          </div>
        </div>
        <div className="field">
          <label className="field-label">Which sports? <span className="opt-label">— select all that apply</span></label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
            {SPORTS_LIST.map(s => (
              <SmallTile key={s.id} label={s.name} selected={form.selectedSports.includes(s.id)} onClick={() => toggleSport(s.id)} />
            ))}
          </div>
        </div>
        
      </>
    )

    if (t === 'school_booster') return (
      <div className="field" style={{ marginTop: 16 }}>
        <label className="field-label">What best describes your organization?</label>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          {[
            { id: 'elementary', label: 'Elementary School', sub: 'Grades K–5' },
            { id: 'middle', label: 'Middle School', sub: 'Grades 6–8' },
            { id: 'high_school', label: 'High School', sub: 'Grades 9–12' },
            { id: 'college', label: 'College / University', sub: 'Higher education' },
            { id: 'booster_club', label: 'Booster Club', sub: 'Parent / supporter org' },
            { id: 'pta_pto', label: 'PTA / PTO', sub: 'Parent-teacher org' },
          ].map(o => (
            <Tile key={o.id} label={o.label} sub={o.sub}
              selected={form.schoolLevel === o.id} onClick={() => set('schoolLevel', o.id)} />
          ))}
        </div>
      </div>
    )

    if (t === 'greek') return (
      <>
        <div className="field" style={{ marginTop: 16 }}>
          <label className="field-label">Type of chapter</label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
            {[{ id: 'fraternity', label: 'Fraternity' }, { id: 'sorority', label: 'Sorority' }, { id: 'co-ed', label: 'Co-ed / Other' }].map(o => (
              <SmallTile key={o.id} label={o.label} selected={form.greekType === o.id} onClick={() => set('greekType', o.id)} />
            ))}
          </div>
        </div>
        <div className="field">
          <label className="field-label">Governing council</label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            {[
              { id: 'ifc', label: 'IFC', sub: 'Interfraternity Council' },
              { id: 'panhellenic', label: 'Panhellenic', sub: 'NPC sororities' },
              { id: 'nphc', label: 'NPHC', sub: 'Historically Black' },
              { id: 'independent', label: 'Independent', sub: 'Not affiliated' },
            ].map(o => (
              <Tile key={o.id} label={o.label} sub={o.sub} selected={form.greekCouncil === o.id} onClick={() => set('greekCouncil', o.id)} />
            ))}
          </div>
        </div>
        <div className="field">
          <label className="field-label">University or college</label>
          <input className="inp" type="text" placeholder="West Virginia University"
            value={form.university} onChange={e => set('university', e.target.value)} />
        </div>

        <div className="field">
          <label className="field-label">When do you typically begin raising money?</label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
            {[{ id: 'fall', label: 'Fall semester' }, { id: 'spring', label: 'Spring semester' }, { id: 'year_round', label: 'Year-round' }].map(o => (
              <SmallTile key={o.id} label={o.label} selected={form.fundraisingSeason === o.id} onClick={() => set('fundraisingSeason', o.id)} />
            ))}
          </div>
        </div>
      </>
    )

    if (t === 'community') return (
      <>
        <div className="field" style={{ marginTop: 16 }}>
          <label className="field-label">What type of community organization?</label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            {[
              { id: 'hoa', label: 'HOA', sub: 'Homeowners association' },
              { id: 'civic', label: 'Civic Group', sub: 'Rotary, Lions, etc.' },
              { id: 'ministry', label: 'Ministry / Church', sub: 'Faith-based org' },
              { id: 'neighborhood', label: 'Neighborhood Org', sub: 'Block clubs, etc.' },
              { id: 'cultural', label: 'Cultural Org', sub: 'Heritage, arts, culture' },
              { id: 'other', label: 'Other', sub: 'Something else' },
            ].map(o => (
              <Tile key={o.id} label={o.label} sub={o.sub} selected={form.communityType === o.id} onClick={() => set('communityType', o.id)} />
            ))}
          </div>
        </div>
      </>
    )

    if (t === 'nonprofit') return (
      <>
        <div className="field" style={{ marginTop: 16 }}>
          <label className="field-label">Geographic scope</label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
            {[{ id: 'local', label: 'Local', sub: 'City or county' }, { id: 'regional', label: 'Regional', sub: 'Multi-state' }, { id: 'national', label: 'National', sub: 'Across the US' }].map(o => (
              <Tile key={o.id} label={o.label} sub={o.sub} selected={form.nonprofitScope === o.id} onClick={() => set('nonprofitScope', o.id)} />
            ))}
          </div>
        </div>
      </>
    )

    if (t === 'other') return (
      <>
        <div className="field" style={{ marginTop: 16 }}>
          <label className="field-label">Tell us what your organization does</label>
          <input className="inp" type="text" placeholder="e.g. Youth mentorship program"
            value={form.otherDescription} onChange={e => set('otherDescription', e.target.value)} />
        </div>
      </>
    )

    return null
  }

  // ─────────────────────────────────────────────────────────────
  // MAIN RENDER — left panel + right panel unchanged from your version
  // ─────────────────────────────────────────────────────────────
  return (
    <div style={{ display: 'flex', width: '100%', minHeight: '100vh', fontFamily: "'DM Sans', system-ui, sans-serif", background: '#F4F6FB' }}>

      {/* ── Left panel ── */}
      <div className="onboard-left-panel" style={{
        width: 400, flexShrink: 0, background: '#0D1F6E',
        display: 'flex', flexDirection: 'column', padding: '48px 40px',
        position: 'relative', overflow: 'hidden',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 48, position: 'relative', zIndex: 1 }}>
          <img src="/3.svg" style={{ width: 100, height: 100, filter: 'brightness(0) invert(1)' }} />
          <span style={{ fontSize: 24, fontWeight: 600, color: '#fff' }}> Tailgate</span>
        </div>
        <div style={{ position: 'relative', zIndex: 1, flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontSize: 30, fontWeight: 800, color: '#fff', lineHeight: 1.18, letterSpacing: '-0.5px' }}>
              Payments &amp;<br />fundraising for<br />
              <span style={{ color: '#93B4FF' }}>your team.</span>
            </div>
            <div style={{ fontSize: 13.5, color: 'rgba(255,255,255,0.58)', lineHeight: 1.65, marginTop: 14 }}>
              Everything your organization needs — collect dues, run fundraisers, and grow your community.
            </div>
          </div>
        </div>
      </div>

      {/* ── Right panel ── */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '48px 24px', overflowY: 'auto' }}>
        <div style={{ width: '100%', maxWidth: 420 }}>

          {/* Mobile logo */}
          <div className="mob-logo">
            <img src="/3.svg" style={{ width: 95, height: 95 }} />
          </div>

          {/* Step dots */}
          {step <= TOTAL_STEPS && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5, marginBottom: 36 }}>
              {Array.from({ length: TOTAL_STEPS }, (_, i) => (
                <div key={i} style={{
                  height: 5, borderRadius: 10,
                  width: i + 1 === step ? 20 : 5,
                  background: i + 1 < step ? '#2B5CE6' : i + 1 === step ? '#0D1F6E' : '#E2E8F0',
                  transition: 'all 0.3s ease',
                }} />
              ))}
            </div>
          )}

          {/* ── STEP 1: Phone ── */}
          {step === 1 && (
            <div className="step-fade">
              <a href="/" style={{ display: 'inline-block', fontSize: 13, fontWeight: 600, color: '#94A3B8', textDecoration: 'none', marginBottom: 20 }}>← Back to home</a>
              <h2 className="form-title">Welcome to Tailgate</h2>
              <p className="form-sub">Enter your mobile number to get started or log back in. We'll text you a verification code.</p>
              <div className="field">
                <label className="field-label">Mobile number</label>
                <div style={{ position: 'relative' }}>
                  <span style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: '#64748B', fontSize: 15 }}>+1</span>
                  <input className="inp" style={{ paddingLeft: 36 }} type="tel" placeholder="(555) 867-5309"
                    maxLength={14} autoComplete="tel" value={formatPhone(form.phone)}
                    onChange={e => set('phone', e.target.value.replace(/\D/g, ''))}
                    onKeyDown={e => e.key === 'Enter' && handlePhone()} autoFocus />
                </div>
                <div className="field-note">US numbers only · Works for new and existing accounts</div>
              </div>
              <button className="btn-main" onClick={handlePhone} disabled={loading || form.phone.replace(/\D/g,'').length < 10}>
                {loading ? <span className="spin" /> : 'Continue →'}
              </button>
              <div style={{ textAlign: 'center', marginTop: 18, fontSize: 12, color: '#94A3B8' }}>
                By continuing you agree to our <a href="#" style={{ color: '#2B5CE6', fontWeight: 600 }}>Terms</a> and <a href="#" style={{ color: '#2B5CE6', fontWeight: 600 }}>Privacy Policy</a>
              </div>
            </div>
          )}

          {/* ── STEP 2: OTP ── */}
          {step === 2 && (
            <div className="step-fade">
              <button className="back-btn" onClick={() => setStep(1)}>← Back</button>
              <h2 className="form-title">Check your phone</h2>
              <p className="form-sub">We sent a 6-digit code to <strong>+1 {formatPhone(form.phone)}</strong></p>
              <div className="field">
                <label className="field-label">Verification code</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  {otp.map((digit, i) => (
                    <input key={i} id={`oc${i}`} className={`otp-cell${digit ? ' otp-filled' : ''}`}
                      type="tel" inputMode="numeric" maxLength={1}
                      autoComplete={i === 0 ? 'one-time-code' : 'off'}
                      value={digit}
                      onChange={e => handleOtpInput(i, e.target.value)}
                      onKeyDown={e => handleOtpKey(i, e)}
                      onPaste={i === 0 ? handleOtpPaste : undefined}
                      autoFocus={i === 0} />
                  ))}
                </div>
                {otpError && <div className="field-error">Incorrect code — please try again</div>}
              </div>
              <button className="btn-main" onClick={handleOTP} disabled={loading || otp.join('').length < 6}>
                {loading ? <span className="spin" /> : 'Verify & continue →'}
              </button>
              <div style={{ textAlign: 'center', marginTop: 13, fontSize: 13, color: '#64748B' }}>
                Didn't receive it?{' '}
                <button style={{ color: '#2B5CE6', fontWeight: 600, background: 'none', border: 'none', cursor: 'pointer', fontSize: 13 }}
                  onClick={() => supabase.auth.signInWithOtp({ phone: '+1' + form.phone.replace(/\D/g, '') })}>
                  Resend code
                </button>
              </div>
            </div>
          )}

          {/* ── STEP 3: Name ── */}
          {step === 3 && (
            <div className="step-fade">
              <button className="back-btn" onClick={() => setStep(2)}>← Back</button>
              <h2 className="form-title">Your name</h2>
              <p className="form-sub">We'll use this to personalize your account.</p>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div className="field">
                  <label className="field-label">First name</label>
                  <input className="inp" type="text" placeholder="Sarah" value={form.firstName}
                    onChange={e => set('firstName', e.target.value)} autoComplete="given-name" autoFocus />
                </div>
                <div className="field">
                  <label className="field-label">Last name</label>
                  <input className="inp" type="text" placeholder="Kim" value={form.lastName}
                    onChange={e => set('lastName', e.target.value)} autoComplete="family-name" />
                </div>
              </div>
              <div className="field">
                <label className="field-label">Email <span className="opt-label">— add later</span></label>
                <input className="inp" type="email" placeholder="sarah@yourteam.com" value={form.email}
                  onChange={e => set('email', e.target.value)} autoComplete="email" />
                <div className="field-note">Used for receipts and team reminders</div>
              </div>
              <button className="btn-main" onClick={() => { if (form.firstName) setStep(4) }} disabled={!form.firstName}>
                Continue →
              </button>
            </div>
          )}

          {/* ── STEP 4: Org type + inline details ── */}
          {step === 4 && (
            <div className="step-fade">
              <button className="back-btn" onClick={() => setStep(3)}>← Back</button>
              <h2 className="form-title">Organization type</h2>
              <p className="form-sub">This helps us configure the right tools for you from day one.</p>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                {ORG_TYPES.map(o => (
                  <Tile key={o.id} label={o.name} sub={o.sub}
                    selected={form.orgType === o.id}
                    onClick={() => set('orgType', o.id)} />
                ))}
              </div>
              {/* Org-specific questions appear inline immediately after selection */}
              {renderOrgDetails()}
              <button className="btn-main" style={{ marginTop: 20 }}
                onClick={() => setStep(5)} disabled={!step4Valid()}>
                Continue →
              </button>
            </div>
          )}

          
          {/* ── STEP 5: Reach / size estimates ── */}
          {step === 5 && (
            <div className="step-fade">
              <button className="back-btn" onClick={() => setStep(4)}>← Back</button>
              <h2 className="form-title">
                {({ sports: 'Your athlete numbers', school_booster: 'Your school size', greek: 'Your chapter size', community: 'Your community size', nonprofit: 'Your reach', other: 'Your estimated reach' } as Record<string,string>)[form.orgType] ?? 'One more thing'}
              </h2>
              <p className="form-sub">This helps us tailor your fundraising targets and tools.</p>

              {/* Sports — season picker */}
              {form.orgType === 'sports' && (
                <SeasonPicker />
              )}

              {/* School/booster — student count */}
              {form.orgType === 'school_booster' && (
                <div className="field">
                  <label className="field-label">Approximate number of students or members</label>
                  <ChipGrid value={form.communitySize} onChange={v => set('communitySize', v)}
                    options={['Under 100', '100–300', '300–600', '600–1,000', '1,000–2,500', '2,500+']} />
                </div>
              )}

              {/* Greek — chapter + IFC size */}
              {form.orgType === 'greek' && (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <div className="field">
                      <label className="field-label">Members in your chapter</label>
                      <input className="inp" type="tel" placeholder="e.g. 65"
                        value={form.chapterSize} onChange={e => set('chapterSize', e.target.value)} />
                    </div>
                    {(form.greekCouncil === 'ifc' || form.greekCouncil === 'panhellenic') && (
                      <div className="field">
                        <label className="field-label">Total IFC / Panhellenic members</label>
                        <input className="inp" type="tel" placeholder="e.g. 800"
                          value={form.ifcGroupSize} onChange={e => set('ifcGroupSize', e.target.value)} />
                      </div>
                    )}
                  </div>
                </>
              )}

              {/* Community — member count */}
              {form.orgType === 'community' && (
                <div className="field">
                  <label className="field-label">How many active members or households?</label>
                  <ChipGrid value={form.communitySize} onChange={v => set('communitySize', v)}
                    options={['Under 50', '50–150', '150–500', '500–1,000', '1,000–5,000', '5,000+']} />
                </div>
              )}

              {/* Nonprofit — audience reach */}
              {form.orgType === 'nonprofit' && (
                <div className="field">
                  <label className="field-label">Estimated audience or beneficiary reach per year</label>
                  <ChipGrid value={form.audienceReach} onChange={v => set('audienceReach', v)}
                    options={['Under 1,000', '1k–25k', '25k–100k', '100k–500k', '500k+']} />
                </div>
              )}

              {/* Other — estimated reach */}
              {form.orgType === 'other' && (
                <div className="field">
                  <label className="field-label">Estimated number of people involved</label>
                  <ChipGrid value={form.otherReach} onChange={v => set('otherReach', v)}
                    options={['Under 25', '25–100', '100–500', '500–2,500', '2,500–10,000', '10,000+']} />
                </div>
              )}

              <button className="btn-main" style={{ marginTop: 8 }}
                onClick={() => setStep(6)} disabled={!step5Valid()}>
                Continue →
              </button>
            </div>
          )}

          {/* ── STEP 6: Org name, ZIP, heard from ── */}
          {step === 6 && (
            <div className="step-fade">
              <button className="back-btn" onClick={() => setStep(5)}>← Back</button>
              <h2 className="form-title">Almost done</h2>
              <p className="form-sub">Name your organization and tell us where you're based.</p>
              <div className="field">
                <label className="field-label">Organization name</label>
                <input className="inp" type="text"
                  placeholder={({ sports: 'Westside FC', school_booster: 'Lincoln High Athletics', greek: 'Alpha Beta Gamma — WVU', community: 'Northside Community Org', nonprofit: 'Our Nonprofit Name', other: 'Your organization name' } as Record<string,string>)[form.orgType] ?? 'Enter name...'}
                  value={form.orgName}
                  onChange={e => { set('orgName', e.target.value); set('slug', toSlug(e.target.value)) }}
                  autoFocus />
                {form.orgName.length > 1 && (
                  <div className="url-preview">
                    <span className="url-text">tailgatepay.com/pay/{form.slug}</span>
                    <button className="url-copy" onClick={() => navigator.clipboard.writeText('tailgatepay.com/pay/' + form.slug)}>Copy</button>
                  </div>
                )}
              </div>
              <div className="field">
                <label className="field-label">ZIP code</label>
                <input className="inp" type="tel" maxLength={5} placeholder="26330"
                  value={form.zip} onChange={e => handleZip(e.target.value)} />
                {form.city && (
                  <div className="zip-hit">
                    <svg width="13" height="13" viewBox="0 0 14 14" fill="none"><path d="M2 7l3.5 3.5L12 3" stroke="#059669" strokeWidth="2" strokeLinecap="round"/></svg>
                    {form.city}, {form.state}
                  </div>
                )}
                <div className="field-note">We auto-fill city and state from your ZIP</div>
              </div>
              <div className="field">
                <label className="field-label">How did you hear about us? <span className="opt-label">— optional</span></label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 7 }}>
                  {HEARD_OPTIONS.map(h => (
                    <button key={h} className={`heard-tile${form.heard === h ? ' sel' : ''}`}
                      onClick={() => set('heard', h)}>{h}</button>
                  ))}
                </div>
              </div>
              <button className="btn-main" onClick={() => setStep(7)}
                disabled={!form.orgName || form.zip.length < 5}>
                Continue →
              </button>
            </div>
          )}

          {/* ── STEP 7: Logo (optional) ── */}
          {step === 7 && (
            <div className="step-fade">
              <button className="back-btn" onClick={() => setStep(6)}>← Back</button>
              <h2 className="form-title">Add your logo</h2>
              <p className="form-sub">It appears on your public page and your General Fund cover. You can always add or change it later.</p>

              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16, margin: '28px 0' }}>
                {logoUrl
                  ? <img src={logoUrl} alt="" style={{ width: 120, height: 120, borderRadius: '50%', objectFit: 'cover', border: '2px solid #E8ECF4' }} />
                  : <div style={{ width: 120, height: 120, borderRadius: '50%', background: '#0D1F6E', color: '#fff', fontSize: 44, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{(form.orgName || 'T').charAt(0).toUpperCase()}</div>}

                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: logoUploading ? 'default' : 'pointer', background: '#EEF3FF', color: '#2B5CE6', border: '1px solid #D6E0FF', borderRadius: 10, padding: '10px 18px', fontSize: 14, fontWeight: 700 }}>
                  {logoUploading
                    ? <><span className="spin" style={{ width: 15, height: 15, borderColor: 'rgba(43,92,230,0.25)', borderTopColor: '#2B5CE6' }} /> Uploading…</>
                    : (logoUrl ? 'Change logo' : 'Upload logo')}
                  <input type="file" accept="image/*" style={{ display: 'none' }} disabled={logoUploading}
                    onChange={e => { const f = e.target.files?.[0]; if (f) handleLogoFile(f) }} />
                </label>
              </div>

              <button className="btn-main" onClick={() => setStep(8)} disabled={logoUploading}>
                {logoUrl ? 'Create my account →' : 'Continue →'}
              </button>
              <button onClick={() => setStep(8)} disabled={logoUploading}
                style={{ display: 'block', margin: '14px auto 0', background: 'none', border: 'none', color: '#94A3B8', fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>
                Skip for now
              </button>
            </div>
          )}

          {/* ── STEP 8: Creating ── */}
          {step === 8 && (
            <div className="step-fade" style={{ textAlign: 'center', padding: '20px 0' }}>
              {loading ? (
                <>
                  <div style={{ width: 60, height: 60, borderRadius: '50%', background: '#EEF3FF', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px' }}>
                    <span className="spin" style={{ width: 24, height: 24, borderColor: 'rgba(43,92,230,0.2)', borderTopColor: '#2B5CE6' }} />
                  </div>
                  <h2 className="form-title">Creating your account...</h2>
                  <p className="form-sub">Just a moment</p>
                </>
              ) : (
                <>
                  <div style={{ width: 60, height: 60, borderRadius: '50%', background: '#ECFDF5', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px' }}>
                    <svg width="26" height="26" viewBox="0 0 28 28" fill="none"><path d="M4 14l7 7L24 7" stroke="#059669" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
                  </div>
                  <h2 className="form-title" style={{ marginBottom: 8 }}>Account created</h2>
                  <p className="form-sub" style={{ marginBottom: 24 }}>
                    Welcome to Tailgate, {form.firstName}.<br />Your public page is live at<br />
                    <strong style={{ color: '#2B5CE6' }}>tailgatepay.com/pay/{form.slug}</strong>
                  </p>
                  <button className="btn-main" onClick={() => router.push('/dashboard')}>Go to dashboard →</button>
                </>
              )}
              {!loading && <AutoCreate onMount={handleCreate} />}
            </div>
          )}

        </div>
      </div>
    </div>
  )
}

function AutoCreate({ onMount }: { onMount: () => void }) {
  const [fired, setFired] = useState(false)
  if (!fired) { setFired(true); setTimeout(onMount, 100) }
  return null
}