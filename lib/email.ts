// lib/email.ts
// Transactional email templates via Resend. No-ops if RESEND_API_KEY isn't set.
// Callers should never await-fail on this — it returns { sent } and swallows errors.

import { Resend } from 'resend'

const resend = new Resend(process.env.RESEND_API_KEY || '')
const FROM = process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev'
const APP = process.env.NEXT_PUBLIC_APP_URL || 'https://tailgatepay.com'
const DOMAIN = process.env.NEXT_PUBLIC_DOMAIN || 'tailgatepay.com'

const usd = (n: any) => `$${Number(n || 0).toFixed(2)}`

function shell(body: string) {
  return `<div style="font-family:'DM Sans',Arial,sans-serif;background:#F0F2F7;padding:24px">
    <div style="max-width:520px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden;border:1px solid #E8ECF4">
      <div style="background:#0D1F6E;padding:20px 24px"><div style="color:#fff;font-size:20px;font-weight:800">Tailgate</div></div>
      <div style="padding:24px">${body}</div>
      <div style="padding:16px 24px;border-top:1px solid #E8ECF4;color:#94A3B8;font-size:12px">Powered by Tailgate &middot; ${DOMAIN}</div>
    </div>
  </div>`
}
const H = (t: string) => `<div style="font-size:20px;font-weight:800;color:#0D1F6E;margin-bottom:10px">${t}</div>`
const P = (t: string) => `<div style="font-size:14px;color:#475569;line-height:1.6;margin-bottom:10px">${t}</div>`
const BTN = (href: string, label: string) => `<a href="${href}" style="display:inline-block;background:#2B5CE6;color:#fff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:10px;margin-top:8px">${label}</a>`

function build(type: string, d: any): { subject: string; html: string } {
  const org = d.orgName || d.org_name || 'your organization'
  switch (type) {
    case 'payment_receipt':
      return {
        subject: `Payment confirmed — ${d.poolName || org}`,
        html: `<div style="font-family:'DM Sans',Arial,sans-serif;background:#F0F2F7;padding:24px">
          <div style="max-width:480px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden;border:1px solid #E8ECF4">
            <div style="background:#0D1F6E;padding:20px 24px"><div style="color:#fff;font-size:20px;font-weight:800">Tailgate</div></div>
            <div style="padding:32px 24px;text-align:center">
              <div style="font-size:22px;font-weight:800;color:#0D1F6E;margin-bottom:18px">Payment Confirmed &#10003;</div>
              <div style="font-size:48px;font-weight:800;color:#0D1F6E;line-height:1;margin-bottom:14px">${usd(d.amount)}</div>
              <div style="font-size:15px;color:#64748B;margin-bottom:2px">${d.poolName || 'Payment'}</div>
              <div style="font-size:15px;color:#64748B">${org}</div>
              ${d.date ? `<div style="font-size:13px;color:#94A3B8;margin-top:8px">${d.date}</div>` : ''}
              <div style="height:1px;background:#E8ECF4;margin:24px 0"></div>
              <div style="font-size:13px;color:#64748B">Questions? Reply to this email or visit ${DOMAIN}</div>
            </div>
            <div style="padding:16px 24px;border-top:1px solid #E8ECF4;color:#94A3B8;font-size:12px;text-align:center">Tailgate Systems</div>
          </div>
        </div>`,
      }
    case 'ticket_confirmation': {
      const when = d.eventDate ? new Date(d.eventDate).toLocaleString() : ''
      return {
        subject: `Your ticket for ${d.eventName || org} — #${d.ticket_number}`,
        html: shell(
          H('Your Ticket &#10003;') +
          P(`<strong style="font-size:16px;color:#0D1F6E">${d.eventName || 'Event'}</strong>`) +
          (when ? P(when) : '') +
          (d.eventLocation ? P(d.eventLocation) : '') +
          P(`Ticket <strong>#${d.ticket_number}</strong> &middot; ${d.holder_name || ''} &middot; ${d.ticket_type || 'General Admission'}`) +
          (d.ticket_id ? `<div style="text-align:center;margin:16px 0"><img src="${APP}/api/tickets/${d.ticket_id}/qr" alt="Ticket QR" width="200" height="200" style="border:1px solid #E8ECF4;border-radius:8px" /></div>` : '') +
          P('Show this QR code at the door — no need to print.') +
          (d.ticket_id ? BTN(`${APP}/tickets/${d.ticket_id}`, 'View your ticket') : '')
        ),
      }
    }
    case 'welcome':
      return { subject: `Welcome to Tailgate — ${org} is set up`, html: shell(H(`You're in!`) + P(`<strong>${org}</strong> is ready. Here's what to do next:`) + `<ul style="color:#475569;font-size:14px;line-height:1.9"><li>Connect Stripe to receive payments</li><li>Create your first pool</li><li>Invite your members</li><li>Set a fundraising goal</li></ul>` + BTN(`${APP}/dashboard`, 'Go to your dashboard')) }
    case 'member_approved':
      return { subject: `You've been approved — ${org}`, html: shell(H(`${org} approved your membership!`) + P('You can now view and pay all active pools.') + P(`Your share link: <strong>${DOMAIN}/${d.slug}/support?d=${d.token}</strong>`) + P(`Share this link with friends to help ${org} fundraise.`) + BTN(`${APP}/${d.slug}/pay`, 'View payment details')) }
    case 'reminder':
      return { subject: `Payment reminder — ${d.poolName || org}`, html: shell(H(`${org} reminder`) + P(`${d.poolName || 'A payment'} is due ${d.date || 'soon'}.`) + P(`Amount due: <strong>${usd(d.amount)}</strong>`) + BTN(`${APP}/go/${d.pool_id}`, 'Pay now')) }
    case 'goal_milestone': {
      const pct = Math.round(Number(d.pct || 0))
      const bar = `<div style="height:16px;background:#F0F2F7;border-radius:8px;overflow:hidden;margin:10px 0"><div style="height:16px;width:${pct}%;background:#2B5CE6"></div></div>`
      return { subject: `${org} hit ${pct}% of their goal!`, html: shell(H(`${org} hit ${pct}% of their goal!`) + bar + P(`${usd(d.raised)} raised of ${usd(d.goal)} goal`) + BTN(`${APP}/${d.slug}/support`, `Support ${org}`)) }
    }
    case 'monthly_receipt': {
      const next = d.next_billing_date ? new Date(d.next_billing_date).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : ''
      return { subject: `Monthly gift confirmed — ${org}`, html: shell(H('Monthly gift confirmed') + P(`Your monthly gift of <strong>${usd(d.amount)}</strong> to ${org} has been processed.`) + (next ? P(`Next charge: ${next}`) : '') + P(`<strong>Manage or cancel:</strong> ${DOMAIN}/giving/${d.cancel_token}`) + BTN(`${APP}/giving/${d.cancel_token}`, 'Manage giving')) }
    }
    default:
      return { subject: 'Tailgate', html: shell(P('Notification from Tailgate.')) }
  }
}

export async function sendEmail(type: string, to: string, data: any = {}): Promise<{ sent: boolean }> {
  if (!process.env.RESEND_API_KEY) { console.warn(`[email] RESEND_API_KEY not set — skipping ${type} to ${to}`); return { sent: false } }
  if (!to) return { sent: false }
  const { subject, html } = build(type, data)
  try { await resend.emails.send({ from: FROM, to, subject, html }); return { sent: true } }
  catch (e) { console.error('email error:', e); return { sent: false } }
}
