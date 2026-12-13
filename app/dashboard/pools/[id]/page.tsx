'use client'
// app/dashboard/pools/[id]/page.tsx

import { useState, useEffect, use } from 'react'
import { TicketCheckIn } from '@/components/TicketCheckIn'
import { ConcessionMenu } from '@/components/ConcessionMenu'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import Link from 'next/link'
import { ShareModal } from '@/components/ShareModal'

interface Contributor {
  id: string
  name: string
  email: string | null
  phone: string | null
  status: 'paid' | 'unpaid' | 'partial'
  amount_due: number
  amount_paid: number
  payment_method: string | null
  paid_at: string | null
  agreement_signed: boolean
  form_responses: Record<string, any> | null
}

interface Pool {
  id: string
  name: string
  description: string | null
  type: string
  target_amount: number | null
  amount_per_person: number | null
  collected_amount: number
  is_public: boolean
  is_active: boolean
  due_date: string | null
  cover_gradient: string | null
  cover_image_url: string | null
  payout_account_id: string | null
  budget_account_id: string | null
  accept_cash: boolean | null
  settings: { show_who_paid?: boolean; auto_reminders?: boolean } | null
  orgs: { id: string; name: string; slug: string; stripe_account_id: string | null }
}

export default function PoolDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const supabase = createClient()
  const router = useRouter()

  const [pool, setPool] = useState<Pool | null>(null)
  const [contributors, setContributors] = useState<Contributor[]>([])
  const [loading, setLoading] = useState(true)
  const [sendingReminder, setSendingReminder] = useState<string | null>(null)
  const [copiedLink, setCopiedLink] = useState(false)
  const [filter, setFilter] = useState<'all' | 'paid' | 'unpaid'>('all')
  const [expandedRow, setExpandedRow] = useState<string | null>(null)
  const [payoutAccount, setPayoutAccount] = useState<{ name: string; color: string } | null>(null)
  const [showQR, setShowQR] = useState(false)
  // Editable settings
  const [budgetAccounts, setBudgetAccounts] = useState<{ id: string; name: string }[]>([])
  const [edit, setEdit] = useState({ name: '', description: '', target_amount: '', amount_per_person: '', due_date: '', accept_cash: false, budget_account_id: '', is_active: true })
  const [saving, setSaving] = useState(false)
  const [savedAt, setSavedAt] = useState(false)

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) { router.push('/start'); return }

      const { data: poolData } = await supabase
        .from('tailgate_pools')
        .select('*, orgs(id, name, slug, stripe_account_id)')
        .eq('id', id)
        .single()

      if (!poolData) { router.push('/dashboard/pools'); return }
      setPool(poolData)
      setEdit({
        name: poolData.name || '',
        description: poolData.description || '',
        target_amount: poolData.target_amount != null ? String(poolData.target_amount) : '',
        amount_per_person: poolData.amount_per_person != null ? String(poolData.amount_per_person) : '',
        due_date: poolData.due_date ? String(poolData.due_date).slice(0, 10) : '',
        accept_cash: !!poolData.accept_cash,
        budget_account_id: poolData.budget_account_id || poolData.payout_account_id || '',
        is_active: poolData.is_active !== false,
      })

      const linkedBudget = poolData.budget_account_id || poolData.payout_account_id
      if (linkedBudget) {
        const { data: acct } = await supabase.from('budget_accounts').select('name, color').eq('id', linkedBudget).single()
        if (acct) setPayoutAccount(acct)
      }
      const { data: accts } = await supabase.from('budget_accounts').select('id, name').eq('org_id', poolData.orgs.id).order('created_at', { ascending: true })
      setBudgetAccounts(accts ?? [])

      const { data: contribs } = await supabase
        .from('pool_contributors')
        .select('*')
        .eq('pool_id', id)
        .order('created_at', { ascending: false })

      setContributors(contribs ?? [])
      setLoading(false)
    }
    load()
  }, [id])

  async function sendReminder(contributor: Contributor) {
    if (!contributor.phone || !pool) return
    setSendingReminder(contributor.id)
    const org = pool.orgs
    const res = await fetch('/api/sms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'payment_reminder',
        to: contributor.phone,
        data: {
          name: contributor.name,
          orgName: org.name,
          poolName: pool.name,
          amount: contributor.amount_due || pool.amount_per_person || '',
          dueDate: pool.due_date ? new Date(pool.due_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'soon',
          payUrl: `${process.env.NEXT_PUBLIC_APP_URL || 'https://tailgatepay.com'}/pay/${org.slug}`,
          org_id: (pool as any).org_id,   // counts against the monthly SMS cap
        },
      }),
    })
    setSendingReminder(null)
    if (!res.ok) { const j = await res.json().catch(() => ({})); alert(j.error || 'Could not send reminder'); return false }
    return true
  }

  async function sendAllReminders() {
    const unpaid = contributors.filter(c => c.status === 'unpaid' && c.phone)
    if (!unpaid.length) { alert('No unpaid contributors with phone numbers'); return }
    if (!confirm(`Send reminders to ${unpaid.length} unpaid contributors?`)) return
    let sent = 0
    for (const c of unpaid) { const ok = await sendReminder(c); if (!ok) break; sent++ }
    alert(`${sent} reminder${sent === 1 ? '' : 's'} sent`)
  }

  function exportCSV() {
    const headers = ['Name', 'Email', 'Phone', 'Status', 'Amount Due', 'Amount Paid', 'Paid At']
    const rows = contributors.map(c => [
      c.name, c.email || '', c.phone || '',
      c.status, c.amount_due || '', c.amount_paid || '',
      c.paid_at ? new Date(c.paid_at).toLocaleDateString() : '',
    ])
    const csv = [headers, ...rows].map(r => r.join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a'); a.href = url
    a.download = `${pool?.name.replace(/\s+/g, '_')}_contributors.csv`
    a.click()
  }

  async function saveSettings() {
    if (!pool) return
    setSaving(true)
    const patch: Record<string, any> = {
      name: edit.name.trim() || pool.name,
      description: edit.description.trim() || null,
      target_amount: edit.target_amount ? Number(edit.target_amount) : null,
      amount_per_person: edit.amount_per_person ? Number(edit.amount_per_person) : null,
      due_date: edit.due_date || null,
      accept_cash: edit.accept_cash,
      is_active: edit.is_active,
      // Keep both columns in sync — payout_account_id drives money allocation,
      // budget_account_id is what the newer dashboards read.
      budget_account_id: edit.budget_account_id || null,
      payout_account_id: edit.budget_account_id || null,
    }
    await supabase.from('tailgate_pools').update(patch).eq('id', id)
    setPool({ ...pool, ...patch } as Pool)
    const acct = budgetAccounts.find(a => a.id === edit.budget_account_id)
    setPayoutAccount(acct ? { name: acct.name, color: (payoutAccount?.color || '#2B5CE6') } : null)
    setSaving(false); setSavedAt(true); setTimeout(() => setSavedAt(false), 2000)
  }

  function copyPayLink() {
    const url = `${window.location.origin}/pay/${pool?.orgs.slug}?pool=${id}`
    navigator.clipboard.writeText(url)
    setCopiedLink(true)
    setTimeout(() => setCopiedLink(false), 2000)
  }

  const filtered = contributors.filter(c => filter === 'all' ? true : c.status === filter)
  const totalPaid = contributors.filter(c => c.status === 'paid').length
  const totalUnpaid = contributors.filter(c => c.status === 'unpaid').length
  const collected = contributors.reduce((s, c) => s + (c.amount_paid ?? 0), 0)
  const isTicket = ['ticket', 'event'].includes((pool?.type || '').toLowerCase())
  const isConcession = (pool?.type || '').toLowerCase() === 'concession'
  const pct = pool?.target_amount ? Math.min(100, Math.round((collected / pool.target_amount) * 100)) : null

  // Concession sales: aggregate saved carts (form_responses) into item totals + daily revenue.
  const concessionSales = (() => {
    if (!isConcession) return null
    const items: Record<string, { qty: number; revenue: number }> = {}
    const byDay: Record<string, number> = {}
    for (const c of contributors) {
      if (c.status !== 'paid') continue
      const cart = Array.isArray(c.form_responses?.cart) ? c.form_responses!.cart : []
      for (const line of cart) {
        const nm = line.name || 'Item'
        items[nm] = items[nm] || { qty: 0, revenue: 0 }
        items[nm].qty += Number(line.quantity) || 0
        items[nm].revenue += (Number(line.price) || 0) * (Number(line.quantity) || 0)
      }
      if (c.paid_at) { const d = new Date(c.paid_at).toLocaleDateString(); byDay[d] = (byDay[d] || 0) + (Number(c.amount_paid) || 0) }
    }
    return {
      orders: contributors.filter(c => c.status === 'paid').length,
      itemRows: Object.entries(items).map(([name, v]) => ({ name, ...v })).sort((a, b) => b.revenue - a.revenue),
      dayRows: Object.entries(byDay).map(([day, rev]) => ({ day, rev })).sort((a, b) => new Date(b.day).getTime() - new Date(a.day).getTime()),
    }
  })()

  if (loading) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 300 }}>
      <div style={{ width: 32, height: 32, borderRadius: '50%', border: '3px solid #E2E8F0', borderTopColor: '#2B5CE6', animation: 'spin .7s linear infinite' }} />
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </div>
  )

  if (!pool) return null

  const coverBg = pool.cover_image_url
    ? `url(${pool.cover_image_url}) center/cover`
    : pool.cover_gradient || 'linear-gradient(135deg, #0D1F6E, #2B5CE6)'

  return (
    <div style={{ fontFamily: "'DM Sans', system-ui, sans-serif" }}>

      {/* Cover hero */}
      <div style={{ height: 160, background: coverBg, position: 'relative', overflow: 'hidden' }}>
        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(0,0,0,0.6) 0%, transparent 60%)' }} />
        <div style={{ position: 'absolute', bottom: 16, left: 24, right: 24, display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between' }}>
          <div>
            <Link href="/dashboard/pools" style={{ fontSize: 12, color: 'rgba(255,255,255,0.7)', textDecoration: 'none', display: 'block', marginBottom: 4 }}>← All payments</Link>
            <h1 style={{ fontSize: 22, fontWeight: 800, color: '#fff', margin: 0 }}>{pool.name}</h1>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={copyPayLink} style={{ padding: '7px 13px', borderRadius: 8, border: 'none', background: 'rgba(255,255,255,0.2)', backdropFilter: 'blur(8px)', color: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
              {copiedLink ? '✓ Copied' : 'Copy link'}
            </button>
            <button onClick={exportCSV} style={{ padding: '7px 13px', borderRadius: 8, border: 'none', background: 'rgba(255,255,255,0.2)', backdropFilter: 'blur(8px)', color: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
              Export CSV
            </button>
          </div>
        </div>
      </div>

      <div style={{ padding: '20px 24px', maxWidth: 880, margin: '0 auto' }}>

        {/* Stats row */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginBottom: 20 }}>
          {[
            { label: 'Collected',  value: `$${collected.toLocaleString()}`,  color: '#059669' },
            { label: 'Paid',       value: totalPaid.toString(),               color: '#059669' },
            { label: 'Unpaid',     value: totalUnpaid.toString(),             color: '#DC2626' },
            { label: 'Total',      value: contributors.length.toString(),     color: '#0D1F6E' },
          ].map(s => (
            <div key={s.label} style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 10, padding: '14px 16px' }}>
              <div style={{ fontSize: 11, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.4px', marginBottom: 4 }}>{s.label}</div>
              <div style={{ fontSize: 22, fontWeight: 800, color: s.color }}>{s.value}</div>
            </div>
          ))}
        </div>

        {/* Pays out to */}
        {payoutAccount && (
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, background: '#fff', border: '1px solid #E8ECF4', borderRadius: 999, padding: '7px 14px', marginBottom: 20 }}>
            <span style={{ fontSize: 12, color: '#94A3B8', fontWeight: 600 }}>Pays out to</span>
            <span style={{ width: 10, height: 10, borderRadius: '50%', background: payoutAccount.color }} />
            <span style={{ fontSize: 13, fontWeight: 700, color: '#0D1F6E' }}>{payoutAccount.name}</span>
          </div>
        )}

        {/* Progress bar */}
        {pct !== null && (
          <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 10, padding: '14px 16px', marginBottom: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8, fontSize: 13 }}>
              <span style={{ fontWeight: 700, color: '#0D1F6E' }}>Progress toward goal</span>
              <span style={{ fontWeight: 700, color: '#2B5CE6' }}>{pct}%</span>
            </div>
            <div style={{ height: 8, background: '#F0F2F7', borderRadius: 4, overflow: 'hidden' }}>
              <div style={{ height: '100%', width: `${pct}%`, background: 'linear-gradient(90deg, #0D1F6E, #2B5CE6)', borderRadius: 4, transition: 'width 0.8s ease' }} />
            </div>
            <div style={{ fontSize: 12, color: '#94A3B8', marginTop: 6 }}>
              ${collected.toLocaleString()} of ${pool.target_amount?.toLocaleString()} goal
            </div>
          </div>
        )}

        {/* Editable settings */}
        <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, padding: '18px 20px', marginBottom: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
            <div style={{ fontSize: 14, fontWeight: 800, color: '#0D1F6E' }}>Pool settings</div>
            <button onClick={saveSettings} disabled={saving} style={{ background: savedAt ? '#059669' : '#0D1F6E', color: '#fff', border: 'none', borderRadius: 8, padding: '8px 16px', fontSize: 13, fontWeight: 700, cursor: saving ? 'wait' : 'pointer', fontFamily: 'inherit' }}>{savedAt ? '✓ Saved' : saving ? 'Saving…' : 'Save changes'}</button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
            <div style={{ gridColumn: '1 / -1' }}>
              <label style={editLbl}>Name</label>
              <input style={editInp} value={edit.name} onChange={e => setEdit(s => ({ ...s, name: e.target.value }))} />
            </div>
            <div style={{ gridColumn: '1 / -1' }}>
              <label style={editLbl}>Description</label>
              <textarea style={{ ...editInp, minHeight: 60, resize: 'vertical' }} value={edit.description} onChange={e => setEdit(s => ({ ...s, description: e.target.value }))} placeholder="What is this pool for?" />
            </div>
            <div>
              <label style={editLbl}>Fundraising goal ($)</label>
              <input style={editInp} inputMode="numeric" value={edit.target_amount} onChange={e => setEdit(s => ({ ...s, target_amount: e.target.value.replace(/[^0-9.]/g, '') }))} placeholder="Optional" />
            </div>
            <div>
              <label style={editLbl}>Amount per person ($)</label>
              <input style={editInp} inputMode="numeric" value={edit.amount_per_person} onChange={e => setEdit(s => ({ ...s, amount_per_person: e.target.value.replace(/[^0-9.]/g, '') }))} placeholder="Optional" />
            </div>
            <div>
              <label style={editLbl}>Due date</label>
              <input type="date" style={{ ...editInp, WebkitAppearance: 'none', appearance: 'none', minWidth: 0 }} value={edit.due_date} onChange={e => setEdit(s => ({ ...s, due_date: e.target.value }))} />
            </div>
            {budgetAccounts.length > 0 && (
              <div>
                <label style={editLbl}>Budget account</label>
                <select style={editInp} value={edit.budget_account_id} onChange={e => setEdit(s => ({ ...s, budget_account_id: e.target.value }))}>
                  <option value="">General balance</option>
                  {budgetAccounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </div>
            )}
          </div>

          {/* Toggles */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 14 }}>
            <button onClick={() => setEdit(s => ({ ...s, accept_cash: !s.accept_cash }))} style={{ display: 'flex', alignItems: 'center', gap: 9, padding: '10px 14px', borderRadius: 10, border: `1.5px solid ${edit.accept_cash ? '#FDE68A' : '#E2E8F0'}`, background: edit.accept_cash ? '#FFFBEB' : '#fff', cursor: 'pointer', fontFamily: 'inherit', flex: '1 1 240px' }}>
              <span style={{ width: 34, height: 20, borderRadius: 999, background: edit.accept_cash ? '#D97706' : '#CBD5E1', position: 'relative', flexShrink: 0, transition: 'background 0.15s' }}>
                <span style={{ position: 'absolute', top: 2, left: edit.accept_cash ? 16 : 2, width: 16, height: 16, borderRadius: '50%', background: '#fff', transition: 'left 0.15s' }} />
              </span>
              <span style={{ textAlign: 'left' }}>
                <span style={{ display: 'block', fontSize: 13, fontWeight: 700, color: '#0D1F6E' }}>Accept cash payments</span>
                <span style={{ display: 'block', fontSize: 11.5, color: '#94A3B8' }}>Adds a cash option (events & concessions) + cash logging</span>
              </span>
            </button>
            <button onClick={() => setEdit(s => ({ ...s, is_active: !s.is_active }))} style={{ display: 'flex', alignItems: 'center', gap: 9, padding: '10px 14px', borderRadius: 10, border: `1.5px solid ${edit.is_active ? '#A7F3D0' : '#E2E8F0'}`, background: edit.is_active ? '#F0FDF4' : '#fff', cursor: 'pointer', fontFamily: 'inherit', flex: '1 1 240px' }}>
              <span style={{ width: 34, height: 20, borderRadius: 999, background: edit.is_active ? '#059669' : '#CBD5E1', position: 'relative', flexShrink: 0, transition: 'background 0.15s' }}>
                <span style={{ position: 'absolute', top: 2, left: edit.is_active ? 16 : 2, width: 16, height: 16, borderRadius: '50%', background: '#fff', transition: 'left 0.15s' }} />
              </span>
              <span style={{ textAlign: 'left' }}>
                <span style={{ display: 'block', fontSize: 13, fontWeight: 700, color: '#0D1F6E' }}>{edit.is_active ? 'Pool is open' : 'Pool is closed'}</span>
                <span style={{ display: 'block', fontSize: 11.5, color: '#94A3B8' }}>{edit.is_active ? 'Accepting payments' : 'Hidden / not accepting payments'}</span>
              </span>
            </button>
          </div>
        </div>

        {/* Direct link */}
        <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 10, padding: '14px 16px', marginBottom: 20 }}>
          <div style={{ fontSize: 13, fontWeight: 800, color: '#0D1F6E', marginBottom: 8 }}>Share this pool directly</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ flex: 1, minWidth: 200, fontSize: 13, fontWeight: 600, color: '#0D1F6E', background: '#F0F4FF', borderRadius: 8, padding: '8px 12px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>tailgatepay.com/{pool.orgs.slug}/pay/{(pool as any).slug || id}</span>
            <button onClick={() => { navigator.clipboard.writeText(`https://tailgatepay.com/${pool.orgs.slug}/pay/${(pool as any).slug || id}`); setCopiedLink(true); setTimeout(() => setCopiedLink(false), 2000) }} style={{ background: '#0D1F6E', color: '#fff', border: 'none', borderRadius: 8, padding: '8px 16px', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}>{copiedLink ? 'Copied!' : 'Copy link'}</button>
            <button onClick={() => setShowQR(true)} style={{ background: '#fff', color: '#0D1F6E', border: '1.5px solid #E2E8F0', borderRadius: 8, padding: '8px 16px', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}>QR Code</button>
          </div>
          <div style={{ fontSize: 11.5, color: '#94A3B8', marginTop: 8 }}>Anyone with this link can pay directly — no need to find the org first.</div>
        </div>

        {/* Contributors / ticket check-in */}
        {isTicket ? (
          <TicketCheckIn poolId={id} orgId={(pool as any).org_id} capacity={(pool as any).ticket_capacity} />
        ) : (
        <>
        {isConcession && concessionSales && (
          <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, padding: 20, marginBottom: 16 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 14 }}>
              <div style={{ fontSize: 15, fontWeight: 800, color: '#0D1F6E' }}>Sales</div>
              <div style={{ fontSize: 12.5, color: '#94A3B8' }}>{concessionSales.orders} order{concessionSales.orders === 1 ? '' : 's'}</div>
            </div>
            {concessionSales.itemRows.length === 0 ? (
              <div style={{ fontSize: 13, color: '#94A3B8' }}>No orders yet.</div>
            ) : (
              <>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.3px', marginBottom: 8 }}>Item totals</div>
                <div style={{ display: 'flex', flexDirection: 'column', marginBottom: 18 }}>
                  {concessionSales.itemRows.map(it => (
                    <div key={it.name} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '7px 0', borderBottom: '1px solid #F1F5F9' }}>
                      <span style={{ fontSize: 13.5, color: '#0D1F6E', fontWeight: 600 }}><span style={{ display: 'inline-block', minWidth: 30, color: '#2B5CE6', fontWeight: 800 }}>{it.qty}×</span>{it.name}</span>
                      <span style={{ fontSize: 13.5, fontWeight: 800, color: '#059669', whiteSpace: 'nowrap' }}>${it.revenue.toFixed(2)}</span>
                    </div>
                  ))}
                </div>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.3px', marginBottom: 8 }}>Daily revenue</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {concessionSales.dayRows.map(d => (
                    <div key={d.day} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <span style={{ fontSize: 13, color: '#64748B' }}>{d.day}</span>
                      <span style={{ fontSize: 13.5, fontWeight: 800, color: '#0D1F6E' }}>${d.rev.toFixed(2)}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
        {isConcession && <ConcessionMenu poolId={id} initial={(pool as any).menu_items || []} />}
        <div style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 12, overflow: 'hidden' }}>
          <div style={{ padding: '14px 20px', borderBottom: '1px solid #E8ECF4', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', gap: 6 }}>
              {(['all', 'paid', 'unpaid'] as const).map(f => (
                <button key={f} onClick={() => setFilter(f)} style={{
                  padding: '5px 12px', borderRadius: 7, border: 'none', cursor: 'pointer',
                  background: filter === f ? '#0D1F6E' : '#F0F2F7',
                  color: filter === f ? '#fff' : '#64748B',
                  fontSize: 12, fontWeight: 700, fontFamily: 'inherit',
                  textTransform: 'capitalize',
                }}>{f}</button>
              ))}
            </div>
            {contributors.some(c => c.status === 'unpaid' && c.phone) && (
              <button onClick={sendAllReminders} style={{
                padding: '6px 12px', borderRadius: 7, border: 'none',
                background: '#FEF3C7', color: '#B45309',
                fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit',
              }}>
                Remind all unpaid
              </button>
            )}
          </div>

          {filtered.length === 0 ? (
            <div style={{ padding: '40px', textAlign: 'center', color: '#94A3B8', fontSize: 13 }}>
              {filter === 'all' ? 'No contributors yet. Share your payment link to get started.' : `No ${filter} contributors.`}
            </div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #F1F5F9' }}>
                  {['Name', 'Status', 'Amount', 'Date', 'Actions'].map(h => (
                    <th key={h} style={{ padding: '10px 16px', fontSize: 11, fontWeight: 700, color: '#94A3B8', textAlign: 'left', textTransform: 'uppercase', letterSpacing: '0.4px' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map(c => (
                  <div key={c.id} style={{ display: 'contents' }}>
                    <tr style={{ borderBottom: '1px solid #F8FAFF' }}
                      onClick={() => setExpandedRow(expandedRow === c.id ? null : c.id)}>
                      <td style={{ padding: '12px 16px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <div style={{
                            width: 30, height: 30, borderRadius: '50%', flexShrink: 0,
                            background: c.status === 'paid' ? '#ECFDF5' : '#FEF2F2',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            fontSize: 11, fontWeight: 700,
                            color: c.status === 'paid' ? '#059669' : '#DC2626',
                          }}>
                            {c.name?.split(' ').map((n: string) => n[0]).join('').slice(0, 2).toUpperCase()}
                          </div>
                          <div>
                            <div style={{ fontSize: 13.5, fontWeight: 600, color: '#0D1F6E' }}>{c.name}</div>
                            {c.email && <div style={{ fontSize: 11, color: '#94A3B8' }}>{c.email}</div>}
                          </div>
                        </div>
                      </td>
                      <td style={{ padding: '12px 16px' }}>
                        <span style={{
                          fontSize: 11, fontWeight: 700, padding: '3px 8px', borderRadius: 5,
                          background: c.status === 'paid' ? '#ECFDF5' : c.status === 'partial' ? '#FEF3C7' : '#FEF2F2',
                          color: c.status === 'paid' ? '#059669' : c.status === 'partial' ? '#B45309' : '#DC2626',
                          textTransform: 'capitalize',
                        }}>{c.status}</span>
                      </td>
                      <td style={{ padding: '12px 16px', fontSize: 13, fontWeight: 700, color: '#0D1F6E' }}>
                        {c.amount_paid > 0 ? `$${c.amount_paid}` : c.amount_due ? `$${c.amount_due}` : '—'}
                        {c.status === 'paid' && c.payment_method && (
                          <span style={{ marginLeft: 8, fontSize: 10, fontWeight: 700, padding: '2px 6px', borderRadius: 4, background: c.payment_method === 'cash' ? '#FFFBEB' : c.payment_method === 'card' ? '#EEF1FC' : '#F1F5F9', color: c.payment_method === 'cash' ? '#B45309' : c.payment_method === 'card' ? '#2B5CE6' : '#475569' }}>{c.payment_method === 'cash' ? 'Cash' : c.payment_method === 'card' ? 'Card' : 'Bank'}</span>
                        )}
                      </td>
                      <td style={{ padding: '12px 16px', fontSize: 12, color: '#94A3B8' }}>
                        {c.paid_at ? new Date(c.paid_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '—'}
                      </td>
                      <td style={{ padding: '12px 16px' }}>
                        {c.status === 'unpaid' && c.phone && (
                          <button
                            onClick={async e => { e.stopPropagation(); if (await sendReminder(c)) alert(`Reminder sent to ${c.name}`) }}
                            disabled={sendingReminder === c.id}
                            style={{ fontSize: 11, fontWeight: 700, color: '#B45309', background: '#FEF3C7', border: 'none', padding: '4px 9px', borderRadius: 5, cursor: 'pointer' }}>
                            {sendingReminder === c.id ? 'Sending...' : 'Remind'}
                          </button>
                        )}
                        {c.form_responses && Object.keys(c.form_responses).length > 0 && (
                          <button onClick={e => { e.stopPropagation(); setExpandedRow(expandedRow === c.id ? null : c.id) }}
                            style={{ fontSize: 11, fontWeight: 700, color: '#2B5CE6', background: '#EEF3FF', border: 'none', padding: '4px 9px', borderRadius: 5, cursor: 'pointer', marginLeft: 6 }}>
                            Form
                          </button>
                        )}
                      </td>
                    </tr>
                    {/* Expanded form responses */}
                    {expandedRow === c.id && c.form_responses && (
                      <tr key={`${c.id}-expanded`} style={{ background: '#F8FAFF' }}>
                        <td colSpan={5} style={{ padding: '12px 16px 16px 56px' }}>
                          <div style={{ fontSize: 11, fontWeight: 700, color: '#94A3B8', textTransform: 'uppercase', marginBottom: 8 }}>Form responses</div>
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
                            {Object.entries(c.form_responses).map(([key, val]) => (
                              <div key={key} style={{ background: '#fff', border: '1px solid #E8ECF4', borderRadius: 7, padding: '8px 12px' }}>
                                <div style={{ fontSize: 11, color: '#94A3B8', marginBottom: 2 }}>{key}</div>
                                <div style={{ fontSize: 13, fontWeight: 600, color: '#0D1F6E' }}>{String(val)}</div>
                              </div>
                            ))}
                          </div>
                        </td>
                      </tr>
                    )}
                  </div>
                ))}
              </tbody>
            </table>
          )}
        </div>
        </>
        )}
      </div>

      <ShareModal open={showQR} onClose={() => setShowQR(false)} url={`https://tailgatepay.com/${pool.orgs.slug}/pay/${(pool as any).slug || id}`} orgName={pool.orgs.name} headline={pool.name} imageUrl={pool.cover_image_url || undefined} shareText={`Pay "${pool.name}" for ${pool.orgs.name} on Tailgate`} title="Share this pool" />
    </div>
  )
}

const editLbl: React.CSSProperties = { display: 'block', fontSize: 11.5, fontWeight: 700, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.3px', marginBottom: 5 }
const editInp: React.CSSProperties = { width: '100%', padding: '9px 11px', border: '1.5px solid #E2E8F0', borderRadius: 9, fontSize: 14, fontFamily: 'inherit', color: '#0F172A', background: '#fff', outline: 'none', boxSizing: 'border-box' }