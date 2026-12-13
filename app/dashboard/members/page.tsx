'use client'
// app/dashboard/members/page.tsx
// Member list + ClickUp-style invite modal + distributor leaderboard

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { useIsMobile } from '@/lib/useIsMobile'
import { capture } from '@/lib/posthog'
import { SmsUsageBar } from '@/components/SmsUsageBar'

interface Member {
  id: string
  name: string | null
  email: string | null
  phone: string | null
  role: string
  status?: string | null
  join_reason?: string | null
  requested_at?: string | null
  distributor_link_token: string | null
  created_at: string
  // joined via users table
  user_id: string
}

interface InviteLink {
  id: string
  token: string
  role: string
  created_at: string
  used: boolean
}

const ROLE_LABELS: Record<string, { label: string; color: string; bg: string }> = {
  admin:       { label: 'Admin',       color: '#0D1F6E', bg: '#EEF1FC' },
  member:      { label: 'Member',      color: '#059669', bg: '#ECFDF5' },
  distributor: { label: 'Distributor', color: '#B45309', bg: '#FFFBEB' },
  viewer:      { label: 'Viewer',      color: '#64748B', bg: '#F1F5F9' },
}

function generateToken() {
  return Math.random().toString(36).substring(2, 10) + Math.random().toString(36).substring(2, 10)
}

export default function MembersPage() {
  const supabase = createClient()
  const router = useRouter()
  const isMobile = useIsMobile()

  const [members, setMembers] = useState<Member[]>([])
  const [orgId, setOrgId] = useState('')
  const [orgSlug, setOrgSlug] = useState('')
  const [orgName, setOrgName] = useState('')
  const [loading, setLoading] = useState(true)
  const [showInviteModal, setShowInviteModal] = useState(false)
  const [inviteRole, setInviteRole] = useState('member')
  const [inviteLink, setInviteLink] = useState('')
  const [copySuccess, setCopySuccess] = useState(false)
  const [activeTab, setActiveTab] = useState<'members' | 'distributors' | 'pending'>('members')
  const [isOwner, setIsOwner] = useState(true)
  const [ownerUserId, setOwnerUserId] = useState('')
  // Text blast
  const [showBlast, setShowBlast] = useState(false)
  const [blastSegment, setBlastSegment] = useState<'all' | 'unpaid' | 'distributors'>('all')
  const [blastMsg, setBlastMsg] = useState('')
  const [blastSending, setBlastSending] = useState(false)
  const [blastDone, setBlastDone] = useState('')
  const [unpaidCount, setUnpaidCount] = useState(0)
  const [blastsToday, setBlastsToday] = useState(0)
  const [blastHistory, setBlastHistory] = useState<any[]>([])
  // Admin budget-scoping panel
  const [adminPanel, setAdminPanel] = useState<string | null>(null)
  const [budgetAccounts, setBudgetAccounts] = useState<{ id: string; name: string; color: string }[]>([])
  const [memberBudgets, setMemberBudgets] = useState<Record<string, string[]>>({})

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) { router.push('/start'); return }

      const sres = await fetch('/api/session')
      const { session } = await sres.json().catch(() => ({ session: null }))
      const org = session?.org
      if (!org) { router.push('/start'); return }
      setIsOwner(!!session.isOwner)
      setOwnerUserId(org.owner_id || '')
      setOrgId(org.id)
      setOrgSlug(org.slug)
      setOrgName(org.name)

      const { data } = await supabase
        .from('org_members')
        .select('*')
        .eq('org_id', org.id)
        .order('created_at', { ascending: false })

      setMembers(data ?? [])
      setLoading(false)

      // Budget accounts + per-member admin assignments (for the scoping panel).
      const { data: accts } = await supabase.from('budget_accounts').select('id, name, color').eq('org_id', org.id).order('created_at', { ascending: true })
      setBudgetAccounts(accts ?? [])
      const acctIds = (accts ?? []).map(a => a.id)
      const mb: Record<string, string[]> = {}
      if (acctIds.length) {
        const { data: assigns } = await supabase.from('budget_account_admins').select('account_id, member_id').in('account_id', acctIds)
        for (const a of assigns ?? []) (mb[a.member_id] = mb[a.member_id] || []).push(a.account_id)
      }
      setMemberBudgets(mb)
    }
    load()
  }, [])

  async function generateInviteLink() {
    const token = generateToken()
    const link = `${window.location.origin}/join/${orgSlug}/${token}`

    // Save invite link to DB
    await supabase.from('invite_links').insert({
      org_id: orgId,
      token,
      role: inviteRole,
      used: false,
    })

    setInviteLink(link)
  }

  function copyLink() {
    navigator.clipboard.writeText(inviteLink)
    setCopySuccess(true)
    setTimeout(() => setCopySuccess(false), 2000)
  }

  function shareLink(platform: string) {
    const text = `Join ${orgName} on Tailgate!`
    const encoded = encodeURIComponent(inviteLink)
    const urls: Record<string, string> = {
      whatsapp: `https://wa.me/?text=${encodeURIComponent(text + ' ' + inviteLink)}`,
      facebook: `https://www.facebook.com/sharer/sharer.php?u=${encoded}`,
      messenger: `fb-messenger://share?link=${encoded}`,
      sms: `sms:?body=${encodeURIComponent(text + ' ' + inviteLink)}`,
    }
    if (urls[platform]) window.open(urls[platform], '_blank')
  }

  async function makeAllBudgets(m: Member) {
    setMembers(prev => prev.map(x => x.id === m.id ? { ...x, role: 'org_admin', all_budgets: true } as Member : x))
    await supabase.from('org_members').update({ role: 'org_admin', all_budgets: true }).eq('id', m.id)
  }
  async function toggleBudget(m: Member, accountId: string) {
    const cur = memberBudgets[m.id] || []
    const has = cur.includes(accountId)
    setMemberBudgets(prev => ({ ...prev, [m.id]: has ? cur.filter(x => x !== accountId) : [...cur, accountId] }))
    setMembers(prev => prev.map(x => x.id === m.id ? { ...x, role: 'org_admin', all_budgets: false } as Member : x))
    await supabase.from('org_members').update({ role: 'org_admin', all_budgets: false }).eq('id', m.id)
    if (has) await supabase.from('budget_account_admins').delete().eq('account_id', accountId).eq('member_id', m.id)
    else await supabase.from('budget_account_admins').insert({ account_id: accountId, member_id: m.id })
  }
  async function removeAdminAccess(m: Member) {
    setMembers(prev => prev.map(x => x.id === m.id ? { ...x, role: 'member', all_budgets: false } as Member : x))
    setMemberBudgets(prev => ({ ...prev, [m.id]: [] }))
    await supabase.from('org_members').update({ role: 'member', all_budgets: false }).eq('id', m.id)
    await supabase.from('budget_account_admins').delete().eq('member_id', m.id)
    setAdminPanel(null)
  }

  // Role dropdown: Member ↔ Admin. Promoting opens the scope slide-over.
  async function setMemberRole(m: Member, role: 'member' | 'admin') {
    const isAdmin = m.role === 'org_admin' || m.role === 'admin'
    if (role === 'admin') {
      if (!isAdmin) await makeAllBudgets(m)
      setAdminPanel(m.id)
    } else if (isAdmin) {
      await removeAdminAccess(m)
    }
  }

  async function removeMember(memberId: string) {
    if (!confirm('Remove this member from your org?')) return
    await supabase.from('org_members').delete().eq('id', memberId)
    setMembers(prev => prev.filter(m => m.id !== memberId))
  }

  async function approveMember(id: string) {
    const res = await fetch('/api/members/approve', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ member_id: id, org_id: orgId }) })
    const data = await res.json().catch(() => ({}))
    if (res.ok) setMembers(prev => prev.map(m => m.id === id ? { ...m, status: 'active', distributor_link_token: data.distributor_link_token || m.distributor_link_token } : m))
  }
  async function declineMember(id: string) {
    const res = await fetch('/api/members/decline', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ member_id: id, org_id: orgId }) })
    if (res.ok) setMembers(prev => prev.filter(m => m.id !== id))
  }
  const shareLinkFor = (token: string) => `${window.location.origin}/${orgSlug}/support?d=${token}`

  async function openBlast() {
    setShowBlast(true); setBlastDone(''); setBlastMsg(''); setBlastSegment('all')
    const { data: pools } = await supabase.from('tailgate_pools').select('id').eq('org_id', orgId)
    const ids = (pools ?? []).map(p => p.id)
    if (ids.length) {
      const { count } = await supabase.from('pool_contributors').select('id', { count: 'exact', head: true }).in('pool_id', ids).eq('status', 'unpaid').not('phone', 'is', null)
      setUnpaidCount(count ?? 0)
    } else setUnpaidCount(0)
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
    const { count: tc } = await supabase.from('text_blasts').select('id', { count: 'exact', head: true }).eq('org_id', orgId).gte('sent_at', since)
    setBlastsToday(tc ?? 0)
    const { data: hist } = await supabase.from('text_blasts').select('*').eq('org_id', orgId).order('sent_at', { ascending: false }).limit(5)
    setBlastHistory(hist ?? [])
  }

  async function sendBlast() {
    if (!blastMsg.trim()) return
    setBlastSending(true); setBlastDone('')
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const res = await fetch('/api/sms/blast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}) },
        body: JSON.stringify({ org_id: orgId, message: blastMsg, segment: blastSegment }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Could not send')
      setBlastDone(`Sent to ${data.sent} member${data.sent === 1 ? '' : 's'}`)
      capture('blast_sent', { segment: blastSegment, count: data.sent })
      setTimeout(() => setShowBlast(false), 2000)
    } catch (e: any) {
      setBlastDone('Error: ' + (e.message || 'failed'))
    } finally { setBlastSending(false) }
  }

  const isActive = (m: Member) => (m.status ?? 'active') === 'active'
  const allMembers = members.filter(m => m.role !== 'distributor' && isActive(m))
  const activeWithPhone = members.filter(m => isActive(m) && m.phone)
  const segCounts = { all: activeWithPhone.length, unpaid: unpaidCount, distributors: activeWithPhone.filter(m => m.distributor_link_token).length }
  const distributors = members.filter(m => m.role === 'distributor' && isActive(m))
  const pendingMembers = members.filter(m => m.status === 'pending')

  return (
    <div style={{ padding: isMobile ? '16px 14px 24px' : '24px 28px' }}>

      {/* Header */}
      <div style={{ display: 'flex', alignItems: isMobile ? 'flex-start' : 'center', justifyContent: 'space-between', marginBottom: 24, gap: 12, flexDirection: isMobile ? 'column' : 'row' }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 800, color: '#0D1F6E', marginBottom: 4 }}>Members</h1>
          <p style={{ fontSize: 13, color: '#64748B' }}>{members.length} people in {orgName}</p>
        </div>
        <div style={{ display: 'flex', gap: 10, width: isMobile ? '100%' : undefined }}>
          <button
            onClick={openBlast}
            style={{
              flex: isMobile ? 1 : undefined, justifyContent: 'center',
              background: '#fff', color: '#2B5CE6', padding: '10px 16px',
              borderRadius: 9, fontSize: 13.5, fontWeight: 700, border: '1.5px solid #2B5CE6', cursor: 'pointer',
              display: 'flex', alignItems: 'center', gap: 7,
            }}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 11l18-5v12L3 14v-3z" /><path d="M11.6 16.8a3 3 0 11-5.8-1.6" /></svg>
            Announce
          </button>
          <button
            onClick={() => setShowInviteModal(true)}
            style={{
              flex: isMobile ? 1 : undefined, justifyContent: 'center',
              background: '#0D1F6E', color: '#fff', padding: '10px 18px',
              borderRadius: 9, fontSize: 13.5, fontWeight: 700, border: 'none', cursor: 'pointer',
              display: 'flex', alignItems: 'center', gap: 6,
            }}>
            + Invite people
          </button>
        </div>
      </div>

      {/* ── Announcements banner ── */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, background: 'linear-gradient(120deg,#0D1F6E,#2B5CE6)', borderRadius: 14, padding: '16px 20px', marginBottom: 22 }}>
        <div style={{ width: 42, height: 42, borderRadius: 11, background: 'rgba(255,255,255,0.16)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 11l18-5v12L3 14v-3z" /><path d="M11.6 16.8a3 3 0 11-5.8-1.6" /></svg>
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 15, fontWeight: 800, color: '#fff' }}>Text your whole org instantly</div>
          <div style={{ fontSize: 12.5, color: 'rgba(255,255,255,0.82)', marginTop: 1 }}>Send SMS announcements to members — <strong style={{ color: '#fff' }}>2¢ per person</strong>, billed to your org. No app needed.</div>
        </div>
        <button onClick={openBlast} style={{ flexShrink: 0, background: '#fff', color: '#0D1F6E', border: 'none', borderRadius: 9, padding: '9px 16px', fontSize: 13, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>Send announcement →</button>
      </div>

      {/* ── Text Blast slide-over ── */}
      {showBlast && (
        <div onClick={() => !blastSending && setShowBlast(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.45)', zIndex: 1100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: 440, maxHeight: '90vh', background: '#fff', borderRadius: 16, boxShadow: '0 20px 60px rgba(0,0,0,0.2)', padding: 22, overflowY: 'auto', fontFamily: 'inherit' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
              <div style={{ fontSize: 17, fontWeight: 800, color: '#0D1F6E' }}>Send announcement</div>
              <button onClick={() => setShowBlast(false)} style={{ background: '#F0F2F7', border: 'none', borderRadius: '50%', width: 30, height: 30, cursor: 'pointer', color: '#64748B', fontSize: 16 }}>×</button>
            </div>

            {orgId && <SmsUsageBar orgId={orgId} />}

            {blastDone ? (
              <div style={{ background: blastDone.startsWith('Error') ? '#FEF2F2' : '#ECFDF5', color: blastDone.startsWith('Error') ? '#DC2626' : '#059669', borderRadius: 10, padding: '14px 16px', fontSize: 14, fontWeight: 700, textAlign: 'center' }}>
                {blastDone.startsWith('Error') ? blastDone : `${blastDone} ✓`}
              </div>
            ) : (
              <>
                {/* Segment */}
                <div style={{ fontSize: 12, fontWeight: 700, color: '#0D1F6E', marginBottom: 8 }}>Who gets it?</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
                  {([['all', 'All members'], ['unpaid', 'Unpaid members only'], ['distributors', 'Distributors only']] as const).map(([id, label]) => (
                    <label key={id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', border: `1.5px solid ${blastSegment === id ? '#2B5CE6' : '#E2E8F0'}`, background: blastSegment === id ? '#F0F4FF' : '#fff', borderRadius: 10, cursor: 'pointer' }}>
                      <input type="radio" name="seg" checked={blastSegment === id} onChange={() => setBlastSegment(id)} style={{ accentColor: '#2B5CE6' }} />
                      <span style={{ flex: 1, fontSize: 13.5, color: '#0D1F6E', fontWeight: 600 }}>{label}</span>
                      <span style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>{segCounts[id]} {segCounts[id] === 1 ? 'person' : 'people'}</span>
                    </label>
                  ))}
                </div>

                {/* Message */}
                <div style={{ fontSize: 12, fontWeight: 700, color: '#0D1F6E', marginBottom: 6 }}>Message</div>
                <textarea value={blastMsg} onChange={e => setBlastMsg(e.target.value.slice(0, 140))} maxLength={140} rows={4} placeholder="Type your message..."
                  style={{ width: '100%', padding: '11px 13px', border: '1.5px solid #E2E8F0', borderRadius: 10, fontSize: 14, fontFamily: 'inherit', color: '#0F172A', outline: 'none', resize: 'vertical', boxSizing: 'border-box', lineHeight: 1.5 }} />
                <div style={{ textAlign: 'right', fontSize: 11, fontWeight: 700, marginTop: 4, color: blastMsg.length >= 140 ? '#DC2626' : blastMsg.length >= 120 ? '#B45309' : '#94A3B8' }}>{blastMsg.length}/140</div>

                <div style={{ background: '#F8FAFF', borderRadius: 10, padding: '10px 12px', margin: '8px 0 14px', fontSize: 13, color: '#475569' }}>
                  <strong style={{ color: '#0D1F6E' }}>{orgName}:</strong> {blastMsg || 'your message'}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: '#F8FAFF', border: '1px solid #E8ECF4', borderRadius: 10, padding: '11px 14px', marginBottom: 10 }}>
                  <div style={{ fontSize: 12.5, color: '#64748B' }}>Sending to <strong style={{ color: '#0D1F6E' }}>{segCounts[blastSegment]}</strong> member{segCounts[blastSegment] === 1 ? '' : 's'} · 2¢ each</div>
                  <div style={{ fontSize: 16, fontWeight: 800, color: '#0D1F6E' }}>${(segCounts[blastSegment] * 0.02).toFixed(2)}</div>
                </div>
                <div style={{ fontSize: 11.5, color: '#94A3B8', marginBottom: 14 }}>Billed to your org. 3 announcements allowed per day — {Math.max(0, 3 - blastsToday)} remaining today.</div>

                <button onClick={sendBlast} disabled={blastSending || !blastMsg.trim() || segCounts[blastSegment] === 0 || blastsToday >= 3}
                  style={{ width: '100%', padding: '13px', borderRadius: 10, border: 'none', background: (blastSending || !blastMsg.trim() || segCounts[blastSegment] === 0 || blastsToday >= 3) ? '#94A3B8' : '#0D1F6E', color: '#fff', fontSize: 15, fontWeight: 800, cursor: blastSending ? 'wait' : 'pointer', fontFamily: 'inherit' }}>
                  {blastSending ? 'Sending…' : 'Send blast →'}
                </button>

                {/* History */}
                <div style={{ marginTop: 22 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#0D1F6E', marginBottom: 8 }}>Recent blasts</div>
                  {blastHistory.length === 0 ? (
                    <div style={{ fontSize: 12.5, color: '#94A3B8' }}>No blasts sent yet</div>
                  ) : blastHistory.map(b => (
                    <div key={b.id} style={{ borderTop: '1px solid #F1F5F9', padding: '8px 0' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: '#94A3B8', marginBottom: 2 }}>
                        <span>{b.segment} · {b.recipient_count} sent</span>
                        <span>{new Date(b.sent_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
                      </div>
                      <div style={{ fontSize: 12.5, color: '#475569', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{b.message}</div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 4, marginBottom: 20, background: '#F0F2F7', padding: 4, borderRadius: 9, width: 'fit-content' }}>
        {(['members', 'distributors'] as const).map(tab => (
          <button key={tab}
            onClick={() => setActiveTab(tab)}
            style={{
              padding: '7px 16px', borderRadius: 7, border: 'none', cursor: 'pointer',
              background: activeTab === tab ? '#fff' : 'transparent',
              color: activeTab === tab ? '#0D1F6E' : '#64748B',
              fontWeight: activeTab === tab ? 700 : 500,
              fontSize: 13, fontFamily: 'inherit',
              boxShadow: activeTab === tab ? '0 1px 4px rgba(0,0,0,0.06)' : 'none',
            }}>
            {tab === 'members' ? `Members (${allMembers.length})` : `Distributors (${distributors.length})`}
          </button>
        ))}
        {isOwner && pendingMembers.length > 0 && (
          <button onClick={() => setActiveTab('pending')} style={{
            padding: '7px 16px', borderRadius: 7, border: 'none', cursor: 'pointer',
            background: activeTab === 'pending' ? '#fff' : 'transparent', color: '#B45309',
            fontWeight: activeTab === 'pending' ? 700 : 600, fontSize: 13, fontFamily: 'inherit',
            boxShadow: activeTab === 'pending' ? '0 1px 4px rgba(0,0,0,0.06)' : 'none',
            display: 'flex', alignItems: 'center', gap: 6,
          }}>
            Pending <span style={{ background: '#FFFBEB', color: '#B45309', fontSize: 11, fontWeight: 800, padding: '1px 7px', borderRadius: 999, border: '1px solid #FCD34D' }}>{pendingMembers.length}</span>
          </button>
        )}
      </div>

      {/* Members table */}
      {activeTab === 'members' && (
        loading ? (
          <div style={{ textAlign: 'center', padding: '60px', color: '#94A3B8' }}>Loading...</div>
        ) : allMembers.length === 0 ? (
          <div style={{ background: '#fff', border: '1.5px dashed #E2E8F0', borderRadius: 12, padding: '48px', textAlign: 'center' }}>
            <div style={{ width: 48, height: 48, borderRadius: 12, background: '#EEF1FC', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 14px' }}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#2B5CE6" strokeWidth="2" strokeLinecap="round"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75"/></svg></div>
            <div style={{ fontSize: 16, fontWeight: 700, color: '#0D1F6E', marginBottom: 6 }}>No members yet</div>
            <div style={{ fontSize: 13, color: '#94A3B8', marginBottom: 20 }}>Invite your team using the button above. They'll get a link to join under your org.</div>
            <button onClick={() => setShowInviteModal(true)} style={{
              background: '#0D1F6E', color: '#fff', padding: '10px 20px',
              borderRadius: 9, fontSize: 13, fontWeight: 700, border: 'none', cursor: 'pointer',
            }}>Invite your first member →</button>
          </div>
        ) : (
          <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 14, overflow: 'hidden' }}>
            {allMembers.map((m, idx) => {
              const isThisOwner = !!ownerUserId && m.user_id === ownerUserId
              const isAdmin = m.role === 'org_admin' || m.role === 'admin'
              const scope = isAdmin ? ((m as any).all_budgets ? 'All budgets' : `${(memberBudgets[m.id] || []).length} budget${(memberBudgets[m.id] || []).length === 1 ? '' : 's'}`) : null
              return (
                <div key={m.id} style={{ display: 'flex', alignItems: 'center', gap: isMobile ? 10 : 14, rowGap: 10, padding: '14px 16px', borderTop: idx ? '1px solid #F1F5F9' : 'none', flexWrap: isMobile ? 'wrap' : 'nowrap' }}>
                  <div style={{ width: 40, height: 40, borderRadius: '50%', background: isAdmin ? '#0D1F6E' : '#EEF1FC', color: isAdmin ? '#fff' : '#0D1F6E', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, fontWeight: 800, flexShrink: 0 }}>
                    {(m.name || m.email || '?').charAt(0).toUpperCase()}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 700, color: '#0D1F6E', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.name || 'Unnamed'}</div>
                    <div style={{ fontSize: 12, color: '#94A3B8', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.email || m.phone || '—'} · joined {new Date(m.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</div>
                  </div>

                  {/* Controls — wrap to a second full-width line on mobile */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, ...(isMobile ? { width: '100%', justifyContent: 'flex-end' } : {}) }}>
                  {/* Admin scope chip → opens the access modal */}
                  {isAdmin && isOwner && !isThisOwner && (
                    <button onClick={() => setAdminPanel(m.id)} title="Manage budget access" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#F0F4FF', color: '#2B5CE6', border: '1px solid rgba(43,92,230,0.2)', borderRadius: 999, padding: '5px 11px', fontSize: 11.5, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', flexShrink: 0 }}>
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 7h18v12a1 1 0 01-1 1H4a1 1 0 01-1-1V7z" /><path d="M3 7l2-3h12l2 3" /></svg>
                      {scope}
                    </button>
                  )}

                  {/* Role — owner is fixed and can't be changed/removed */}
                  {isThisOwner ? (
                    <span style={{ fontSize: 11, fontWeight: 700, padding: '4px 10px', borderRadius: 6, background: '#0D1F6E', color: '#fff', flexShrink: 0 }}>Owner</span>
                  ) : isOwner ? (
                    <select value={isAdmin ? 'admin' : 'member'} onChange={e => setMemberRole(m, e.target.value as 'member' | 'admin')} style={roleSelect}>
                      <option value="member">Member</option>
                      <option value="admin">Admin</option>
                    </select>
                  ) : (
                    <span style={{ fontSize: 11, fontWeight: 700, padding: '4px 10px', borderRadius: 6, background: isAdmin ? '#EEF1FC' : '#ECFDF5', color: isAdmin ? '#0D1F6E' : '#059669', flexShrink: 0 }}>{isAdmin ? 'Admin' : 'Member'}</span>
                  )}

                  {/* Actions */}
                  {m.distributor_link_token && (
                    <button onClick={() => { navigator.clipboard.writeText(shareLinkFor(m.distributor_link_token!)); setCopySuccess(true); setTimeout(() => setCopySuccess(false), 2000) }} title="Copy this member's share link" style={{ flexShrink: 0, width: 32, height: 32, borderRadius: 8, background: '#EEF3FF', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#2B5CE6' }}>
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10 13a5 5 0 007 0l3-3a5 5 0 00-7-7l-1 1" /><path d="M14 11a5 5 0 00-7 0l-3 3a5 5 0 007 7l1-1" /></svg>
                    </button>
                  )}
                  {!isThisOwner && (
                    <button onClick={() => removeMember(m.id)} title="Remove member" style={{ flexShrink: 0, width: 32, height: 32, borderRadius: 8, background: '#FEF2F2', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#DC2626' }}>
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6" /><path d="M10 11v6M14 11v6" /></svg>
                    </button>
                  )}
                  </div>
                </div>
              )
            })}
          </div>
        )
      )}

      {/* Distributor leaderboard */}
      {activeTab === 'distributors' && (
        distributors.length === 0 ? (
          <div style={{ background: '#fff', border: '1.5px dashed #E2E8F0', borderRadius: 12, padding: '48px', textAlign: 'center' }}>
            <div style={{ fontSize: 32, marginBottom: 12 }}></div>
            <div style={{ fontSize: 16, fontWeight: 700, color: '#0D1F6E', marginBottom: 6 }}>No distributors yet</div>
            <div style={{ fontSize: 13, color: '#94A3B8', marginBottom: 20 }}>
              Distributors get a unique share link and climb a leaderboard by how much they raise. Invite someone as a Distributor to get started.
            </div>
            <button onClick={() => setShowInviteModal(true)} style={{
              background: '#0D1F6E', color: '#fff', padding: '10px 20px',
              borderRadius: 9, fontSize: 13, fontWeight: 700, border: 'none', cursor: 'pointer',
            }}>Invite a distributor →</button>
          </div>
        ) : (
          <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, overflow: 'hidden' }}>
            <div style={{ padding: '14px 16px', borderBottom: '1px solid #E8ECF4', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: '#0D1F6E' }}>Fundraising leaderboard</div>
              <button onClick={() => setShowInviteModal(true)}
                style={{ fontSize: 12, fontWeight: 700, color: '#2B5CE6', background: 'none', border: 'none', cursor: 'pointer' }}>
                + Add distributor
              </button>
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #E8ECF4' }}>
                  {['#', 'Distributor', 'Raised', 'Share link'].map(h => (
                    <th key={h} style={{ padding: '11px 16px', textAlign: 'left', fontSize: 11, fontWeight: 600, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.4px' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {distributors.map((d, i) => (
                  <tr key={d.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                    <td style={{ padding: '12px 16px' }}>
                      <span style={{
                        width: 24, height: 24, borderRadius: '50%',
                        background: i === 0 ? '#FEF3C7' : i === 1 ? '#F1F5F9' : '#F8FAFF',
                        color: i === 0 ? '#B45309' : '#64748B',
                        fontSize: 12, fontWeight: 800,
                        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                      }}>
                        {i + 1}
                      </span>
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: '#0D1F6E' }}>{d.name || 'Unnamed'}</div>
                      <div style={{ fontSize: 11, color: '#94A3B8' }}>{d.email || d.phone || ''}</div>
                    </td>
                    <td style={{ padding: '12px 16px', fontSize: 15, fontWeight: 800, color: '#059669' }}>$0</td>
                    <td style={{ padding: '12px 16px' }}>
                      {d.distributor_link_token && (
                        <button
                          onClick={() => { navigator.clipboard.writeText(`${window.location.origin}/join/${orgSlug}/${d.distributor_link_token}`); setCopySuccess(true); setTimeout(() => setCopySuccess(false), 2000) }}
                          style={{ fontSize: 11, fontWeight: 700, color: '#2B5CE6', background: '#EEF3FF', border: 'none', padding: '4px 9px', borderRadius: 5, cursor: 'pointer' }}>
                          Copy link
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      {/* Pending requests */}
      {activeTab === 'pending' && (
        pendingMembers.length === 0 ? (
          <div style={{ background: '#fff', border: '1.5px dashed #E2E8F0', borderRadius: 12, padding: '48px', textAlign: 'center', color: '#94A3B8', fontSize: 14 }}>No pending requests</div>
        ) : (
          <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, overflow: 'hidden' }}>
            {pendingMembers.map(m => (
              <div key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', borderBottom: '1px solid #F1F5F9' }}>
                <div style={{ width: 38, height: 38, borderRadius: '50%', background: '#FFFBEB', color: '#B45309', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, fontWeight: 800, flexShrink: 0 }}>{(m.name || '?').charAt(0).toUpperCase()}</div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 700, color: '#0D1F6E' }}>{m.name || 'Unnamed'}</div>
                  <div style={{ fontSize: 11.5, color: '#94A3B8' }}>{m.phone || m.email || ''}{m.requested_at ? ` · ${new Date(m.requested_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : ''}</div>
                  {m.join_reason && <div style={{ fontSize: 12, color: '#64748B', marginTop: 3, fontStyle: 'italic' }}>&ldquo;{m.join_reason}&rdquo;</div>}
                </div>
                <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                  <button onClick={() => approveMember(m.id)} style={{ fontSize: 12, fontWeight: 700, color: '#fff', background: '#059669', border: 'none', padding: '7px 14px', borderRadius: 7, cursor: 'pointer', fontFamily: 'inherit' }}>Approve</button>
                  <button onClick={() => declineMember(m.id)} style={{ fontSize: 12, fontWeight: 700, color: '#DC2626', background: '#fff', border: '1.5px solid #FECACA', padding: '7px 14px', borderRadius: 7, cursor: 'pointer', fontFamily: 'inherit' }}>Decline</button>
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {/* ── Invite Modal ── */}
      {showInviteModal && (
        <div style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          zIndex: 1000, padding: 16,
        }}>
          <div style={{
            background: '#fff', borderRadius: 14, padding: '24px',
            width: '100%', maxWidth: 440,
            boxShadow: '0 20px 60px rgba(0,0,0,0.15)',
          }}>
            {/* Modal header */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
              <div style={{ fontSize: 16, fontWeight: 800, color: '#0D1F6E' }}>Invite people to {orgName}</div>
              <button onClick={() => { setShowInviteModal(false); setInviteLink('') }}
                style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 20, color: '#94A3B8', lineHeight: 1 }}>×</button>
            </div>

            {/* Role — Member or Admin only */}
            <div style={{ marginBottom: 14 }}>
              <label style={{ fontSize: 12, fontWeight: 600, color: '#0D1F6E', display: 'block', marginBottom: 8 }}>Invite as</label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                {[
                  { id: 'member', label: 'Member', sub: 'Pays into pools, gets a share link' },
                  { id: 'admin', label: 'Admin', sub: 'Full access to manage the org' },
                ].map(r => (
                  <div key={r.id}
                    onClick={() => { setInviteRole(r.id); setInviteLink('') }}
                    style={{
                      border: `1.5px solid ${inviteRole === r.id ? '#2B5CE6' : '#E2E8F0'}`,
                      background: inviteRole === r.id ? '#F0F4FF' : '#fff',
                      borderRadius: 9, padding: '12px', cursor: 'pointer',
                    }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: '#0D1F6E' }}>{r.label}</div>
                    <div style={{ fontSize: 11.5, color: '#94A3B8', marginTop: 3, lineHeight: 1.4 }}>{r.sub}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Generate link */}
            {!inviteLink ? (
              <button onClick={generateInviteLink} style={{
                width: '100%', padding: '12px', borderRadius: 9, border: 'none',
                background: '#0D1F6E', color: '#fff', fontSize: 14, fontWeight: 700, cursor: 'pointer',
              }}>
                Generate invite link
              </button>
            ) : (
              <>
                {/* Link box */}
                <div style={{
                  background: '#F0F4FF', border: '1px solid rgba(43,92,230,0.2)',
                  borderRadius: 9, padding: '10px 12px',
                  display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12,
                }}>
                  <span style={{ fontSize: 11.5, color: '#0D1F6E', fontWeight: 600, flex: 1, wordBreak: 'break-all' }}>{inviteLink}</span>
                  <button onClick={copyLink} style={{
                    flexShrink: 0, background: copySuccess ? '#059669' : '#0D1F6E',
                    color: '#fff', border: 'none', borderRadius: 6, padding: '5px 10px',
                    fontSize: 11.5, fontWeight: 700, cursor: 'pointer', transition: 'background 0.2s',
                  }}>
                    {copySuccess ? 'Copied!' : 'Copy'}
                  </button>
                </div>

                {/* Share buttons */}
                <div style={{ marginBottom: 14 }}>
                  <div style={{ fontSize: 11, color: '#94A3B8', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.4px', marginBottom: 8 }}>Share via</div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    {[
                      { id: 'sms', label: ' SMS', bg: '#059669' },
                      { id: 'whatsapp', label: ' WhatsApp', bg: '#25D366' },
                      { id: 'facebook', label: ' Facebook', bg: '#1877F2' },
                      { id: 'messenger', label: ' Messenger', bg: '#0099FF' },
                    ].map(s => (
                      <button key={s.id} onClick={() => shareLink(s.id)} style={{
                        flex: 1, padding: '8px 4px', borderRadius: 8, border: 'none',
                        background: s.bg, color: '#fff', fontSize: 11, fontWeight: 700,
                        cursor: 'pointer', fontFamily: 'inherit',
                      }}>{s.label}</button>
                    ))}
                  </div>
                </div>

                <button onClick={() => { setInviteLink(''); generateInviteLink() }}
                  style={{ width: '100%', padding: '10px', borderRadius: 9, border: '1.5px solid #E2E8F0', background: '#fff', color: '#64748B', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>
                  Generate new link
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Admin access slide-over — all budgets or specific ones */}
      {adminPanel && (() => {
        const m = members.find(x => x.id === adminPanel)
        if (!m) return null
        const isAll = !!(m as any).all_budgets
        const isAdmin = m.role === 'org_admin' || m.role === 'admin'
        const assigned = memberBudgets[m.id] || []
        return (
          <div onClick={() => setAdminPanel(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.4)', zIndex: 1100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
            <div onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: 440, maxHeight: '90vh', background: '#fff', borderRadius: 16, overflowY: 'auto', padding: 24, boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 }}>
                <div style={{ fontSize: 18, fontWeight: 800, color: '#0D1F6E' }}>{m.name || 'Member'}</div>
                <button onClick={() => setAdminPanel(null)} style={{ background: '#F0F2F7', border: 'none', borderRadius: '50%', width: 30, height: 30, cursor: 'pointer', color: '#64748B', fontSize: 16 }}>×</button>
              </div>
              <div style={{ fontSize: 13, color: '#64748B', marginBottom: 18 }}>Admin access</div>

              <button onClick={() => makeAllBudgets(m)} style={{ width: '100%', textAlign: 'left', padding: '14px 16px', borderRadius: 12, border: `1.5px solid ${isAll ? '#2B5CE6' : '#E2E8F0'}`, background: isAll ? '#EFF4FF' : '#fff', cursor: 'pointer', fontFamily: 'inherit', marginBottom: 16 }}>
                <div style={{ fontSize: 14, fontWeight: 800, color: '#0D1F6E' }}>Organization Admin (all)</div>
                <div style={{ fontSize: 12, color: '#64748B', marginTop: 2 }}>Full access to every budget account.</div>
              </button>

              <div style={{ fontSize: 11.5, fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.4px', marginBottom: 8 }}>Or limit to specific budgets</div>
              {budgetAccounts.length === 0 ? (
                <div style={{ fontSize: 12.5, color: '#94A3B8', marginBottom: 16 }}>No budget accounts yet. Create some on the Budget page.</div>
              ) : budgetAccounts.map(a => {
                const checked = !isAll && assigned.includes(a.id)
                return (
                  <label key={a.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0', borderBottom: '1px solid #F1F5F9', cursor: 'pointer' }}>
                    <input type="checkbox" checked={checked} onChange={() => toggleBudget(m, a.id)} />
                    <span style={{ width: 10, height: 10, borderRadius: '50%', background: a.color, flexShrink: 0 }} />
                    <span style={{ fontSize: 14, color: '#0D1F6E' }}>{a.name}</span>
                  </label>
                )
              })}

              {isAdmin && (
                <button onClick={() => removeAdminAccess(m)} style={{ marginTop: 22, fontSize: 13, fontWeight: 700, color: '#DC2626', background: '#FEF2F2', border: 'none', borderRadius: 9, padding: '10px 16px', cursor: 'pointer', fontFamily: 'inherit' }}>Remove admin access</button>
              )}
            </div>
          </div>
        )
      })()}

    </div>
  )
}

const roleSelect: React.CSSProperties = { flexShrink: 0, padding: '7px 10px', borderRadius: 8, border: '1.5px solid #E2E8F0', background: '#fff', fontSize: 12.5, fontWeight: 700, color: '#0D1F6E', fontFamily: 'inherit', cursor: 'pointer', outline: 'none' }