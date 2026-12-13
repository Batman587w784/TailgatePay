'use client'
// app/dashboard/budget/page.tsx
// Switch-inspired budget accounts — virtual splits of the org's Stripe balance
// Admins create named accounts (Travel, Equipment, Tournament) and allocate money between them

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { useIsMobile } from '@/lib/useIsMobile'

interface BudgetAccount {
  id: string
  org_id: string
  name: string
  color: string
  allocated: number
  spent: number
  created_at: string
}

const ACCOUNT_COLORS = [
  '#0D1F6E', '#2B5CE6', '#059669', '#7C3AED',
  '#DC2626', '#D97706', '#0891B2', '#64748B',
]

const ACCOUNT_PRESETS: Record<string, string[]> = {
  sports_team: ['Travel', 'Equipment', 'Tournament', 'Uniforms', 'Training'],
  school_booster: ['Field Trips', 'Events', 'Supplies', 'Athletics', 'Arts'],
  greek: ['Social', 'Philanthropy', 'Brotherhood / Sisterhood', 'Recruitment', 'Operations'],
  community: ['Events', 'Outreach', 'Maintenance', 'General Fund'],
  nonprofit: ['Programs', 'Operations', 'Marketing', 'Reserve'],
}

export default function BudgetPage() {
  const supabase = createClient()
  const router = useRouter()
  const isMobile = useIsMobile()

  const [accounts, setAccounts] = useState<BudgetAccount[]>([])
  const [orgId, setOrgId] = useState('')
  const [orgType, setOrgType] = useState('sports_team')
  const [totalBalance, setTotalBalance] = useState(0)
  const [balanceConnected, setBalanceConnected] = useState(false)
  const [balanceLoading, setBalanceLoading] = useState(true)
  const [loading, setLoading] = useState(true)

  // Add account modal
  const [showAdd, setShowAdd] = useState(false)
  const [newName, setNewName] = useState('')
  const [newColor, setNewColor] = useState('#0D1F6E')
  const [newAmount, setNewAmount] = useState('')

  // Move money modal
  const [showMove, setShowMove] = useState(false)
  const [moveFrom, setMoveFrom] = useState('')
  const [moveTo, setMoveTo] = useState('')
  const [moveAmount, setMoveAmount] = useState('')

  // Ledger activity
  const [transactions, setTransactions] = useState<{ id: string; to_account_id: string | null; from_account_id: string | null; amount: number; note: string | null; source_type: string | null; created_at: string }[]>([])

  // Budget admins (who can manage each budget)
  const [orgMembers, setOrgMembers] = useState<{ id: string; name: string }[]>([])
  const [adminMap, setAdminMap] = useState<Record<string, string[]>>({})
  const [adminModal, setAdminModal] = useState<string | null>(null)
  // Withdraw → instant payout to the org's bank (Stripe Connect), custom amount.
  const [showWithdraw, setShowWithdraw] = useState(false)
  const [withdrawAmount, setWithdrawAmount] = useState('')
  const [withdrawBusy, setWithdrawBusy] = useState(false)
  const [withdrawErr, setWithdrawErr] = useState('')
  const [withdrawDone, setWithdrawDone] = useState('')
  async function confirmWithdraw() {
    const amt = parseFloat(withdrawAmount) || 0
    if (amt < 1) { setWithdrawErr('Enter an amount of at least $1.00'); return }
    if (amt > totalBalance) { setWithdrawErr('Amount exceeds your balance'); return }
    setWithdrawBusy(true); setWithdrawErr('')
    try {
      const res = await fetch('/api/stripe/instant-payout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ org_id: orgId, amount_cents: Math.round(amt * 100) }) })
      const data = await res.json()
      if (!res.ok) throw new Error(/instant payout/i.test(data.error || '') ? 'Enable instant payouts in your Stripe dashboard first.' : (data.error || 'Withdrawal failed'))
      setWithdrawDone(`Sent $${Number(data.net_amount).toFixed(2)} to your bank — arrives within minutes.`)
      setTotalBalance(b => Math.max(0, b - amt))
      setTimeout(() => { setShowWithdraw(false); setWithdrawDone(''); setWithdrawAmount('') }, 2600)
    } catch (e: any) { setWithdrawErr(e.message || 'Withdrawal failed') } finally { setWithdrawBusy(false) }
  }
  async function openStripeDashboard() {
    setWithdrawBusy(true); setWithdrawErr('')
    try {
      const res = await fetch('/api/stripe/dashboard-link', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ org_id: orgId }) })
      const data = await res.json()
      if (!res.ok || !data.url) throw new Error(data.error || 'Could not open Stripe')
      window.open(data.url, '_blank')
    } catch (e: any) { setWithdrawErr(e.message || 'Could not open Stripe') } finally { setWithdrawBusy(false) }
  }
  const [isOwner, setIsOwner] = useState(true)
  const [budgetIds, setBudgetIds] = useState<string[] | 'all'>('all')
  const [ownerName, setOwnerName] = useState('your org owner')
  // Per-team detail view
  const [selectedAccount, setSelectedAccount] = useState<string | null>(null)
  const [acctPools, setAcctPools] = useState<any[]>([])
  const [allPoolsForLink, setAllPoolsForLink] = useState<any[]>([])
  useEffect(() => {
    if (!selectedAccount || !orgId) { setAcctPools([]); return }
    ;(async () => {
      try {
        const { data: linked } = await supabase.from('tailgate_pools').select('id, name, collected_amount, type').eq('org_id', orgId).eq('budget_account_id', selectedAccount)
        setAcctPools(linked || [])
        const { data: all } = await supabase.from('tailgate_pools').select('id, name, budget_account_id').eq('org_id', orgId)
        setAllPoolsForLink(all || [])
      } catch { /* budget_account_id column may not exist yet */ }
    })()
  }, [selectedAccount, orgId])
  async function linkPool(poolId: string) {
    if (!selectedAccount) return
    await supabase.from('tailgate_pools').update({ budget_account_id: selectedAccount }).eq('id', poolId)
    const { data: linked } = await supabase.from('tailgate_pools').select('id, name, collected_amount, type').eq('org_id', orgId).eq('budget_account_id', selectedAccount)
    setAcctPools(linked || [])
    setAllPoolsForLink(p => p.map(x => x.id === poolId ? { ...x, budget_account_id: selectedAccount } : x))
  }

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) { router.push('/start'); return }

      // Resolve org + role via session (owner OR invited org_admin).
      const sres = await fetch('/api/session')
      const { session } = await sres.json().catch(() => ({ session: null }))
      const org = session?.org
      if (!org) { router.push('/start'); return }
      setOrgId(org.id)
      setOrgType(org.org_type || 'sports_team')
      const owner = !!session.isOwner
      setIsOwner(owner)
      const assigned = session.budgetIds
      setBudgetIds(assigned)
      if (!owner) {
        const { data: ownerRow } = await supabase.from('users').select('first_name, last_name').eq('id', org.owner_id).maybeSingle()
        const nm = [ownerRow?.first_name, ownerRow?.last_name].filter(Boolean).join(' ')
        if (nm) setOwnerName(nm)
      }

      const { data: allAccts } = await supabase
        .from('budget_accounts')
        .select('*')
        .eq('org_id', org.id)
        .order('created_at', { ascending: true })

      const data = (owner || assigned === 'all') ? (allAccts ?? []) : (allAccts ?? []).filter(a => (assigned as string[]).includes(a.id))
      setAccounts(data)
      setLoading(false)

      // Recent ledger movements (pool payments in, transfers)
      const { data: tx } = await supabase
        .from('budget_transactions')
        .select('id, to_account_id, from_account_id, amount, note, source_type, created_at')
        .eq('org_id', org.id)
        .order('created_at', { ascending: false })
        .limit(15)
      setTransactions(tx ?? [])

      // Members (assignable as budget admins) + current assignments
      const { data: members } = await supabase.from('org_members').select('id, name').eq('org_id', org.id).order('created_at', { ascending: true })
      setOrgMembers(members ?? [])
      const acctIds = (data ?? []).map(a => a.id)
      if (acctIds.length) {
        const { data: assigns } = await supabase.from('budget_account_admins').select('account_id, member_id').in('account_id', acctIds)
        const m: Record<string, string[]> = {}
        for (const a of assigns ?? []) { (m[a.account_id] = m[a.account_id] || []).push(a.member_id) }
        setAdminMap(m)
      }

      // Real Stripe balance — the primary balance is the org's available Stripe funds
      try {
        const res = await fetch(`/api/stripe/balance?org_id=${org.id}`)
        const bd = await res.json()
        if (res.ok) {
          setTotalBalance(bd.available ?? 0)
          setBalanceConnected(!!bd.connected)
        }
      } catch {
        /* leave balance at 0 */
      } finally {
        setBalanceLoading(false)
      }
    }
    load()
  }, [])

  const totalAllocated = accounts.reduce((s, a) => s + (a.allocated ?? 0), 0)
  const totalSpent = accounts.reduce((s, a) => s + (a.spent ?? 0), 0)
  const unallocated = Math.max(0, totalBalance - totalAllocated)
  const fmt = (n: number) => n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })

  async function addAccount() {
    if (!newName.trim()) return
    if (!orgId) { alert('Still loading your org — try again in a moment.'); return }
    const { data, error } = await supabase.from('budget_accounts').insert({
      org_id: orgId,
      name: newName,
      color: newColor,
      allocated: newAmount ? parseFloat(newAmount) : 0,
      spent: 0,
    }).select().single()

    if (error) { alert(`Could not create budget: ${error.message}`); return }
    if (data) {
      setAccounts(prev => [...prev, data])
      setNewName(''); setNewColor('#0D1F6E'); setNewAmount('')
      setShowAdd(false)
    }
  }

  async function addPreset(name: string) {
    if (!orgId) { alert('Still loading your org — try again in a moment.'); return }
    const color = ACCOUNT_COLORS[accounts.length % ACCOUNT_COLORS.length]
    const { data, error } = await supabase.from('budget_accounts').insert({
      org_id: orgId, name, color, allocated: 0, spent: 0,
    }).select().single()
    if (error) { alert(`Could not create budget: ${error.message}`); return }
    if (data) setAccounts(prev => [...prev, data])
  }

  async function moveMoneySubmit() {
    const amt = parseFloat(moveAmount)
    if (!moveFrom || !moveTo || !amt || moveFrom === moveTo) return

    const fromAcc = accounts.find(a => a.id === moveFrom)
    const toAcc = accounts.find(a => a.id === moveTo)
    if (!fromAcc || !toAcc) return
    if (fromAcc.allocated < amt) { alert('Not enough in that account'); return }

    // Update both accounts
    await Promise.all([
      supabase.from('budget_accounts').update({ allocated: fromAcc.allocated - amt }).eq('id', moveFrom),
      supabase.from('budget_accounts').update({ allocated: toAcc.allocated + amt }).eq('id', moveTo),
    ])

    setAccounts(prev => prev.map(a => {
      if (a.id === moveFrom) return { ...a, allocated: a.allocated - amt }
      if (a.id === moveTo) return { ...a, allocated: a.allocated + amt }
      return a
    }))

    // Log the transfer so it shows in Recent activity
    const { data: tx } = await supabase.from('budget_transactions').insert({
      org_id: orgId, from_account_id: moveFrom, to_account_id: moveTo, amount: amt, source_type: 'transfer',
      note: `Moved ${fromAcc.name} → ${toAcc.name}`,
    }).select('id, to_account_id, from_account_id, amount, note, source_type, created_at').single()
    if (tx) setTransactions(prev => [tx, ...prev])

    setShowMove(false); setMoveFrom(''); setMoveTo(''); setMoveAmount('')
  }

  async function deleteAccount(id: string) {
    if (!confirm('Remove this account? Any allocated funds return to your main balance.')) return
    const { error } = await supabase.from('budget_accounts').delete().eq('id', id)
    if (error) { alert(`Could not remove budget: ${error.message}`); return }
    setAccounts(prev => prev.filter(a => a.id !== id))
  }

  async function toggleAdmin(accountId: string, memberId: string) {
    const current = adminMap[accountId] || []
    const has = current.includes(memberId)
    setAdminMap(prev => ({ ...prev, [accountId]: has ? current.filter(id => id !== memberId) : [...current, memberId] }))
    if (has) await supabase.from('budget_account_admins').delete().eq('account_id', accountId).eq('member_id', memberId)
    else await supabase.from('budget_account_admins').insert({ account_id: accountId, member_id: memberId })
  }

  const presets = ACCOUNT_PRESETS[orgType] ?? ACCOUNT_PRESETS.sports_team
  const unusedPresets = presets.filter(p => !accounts.find(a => a.name.toLowerCase() === p.toLowerCase()))

  if (loading) return (
    <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', height: 300 }}>
      <div style={{ width: 32, height: 32, borderRadius: '50%', border: '3px solid #E2E8F0', borderTopColor: '#2B5CE6', animation: 'spin .7s linear infinite' }} />
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </div>
  )

  return (
    <div style={{ padding: isMobile ? '16px 14px 24px' : '24px 28px', maxWidth: 700, margin: '0 auto', fontFamily: "'DM Sans', system-ui, sans-serif" }}>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}@keyframes pulse{0%,100%{opacity:1}50%{opacity:0.45}}`}</style>

      {/* Header */}
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ fontSize: 22, fontWeight: 800, color: '#0D1F6E', marginBottom: 4 }}>Budgets</h1>
        <p style={{ fontSize: 13.5, color: '#64748B' }}>Allocate your balance into named accounts. Keep travel money separate from equipment — no more guessing where funds went.</p>
      </div>

      {/* Non-owner access banner / empty state */}
      {!isOwner && (
        accounts.length > 0 ? (
          <div style={{ background: '#EEF1FC', border: '1px solid #C7D0E8', borderRadius: 12, padding: '12px 16px', marginBottom: 20, fontSize: 13.5, fontWeight: 600, color: '#0D1F6E' }}>You have access to {accounts.length} budget account{accounts.length === 1 ? '' : 's'}.</div>
        ) : (
          <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 14, padding: '28px 24px', marginBottom: 20, textAlign: 'center' }}>
            <div style={{ fontSize: 16, fontWeight: 800, color: '#0D1F6E', marginBottom: 6 }}>No budget accounts assigned yet</div>
            <div style={{ fontSize: 13.5, color: '#64748B' }}>Contact {ownerName} to request access.</div>
          </div>
        )
      )}

      {/* Balance overview — owner only (Primary Balance is private) */}
      {isOwner && (
      <div style={{ background: 'linear-gradient(135deg, #0D1F6E 0%, #2B5CE6 100%)', borderRadius: 14, padding: '20px 24px', marginBottom: 20, color: '#fff' }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.6)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 4 }}>Primary Balance</div>
        {balanceLoading ? (
          <div style={{ height: 36, width: 180, borderRadius: 8, background: 'rgba(255,255,255,0.18)', animation: 'pulse 1.4s ease-in-out infinite', marginBottom: 16 }} />
        ) : !balanceConnected ? (
          <a href="/dashboard/settings" style={{ display: 'inline-block', fontSize: 16, fontWeight: 700, color: '#fff', textDecoration: 'underline', marginBottom: 16 }}>
            Connect Stripe to see your balance →
          </a>
        ) : (
          <>
            <div style={{ fontSize: 36, fontWeight: 800, marginBottom: 12 }}>${fmt(totalBalance)}</div>
            <button onClick={() => { setShowWithdraw(true); setWithdrawErr(''); setWithdrawDone(''); setWithdrawAmount(totalBalance > 0 ? totalBalance.toFixed(2) : '') }} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: 'rgba(255,255,255,0.15)', color: '#fff', border: '1.5px solid rgba(255,255,255,0.45)', borderRadius: 999, padding: '7px 16px', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', marginBottom: 14 }}>Withdraw →</button>
          </>
        )}
        <div style={{ display: 'flex', gap: 24 }}>
          <div>
            <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)', marginBottom: 2 }}>Allocated</div>
            <div style={{ fontSize: 16, fontWeight: 700 }}>${fmt(totalAllocated)}</div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)', marginBottom: 2 }}>Unassigned</div>
            <div style={{ fontSize: 16, fontWeight: 700 }}>${fmt(unallocated)}</div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)', marginBottom: 2 }}>Spent</div>
            <div style={{ fontSize: 16, fontWeight: 700 }}>${fmt(totalSpent)}</div>
          </div>
        </div>
        {/* Allocation bar */}
        {totalBalance > 0 && (
          <div style={{ marginTop: 14, height: 6, background: 'rgba(255,255,255,0.2)', borderRadius: 3, overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${Math.min(100, (totalAllocated / totalBalance) * 100)}%`, background: '#fff', borderRadius: 3 }} />
          </div>
        )}
      </div>
      )}

      {/* Action buttons — owner only */}
      {isOwner && (
      <div style={{ display: 'flex', gap: 10, marginBottom: 24 }}>
        <button onClick={() => setShowMove(true)} disabled={accounts.length < 2}
          style={{ flex: isMobile ? 1 : undefined, justifyContent: 'center', display: 'flex', alignItems: 'center', gap: 7, padding: '11px 16px', borderRadius: 8, border: '1.5px solid #E2E8F0', background: '#fff', color: '#0D1F6E', fontSize: 13, fontWeight: 700, cursor: accounts.length < 2 ? 'not-allowed' : 'pointer', fontFamily: 'inherit', opacity: accounts.length < 2 ? 0.5 : 1 }}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 014-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 01-4 4H3"/></svg>
          Move Money
        </button>
        <button onClick={() => setShowAdd(true)}
          style={{ flex: isMobile ? 1 : undefined, justifyContent: 'center', display: 'flex', alignItems: 'center', gap: 7, padding: '11px 16px', borderRadius: 8, border: 'none', background: '#0D1F6E', color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          Add budget
        </button>
      </div>
      )}

      {/* Account tiles — Switch style */}
      {accounts.length === 0 ? (isOwner ? (
        <div style={{ background: '#fff', border: '1.5px dashed #E2E8F0', borderRadius: 12, padding: '40px', textAlign: 'center', marginBottom: 20 }}>
          <div style={{ width: 48, height: 48, borderRadius: 12, background: '#EEF1FC', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 14px' }}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#2B5CE6" strokeWidth="2" strokeLinecap="round"><rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/></svg>
          </div>
          <div style={{ fontSize: 15, fontWeight: 700, color: '#0D1F6E', marginBottom: 6 }}>No budget accounts yet</div>
          <div style={{ fontSize: 13, color: '#94A3B8', marginBottom: 16 }}>Create accounts to organize where your money goes — Travel, Equipment, Uniforms, and more.</div>
          <button onClick={() => setShowAdd(true)} style={{ padding: '10px 20px', borderRadius: 9, border: 'none', background: '#0D1F6E', color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>Create your first budget</button>
        </div>
      ) : null) : (
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(2, 1fr)' : 'repeat(3, 1fr)', gap: 10, marginBottom: 20 }}>
          {accounts.map(acc => {
            const pct = acc.allocated > 0 ? Math.min(100, Math.round((acc.spent / acc.allocated) * 100)) : 0
            const remaining = acc.allocated - acc.spent
            return (
              <div key={acc.id} onClick={() => setSelectedAccount(acc.id)} style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, padding: '16px', position: 'relative', overflow: 'hidden', cursor: 'pointer' }}>
                {/* Color strip */}
                <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 3, background: acc.color, borderRadius: '12px 12px 0 0' }} />
                <div style={{ fontSize: 12.5, fontWeight: 700, color: '#64748B', marginBottom: 6, marginTop: 4 }}>{acc.name}</div>
                <div style={{ fontSize: 22, fontWeight: 800, color: '#0D1F6E', marginBottom: 2 }}>${(remaining >= 0 ? remaining : 0).toLocaleString()}</div>
                <div style={{ fontSize: 11, color: '#94A3B8', marginBottom: 10 }}>of ${acc.allocated.toLocaleString()} allocated</div>
                {acc.allocated > 0 && (
                  <div style={{ height: 4, background: '#F0F2F7', borderRadius: 2, overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${pct}%`, background: acc.color, borderRadius: 2, opacity: 0.6 }} />
                  </div>
                )}
                {/* Admins with access to this budget */}
                <div onClick={(e) => { e.stopPropagation(); setAdminModal(acc.id) }} style={{ marginTop: 12, display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                  {(adminMap[acc.id] || []).slice(0, 3).map(mid => {
                    const m = orgMembers.find(x => x.id === mid)
                    return <span key={mid} style={{ width: 20, height: 20, borderRadius: '50%', background: '#EEF1FC', color: '#0D1F6E', fontSize: 9.5, fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>{(m?.name || '?').charAt(0).toUpperCase()}</span>
                  })}
                  <span style={{ fontSize: 11, fontWeight: 700, color: '#2B5CE6' }}>
                    {(adminMap[acc.id]?.length || 0) > 0 ? `${adminMap[acc.id].length} admin${adminMap[acc.id].length > 1 ? 's' : ''}` : '+ Assign admins'}
                  </span>
                </div>
                <button onClick={(e) => { e.stopPropagation(); deleteAccount(acc.id) }} style={{ position: 'absolute', top: 10, right: 10, background: 'none', border: 'none', cursor: 'pointer', color: '#E2E8F0', fontSize: 14, lineHeight: 1 }}>×</button>
              </div>
            )
          })}
        </div>
      )}

      {/* Quick-add presets from org type */}
      {unusedPresets.length > 0 && (
        <div>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 10 }}>Suggested for your org type</div>
          <div style={{ display: 'flex', flexWrap: isMobile ? 'nowrap' : 'wrap', gap: 8, overflowX: isMobile ? 'auto' : 'visible', WebkitOverflowScrolling: 'touch' }}>
            {unusedPresets.map(p => (
              <button key={p} onClick={() => addPreset(p)} style={{ flexShrink: 0,
                padding: '7px 14px', borderRadius: 8,
                border: '1.5px dashed #E2E8F0', background: '#fff',
                color: '#64748B', fontSize: 12.5, fontWeight: 600,
                cursor: 'pointer', fontFamily: 'inherit',
              }}>+ {p}</button>
            ))}
          </div>
        </div>
      )}

      {/* ── Recent activity (ledger) ── */}
      {transactions.length === 0 && (
        <div style={{ marginTop: 28, background: '#fff', border: '1.5px dashed #E2E8F0', borderRadius: 12, padding: '32px', textAlign: 'center', fontSize: 13.5, color: '#94A3B8' }}>
          Make your first payment collection to see your balance here.
        </div>
      )}
      {transactions.length > 0 && (
        <div style={{ marginTop: 28 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 10 }}>Recent activity</div>
          <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, overflow: 'hidden' }}>
            {transactions.map((t, i) => {
              const toName = accounts.find(a => a.id === t.to_account_id)?.name
              const fromName = accounts.find(a => a.id === t.from_account_id)?.name
              const isPoolIn = !!t.to_account_id && !t.from_account_id
              const label = t.source_type === 'pool'
                ? (t.note || 'Pool payment')
                : (t.from_account_id && t.to_account_id ? `Moved ${fromName || '—'} → ${toName || '—'}` : (t.note || 'Movement'))
              return (
                <div key={t.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', borderBottom: i < transactions.length - 1 ? '1px solid #F1F5F9' : 'none' }}>
                  <div style={{ minWidth: 0, marginRight: 12 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: '#0D1F6E', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</div>
                    <div style={{ fontSize: 11.5, color: '#94A3B8' }}>
                      {toName ? `Into ${toName} · ` : ''}{new Date(t.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                    </div>
                  </div>
                  <div style={{ fontSize: 14, fontWeight: 800, color: isPoolIn ? '#059669' : '#0D1F6E', flexShrink: 0 }}>
                    {isPoolIn ? '+' : ''}${Number(t.amount).toLocaleString()}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* ── Add budget Modal ── */}
      {showAdd && (
        <Modal title="Add budget" onClose={() => setShowAdd(false)}>
          <div style={{ marginBottom: 14 }}>
            <label style={lbl}>Account name</label>
            <input style={inp} type="text" placeholder="e.g. Travel, Equipment, Tournament" value={newName}
              onChange={e => setNewName(e.target.value)} autoFocus />
          </div>
          <div style={{ marginBottom: 14 }}>
            <label style={lbl}>Color</label>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {ACCOUNT_COLORS.map(c => (
                <div key={c} onClick={() => setNewColor(c)} style={{ width: 28, height: 28, borderRadius: '50%', background: c, cursor: 'pointer', border: newColor === c ? '3px solid #0D1F6E' : '2px solid transparent', outline: newColor === c ? '2px solid #0D1F6E' : 'none', outlineOffset: 2 }} />
              ))}
            </div>
          </div>
          <div style={{ marginBottom: 18 }}>
            <label style={lbl}>Initial allocation <span style={{ fontWeight: 400, color: '#94A3B8' }}>— optional</span></label>
            <div style={{ position: 'relative' }}>
              <span style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#64748B' }}>$</span>
              <input style={{ ...inp, paddingLeft: 28 }} type="number" placeholder="0.00" value={newAmount} onChange={e => setNewAmount(e.target.value)} />
            </div>
            <p style={{ fontSize: 12, color: '#94A3B8', marginTop: 4 }}>Allocate funds from your primary balance</p>
          </div>
          <button onClick={addAccount} disabled={!newName.trim()} style={{ width: '100%', padding: '12px', borderRadius: 9, border: 'none', background: newName.trim() ? '#0D1F6E' : '#CBD5E1', color: '#fff', fontSize: 14, fontWeight: 700, cursor: newName.trim() ? 'pointer' : 'not-allowed', fontFamily: 'inherit' }}>
            Create budget
          </button>
        </Modal>
      )}

      {/* ── Move Money Modal ── */}
      {showMove && (
        <Modal title="Move Money" onClose={() => setShowMove(false)}>
          <p style={{ fontSize: 13, color: '#64748B', marginBottom: 16, lineHeight: 1.5 }}>Transfer allocated funds between accounts. This is internal bookkeeping only.</p>
          <div style={{ marginBottom: 14 }}>
            <label style={lbl}>From</label>
            <select style={{ ...inp }} value={moveFrom} onChange={e => setMoveFrom(e.target.value)}>
              <option value="">Select account...</option>
              {accounts.map(a => <option key={a.id} value={a.id}>{a.name} (${a.allocated.toLocaleString()})</option>)}
            </select>
          </div>
          <div style={{ marginBottom: 14 }}>
            <label style={lbl}>To</label>
            <select style={{ ...inp }} value={moveTo} onChange={e => setMoveTo(e.target.value)}>
              <option value="">Select account...</option>
              {accounts.filter(a => a.id !== moveFrom).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
          <div style={{ marginBottom: 18 }}>
            <label style={lbl}>Amount</label>
            <div style={{ position: 'relative' }}>
              <span style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#64748B' }}>$</span>
              <input style={{ ...inp, paddingLeft: 28 }} type="number" placeholder="0.00" value={moveAmount} onChange={e => setMoveAmount(e.target.value)} />
            </div>
          </div>
          <button onClick={moveMoneySubmit} disabled={!moveFrom || !moveTo || !moveAmount} style={{ width: '100%', padding: '12px', borderRadius: 9, border: 'none', background: moveFrom && moveTo && moveAmount ? '#0D1F6E' : '#CBD5E1', color: '#fff', fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
            Move money
          </button>
        </Modal>
      )}

      {/* ── Assign Admins Modal ── */}
      {adminModal && (
        <Modal title="Assign admins" onClose={() => setAdminModal(null)}>
          <p style={{ fontSize: 13, color: '#64748B', marginBottom: 14, lineHeight: 1.5 }}>
            Choose who can manage this budget. (Scoped access fully applies once roles are enabled.)
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {orgMembers.map(m => {
              const checked = (adminMap[adminModal] || []).includes(m.id)
              return (
                <label key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 9, border: `1.5px solid ${checked ? '#2B5CE6' : '#E2E8F0'}`, background: checked ? '#F0F4FF' : '#fff', cursor: 'pointer' }}>
                  <input type="checkbox" checked={checked} onChange={() => toggleAdmin(adminModal, m.id)} style={{ width: 16, height: 16, accentColor: '#2B5CE6' }} />
                  <span style={{ fontSize: 13.5, fontWeight: 600, color: '#0D1F6E' }}>{m.name || 'Member'}</span>
                </label>
              )
            })}
            {/* Invite more — always at the end of the list */}
            <button onClick={() => router.push('/dashboard/members')} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, padding: '10px 12px', borderRadius: 9, border: '1.5px dashed #C7D0E8', background: '#F8FAFF', color: '#2B5CE6', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2" /><circle cx="9" cy="7" r="4" /><line x1="19" y1="8" x2="19" y2="14" /><line x1="16" y1="11" x2="22" y2="11" /></svg>
              Invite more people
            </button>
          </div>
          <button onClick={() => setAdminModal(null)} style={{ width: '100%', marginTop: 16, padding: '12px', borderRadius: 9, border: 'none', background: '#0D1F6E', color: '#fff', fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
            Done
          </button>
        </Modal>
      )}

      {/* ── Withdraw modal → instant payout (custom amount) ── */}
      {showWithdraw && (
        <Modal title="Withdraw to your bank" onClose={() => { if (!withdrawBusy) setShowWithdraw(false) }}>
          {withdrawDone ? (
            <div style={{ background: '#ECFDF5', color: '#059669', fontWeight: 700, fontSize: 13.5, borderRadius: 10, padding: '14px 16px', textAlign: 'center' }}>{withdrawDone}</div>
          ) : (
            <>
              <label style={lbl}>Amount to withdraw</label>
              <div style={{ display: 'flex', alignItems: 'center', border: '1.5px solid #E2E8F0', borderRadius: 10, padding: '0 12px', marginBottom: 6 }}>
                <span style={{ color: '#64748B', fontSize: 16 }}>$</span>
                <input inputMode="decimal" autoFocus value={withdrawAmount} onChange={e => setWithdrawAmount(e.target.value.replace(/[^0-9.]/g, ''))} placeholder="0.00" style={{ flex: 1, border: 'none', outline: 'none', padding: '12px 8px', fontSize: 16, fontWeight: 700, color: '#0D1F6E', fontFamily: 'inherit' }} />
                <button onClick={() => setWithdrawAmount(totalBalance > 0 ? totalBalance.toFixed(2) : '')} style={{ background: 'none', border: 'none', color: '#2B5CE6', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', flexShrink: 0 }}>Max</button>
              </div>
              <div style={{ fontSize: 11.5, color: '#94A3B8', marginBottom: 12 }}>Available: ${fmt(totalBalance)}</div>

              {(() => { const a = parseFloat(withdrawAmount) || 0; const fee = Math.ceil(a * 100 * 0.02) / 100; const net = Math.max(0, a - fee); return (
                <div style={{ background: '#F8FAFF', borderRadius: 10, padding: '12px 14px', marginBottom: 14, fontSize: 13 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}><span style={{ color: '#64748B' }}>Instant payout fee (2%)</span><span style={{ fontWeight: 700, color: '#0D1F6E' }}>${fee.toFixed(2)}</span></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#64748B' }}>You&apos;ll receive</span><span style={{ fontWeight: 800, color: '#059669' }}>${net.toFixed(2)}</span></div>
                  <div style={{ fontSize: 11.5, color: '#94A3B8', marginTop: 6 }}>Arrives in minutes via Stripe</div>
                </div>
              ) })()}

              {withdrawErr && <div style={{ color: '#DC2626', fontSize: 12.5, marginBottom: 10 }}>{withdrawErr}</div>}
              <button onClick={confirmWithdraw} disabled={withdrawBusy} style={{ width: '100%', padding: '12px', borderRadius: 9, border: 'none', background: withdrawBusy ? '#94A3B8' : '#0D1F6E', color: '#fff', fontSize: 14, fontWeight: 700, cursor: withdrawBusy ? 'wait' : 'pointer', fontFamily: 'inherit' }}>{withdrawBusy ? 'Sending…' : 'Withdraw instantly →'}</button>
              <button onClick={openStripeDashboard} disabled={withdrawBusy} style={{ width: '100%', marginTop: 8, padding: '10px', borderRadius: 9, border: 'none', background: 'none', color: '#64748B', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>or manage payouts &amp; bank in Stripe →</button>
            </>
          )}
        </Modal>
      )}

      {/* ── Per-team account detail (slide-over) ── */}
      {selectedAccount && (() => {
        const acc = accounts.find(a => a.id === selectedAccount)
        if (!acc) return null
        const remaining = (acc.allocated || 0) - (acc.spent || 0)
        const txns = transactions.filter((t: any) => t.to_account_id === acc.id || t.from_account_id === acc.id)
        const collected = acctPools.reduce((s, p) => s + (Number(p.collected_amount) || 0), 0)
        const unlinked = allPoolsForLink.filter(p => !p.budget_account_id)
        return (
          <div onClick={() => setSelectedAccount(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.4)', zIndex: 1100, display: 'flex', justifyContent: 'flex-end', fontFamily: "'DM Sans', system-ui, sans-serif" }}>
            <div onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: 440, height: '100%', background: '#fff', overflowY: 'auto', padding: 24, boxShadow: '-10px 0 40px rgba(0,0,0,0.15)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ width: 12, height: 12, borderRadius: '50%', background: acc.color }} />
                  <span style={{ fontSize: 18, fontWeight: 800, color: '#0D1F6E' }}>{acc.name}</span>
                </div>
                <button onClick={() => setSelectedAccount(null)} style={{ background: '#F0F2F7', border: 'none', borderRadius: '50%', width: 30, height: 30, cursor: 'pointer', color: '#64748B', fontSize: 16 }}>×</button>
              </div>
              <div style={{ display: 'flex', gap: 22, margin: '16px 0 22px' }}>
                <div><div style={st.lab}>Allocated</div><div style={st.val}>${(acc.allocated || 0).toLocaleString()}</div></div>
                <div><div style={st.lab}>Spent</div><div style={st.val}>${(acc.spent || 0).toLocaleString()}</div></div>
                <div><div style={st.lab}>Remaining</div><div style={{ ...st.val, color: '#059669' }}>${Math.max(0, remaining).toLocaleString()}</div></div>
              </div>

              <div style={st.h}>Payments assigned</div>
              {acctPools.length === 0 ? <div style={st.empty}>No payments assigned yet.</div> : acctPools.map(p => (
                <div key={p.id} style={st.row}><span style={{ fontSize: 13, color: '#0D1F6E' }}>{p.name}</span><span style={{ fontSize: 13, fontWeight: 700, color: '#059669' }}>${Number(p.collected_amount || 0).toLocaleString()}</span></div>
              ))}
              {acctPools.length > 0 && <div style={{ ...st.row, borderBottom: 'none' }}><span style={{ fontSize: 12.5, fontWeight: 700, color: '#64748B' }}>Collected via this account</span><span style={{ fontSize: 13, fontWeight: 800, color: '#0D1F6E' }}>${collected.toLocaleString()}</span></div>}
              <select value="" onChange={e => { if (e.target.value) linkPool(e.target.value) }} style={{ ...inp, marginTop: 8 }}>
                <option value="">+ Assign a payment to this account…</option>
                {unlinked.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>

              <div style={{ ...st.h, marginTop: 24 }}>Recent transactions</div>
              {txns.length === 0 ? <div style={st.empty}>No transactions yet.</div> : txns.map((t: any) => (
                <div key={t.id} style={st.row}>
                  <div><div style={{ fontSize: 13, color: '#0D1F6E' }}>{t.note || t.source_type || 'Movement'}</div><div style={{ fontSize: 11, color: '#94A3B8' }}>{new Date(t.created_at).toLocaleDateString()}</div></div>
                  <span style={{ fontSize: 13, fontWeight: 700, color: t.to_account_id === acc.id ? '#059669' : '#DC2626' }}>{t.to_account_id === acc.id ? '+' : '−'}${Number(t.amount || 0).toLocaleString()}</span>
                </div>
              ))}

              <div style={{ display: 'flex', gap: 8, marginTop: 24, flexWrap: 'wrap' }}>
                <button onClick={() => { setSelectedAccount(null); setShowMove(true) }} style={st.btn}>Move money</button>
                <button onClick={() => setAdminModal(acc.id)} style={st.btn}>Assign admins</button>
              </div>
            </div>
          </div>
        )
      })()}
    </div>
  )
}

const st: Record<string, React.CSSProperties> = {
  lab: { fontSize: 10.5, color: '#94A3B8', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.3px' },
  val: { fontSize: 18, fontWeight: 800, color: '#0D1F6E' },
  h: { fontSize: 12, fontWeight: 800, color: '#0D1F6E', textTransform: 'uppercase', letterSpacing: '0.4px', marginBottom: 8 },
  empty: { fontSize: 12.5, color: '#94A3B8', marginBottom: 8 },
  row: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid #F1F5F9' },
  btn: { flex: 1, minWidth: 120, padding: '10px', borderRadius: 9, border: '1.5px solid #E2E8F0', background: '#fff', color: '#0D1F6E', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' },
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16 }}>
      <div style={{ background: '#fff', borderRadius: 14, padding: '24px', width: '100%', maxWidth: 400, boxShadow: '0 20px 60px rgba(0,0,0,0.15)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
          <div style={{ fontSize: 16, fontWeight: 800, color: '#0D1F6E' }}>{title}</div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 20, color: '#94A3B8', lineHeight: 1 }}>×</button>
        </div>
        {children}
      </div>
    </div>
  )
}

const lbl: React.CSSProperties = { display: 'block', fontSize: 12.5, fontWeight: 600, color: '#0D1F6E', marginBottom: 6 }
const inp: React.CSSProperties = { width: '100%', padding: '10px 12px', border: '1.5px solid #E2E8F0', borderRadius: 9, fontSize: 14, fontFamily: 'inherit', color: '#0F172A', background: '#fff', outline: 'none' }