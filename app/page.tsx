'use client'
// app/page.tsx — Tailgate marketing landing page.

import { useState } from 'react'
import { motion } from 'framer-motion'

const NAVY = '#0D1F6E'
const ROYAL = '#2B5CE6'
const CONTACT = 'hello@tailgatepay.com'

const reveal = {
  initial: { opacity: 0, y: 30 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true },
  transition: { duration: 0.4 },
}

const FEATURES = [
  { title: 'Collections', desc: 'Collect dues, fees, and travel money. Members pay by phone.', icon: <><circle cx="12" cy="12" r="9" /><path d="M12 8v8M8 12h8" /></> },
  { title: 'Budget Accounts', desc: 'Virtual sub-accounts for every fund — no more guessing.', icon: <><path d="M3 7h18v12a1 1 0 01-1 1H4a1 1 0 01-1-1V7z" /><path d="M3 7l2-3h12l2 3" /></> },
  { title: 'Fundraising', desc: 'GoFundMe-style donation pages with monthly giving.', icon: <><polyline points="23 6 13.5 15.5 8.5 10.5 1 18" /><polyline points="17 6 23 6 23 12" /></> },
  { title: 'Spirit Shop', desc: 'Instant branded merch from your logo — zero inventory.', icon: <><path d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4z" /><line x1="3" y1="6" x2="21" y2="6" /><path d="M16 10a4 4 0 01-8 0" /></> },
  { title: 'Discount Cards', desc: 'Sell local discount cards. Earn $12.50 per card.', icon: <><rect x="1" y="4" width="22" height="16" rx="2" /><line x1="1" y1="10" x2="23" y2="10" /></> },
  { title: 'Text Blasts', desc: 'SMS your entire roster in one tap.', icon: <><path d="M3 11l18-5v12L3 14v-3z" /><path d="M11.6 16.8a3 3 0 11-5.8-1.6" /></> },
  { title: 'Event Ticketing', desc: 'Sell tickets with QR codes. Check in attendees at the door. Apple Wallet coming soon.', icon: <><path d="M3 7a2 2 0 012-2h14a2 2 0 012 2v3a2 2 0 000 4v3a2 2 0 01-2 2H5a2 2 0 01-2-2v-3a2 2 0 000-4z" /><line x1="13" y1="5" x2="13" y2="19" strokeDasharray="2 2" /></> },
]

const SHOWCASE = [
  { name: 'Fall Registration', org: 'Chi Alpha', amount: '$4,200', g: 'linear-gradient(135deg, #0D1F6E, #2B5CE6)' },
  { name: 'Tournament Travel', org: 'Bridgeport Baseball', amount: '$8,500', g: 'linear-gradient(135deg, #1a1a2e, #0D1F6E)' },
  { name: 'Chapter Dues', org: 'Sigma Chi', amount: '$24,000', g: 'linear-gradient(135deg, #0D1F6E, #1e3a8a)' },
  { name: 'Spring Formal', org: 'Alpha Phi', amount: '$15,800', g: 'linear-gradient(135deg, #312e81, #0D1F6E)' },
  { name: 'Equipment Fund', org: 'WV Warriors', amount: '$3,100', g: 'linear-gradient(135deg, #1e3a5f, #2B5CE6)' },
  { name: 'Philanthropy Drive', org: 'Delta Gamma', amount: '$9,400', g: 'linear-gradient(135deg, #0f172a, #0D1F6E)' },
]

const DEALS = [
  { biz: "Papa's Pizza", deal: '20% off all orders' },
  { biz: "Mike's Coffee", deal: 'Free drink with purchase' },
  { biz: 'Local Gym', deal: 'First month free' },
]

const FAQS = [
  { q: 'How does pricing work?', a: 'Free to get started. We charge a small transaction fee when money moves — that covers payment processing and keeps the platform running. No monthly fees, no contracts.' },
  { q: 'Do my members need to create accounts?', a: 'No. Members pay via a link — no app or account required. They can optionally create an account to track their payment history.' },
  { q: 'How is Tailgate different from Venmo?', a: 'Venmo has no admin controls, budget tracking, reporting, or fundraising. Tailgate is built specifically for organizations — not individuals.' },
  { q: 'Can multiple admins manage the account?', a: 'Yes. Invite unlimited admins and treasurers with custom permission levels.' },
  { q: 'Is my money safe?', a: 'All payments are processed by Stripe, the same infrastructure used by Amazon and Shopify. Your money is held in a Stripe-connected account in your organization’s name.' },
  { q: 'Do you offer event ticketing?', a: 'Yes — create ticket pools with multiple price tiers, QR code tickets, and a check-in dashboard. Apple Wallet integration is coming soon.' },
]

const Check = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#059669" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, marginTop: 3 }}><polyline points="20 6 9 17 4 12" /></svg>
const CheckW = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#BFD0FF" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, marginTop: 3 }}><polyline points="20 6 9 17 4 12" /></svg>

export default function LandingPage() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [openFaq, setOpenFaq] = useState<number | null>(0)

  return (
    <div className="min-h-screen bg-white font-sans antialiased overflow-x-hidden" style={{ color: NAVY }}>
      {/* ── NAVBAR ── */}
      <nav className="sticky top-0 z-50 bg-white border-b border-slate-100">
        <div className="max-w-6xl mx-auto px-5 h-16 flex items-center justify-between">
          <span className="font-extrabold text-xl" style={{ color: NAVY }}>Tailgate</span>
          <div className="hidden md:flex items-center gap-8 text-sm font-medium text-slate-500">
            <a href="#features" className="hover:text-[#2B5CE6]">Features</a>
            <a href="#tickets" className="hover:text-[#2B5CE6]">Tickets</a>
            <a href="#pricing" className="hover:text-[#2B5CE6]">Pricing</a>
            <a href="#faq" className="hover:text-[#2B5CE6]">FAQ</a>
          </div>
          <div className="hidden md:flex items-center gap-4">
            <a href="/start" className="text-sm font-semibold hover:text-[#2B5CE6]" style={{ color: NAVY }}>Sign in</a>
            <a href="/start" className="text-sm font-semibold text-white px-4 py-2 rounded-full" style={{ background: ROYAL }}>Get started free</a>
          </div>
          <button onClick={() => setMenuOpen(o => !o)} className="md:hidden p-2" aria-label="Menu">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={NAVY} strokeWidth="2" strokeLinecap="round"><line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="18" x2="21" y2="18" /></svg>
          </button>
        </div>
        {menuOpen && (
          <div className="md:hidden border-t border-slate-100 px-5 py-4 flex flex-col gap-3 text-sm font-medium text-slate-600">
            <a href="#features" onClick={() => setMenuOpen(false)}>Features</a>
            <a href="#tickets" onClick={() => setMenuOpen(false)}>Tickets</a>
            <a href="#pricing" onClick={() => setMenuOpen(false)}>Pricing</a>
            <a href="#faq" onClick={() => setMenuOpen(false)}>FAQ</a>
            <a href="/start" className="text-white text-center font-semibold px-4 py-2.5 rounded-full mt-1" style={{ background: ROYAL }}>Get started free</a>
          </div>
        )}
      </nav>

      {/* ── HERO ── */}
      <section style={{ background: NAVY }}>
        <div className="max-w-6xl mx-auto px-5 py-16 md:py-24 grid md:grid-cols-2 gap-12 items-center">
          <motion.div {...reveal}>
            <span className="inline-flex items-center gap-2 text-xs font-semibold px-3 py-1.5 rounded-full mb-6" style={{ background: 'rgba(43,92,230,0.25)', color: '#BFD0FF' }}>Built for community orgs</span>
            <h1 className="text-4xl md:text-6xl font-extrabold text-white leading-[1.05] mb-5">Money built for your team</h1>
            <p className="text-lg text-white/70 mb-8 leading-relaxed">Payment pools, budgets, fundraising, ticketing, and discount cards. Free to get started.</p>
            <div className="flex flex-col sm:flex-row gap-3">
              <a href="/start" className="text-center font-bold px-7 py-3.5 rounded-xl text-base" style={{ background: '#fff', color: NAVY }}>Get started free →</a>
              <a href="#features" className="text-center font-semibold px-7 py-3.5 rounded-xl text-base border border-white/40 text-white">See how it works</a>
            </div>
            <p className="text-sm text-white/50 mt-7 mb-3">Trusted by sports teams, Greek life chapters, and school programs</p>
            <div className="flex flex-wrap gap-2">
              {[
                { label: 'Youth Sports', icon: <><path d="M4 21V10l8-6 8 6v11" /><path d="M9 21v-6h6v6" /></> },
                { label: 'Greek Life', icon: <><path d="M12 3l9 5v8l-9 5-9-5V8z" /></> },
                { label: 'School Athletics', icon: <><path d="M22 10L12 5 2 10l10 5 10-5z" /><path d="M6 12v5c3 2 9 2 12 0v-5" /></> },
              ].map(p => (
                <span key={p.label} className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full text-white" style={{ background: 'rgba(255,255,255,0.1)' }}>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#BFD0FF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{p.icon}</svg>{p.label}
                </span>
              ))}
            </div>
          </motion.div>

          {/* Phone mockup — mini Pay page */}
          <motion.div className="flex justify-center md:justify-end" {...reveal} transition={{ duration: 0.5, delay: 0.1 }}>
            <div className="w-72 rounded-[28px] p-3 shadow-2xl" style={{ background: '#0A1230', border: '1px solid rgba(255,255,255,0.08)' }}>
              <div className="rounded-[22px] overflow-hidden" style={{ background: '#F0F2F7' }}>
                <div className="px-4 pt-4 pb-3">
                  <div className="flex items-center gap-2 bg-white rounded-xl px-3 py-2.5 border border-slate-100">
                    <div className="w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-extrabold" style={{ background: NAVY }}>C</div>
                    <div className="font-bold text-sm" style={{ color: NAVY }}>Chi Alpha</div>
                  </div>
                  <div className="flex gap-1 bg-white rounded-xl p-1 mt-2 border border-slate-100 text-[11px] font-bold">
                    <div className="flex-1 text-center py-1.5 rounded-lg text-slate-500">Support</div>
                    <div className="flex-1 text-center py-1.5 rounded-lg text-white" style={{ background: NAVY }}>Pay</div>
                    <div className="flex-1 text-center py-1.5 rounded-lg text-slate-500">Shop</div>
                  </div>
                  {[
                    { n: 'Fall Registration', amt: '$150', col: '$4,200 collected', g: 'linear-gradient(135deg,#0D1F6E,#2B5CE6)' },
                    { n: 'Tournament Travel', amt: '$300', col: '$8,500 collected', g: 'linear-gradient(135deg,#1a1a2e,#0D1F6E)' },
                  ].map(c => (
                    <div key={c.n} className="rounded-xl mt-2 p-3 relative h-[84px] flex flex-col justify-end" style={{ background: c.g }}>
                      <span className="absolute top-2.5 right-3 text-white font-extrabold text-sm">{c.amt}</span>
                      <div className="text-white font-extrabold text-[13px] leading-tight">{c.n}</div>
                      <div className="text-white/70 text-[11px]">{c.col}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* ── FEATURES ── */}
      <motion.section id="features" className="max-w-6xl mx-auto px-5 py-20" {...reveal}>
        <h2 className="text-3xl md:text-4xl font-extrabold text-center mb-12" style={{ color: NAVY }}>Everything your org needs</h2>
        <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-5">
          {FEATURES.map(f => (
            <div key={f.title} className="border border-slate-200 rounded-2xl p-6 hover:shadow-sm transition-shadow">
              <div className="w-10 h-10 rounded-full flex items-center justify-center mb-4" style={{ background: '#EEF1FC' }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={ROYAL} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{f.icon}</svg>
              </div>
              <h3 className="font-bold text-lg mb-1.5" style={{ color: NAVY }}>{f.title}</h3>
              <p className="text-sm text-slate-500 leading-relaxed">{f.desc}</p>
            </div>
          ))}
        </div>
      </motion.section>

      {/* ── POOL SHOWCASE ── */}
      <motion.section style={{ background: NAVY }} {...reveal}>
        <div className="max-w-6xl mx-auto px-5 py-20">
          <h2 className="text-3xl md:text-4xl font-extrabold text-white text-center mb-12">See what orgs are doing with Tailgate</h2>
          <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-4">
            {SHOWCASE.map(c => (
              <div key={c.name} className="rounded-2xl p-5 flex flex-col justify-between min-h-[130px]" style={{ background: c.g }}>
                <p className="text-white font-extrabold whitespace-nowrap self-end">{c.amount}</p>
                <div>
                  <p className="text-white font-bold leading-tight">{c.name}</p>
                  <p className="text-white/70 text-sm mt-0.5">{c.org}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </motion.section>

      {/* ── DISCOUNT CARD SHOWCASE ── */}
      <motion.section style={{ background: '#F0F2F7' }} {...reveal}>
        <div className="max-w-6xl mx-auto px-5 py-20 grid md:grid-cols-2 gap-12 items-center">
          <div>
            <h2 className="text-3xl md:text-4xl font-extrabold mb-3" style={{ color: NAVY }}>The fundraiser that runs itself</h2>
            <p className="text-slate-500 mb-6 leading-relaxed">Your members sell local discount cards. Buyers get real deals. Your org earns $12.50 per card — automatically.</p>
            <div className="flex flex-col gap-3 mb-6">
              {['Members share a personal link — every sale is tracked', 'Buyers activate their card and add it to Apple or Google Wallet', 'Your org earns $12.50 per card. Renews annually.'].map(b => (
                <div key={b} className="flex items-start gap-2.5 text-sm text-slate-600"><Check />{b}</div>
              ))}
            </div>
            <div className="inline-block text-sm font-bold mb-6 px-3 py-1.5 rounded-lg" style={{ background: '#ECFDF5', color: '#059669' }}>Avg org earns $2,400 first season</div>
            <div><a href="/start" className="inline-block text-white font-bold px-6 py-3 rounded-xl" style={{ background: ROYAL }}>Activate discount cards →</a></div>
          </div>
          <div className="flex flex-col items-center">
            {/* Card mockup */}
            <div className="rounded-2xl p-5 shadow-xl flex flex-col justify-between" style={{ width: 300, height: 190, background: 'linear-gradient(135deg,#0D1F6E,#16266e)' }}>
              <div className="flex items-start justify-between">
                <div style={{ width: 40, height: 30, borderRadius: 5, background: 'linear-gradient(135deg,#FCD34D,#D97706)' }} />
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round"><path d="M5 12.5a10 10 0 0114 0M8 16a5 5 0 018 0" /><circle cx="12" cy="19" r="0.5" fill="#fff" /></svg>
              </div>
              <div>
                <div className="text-white/60 text-[10px] font-bold tracking-widest">TAILGATE CARD</div>
                <div className="text-white font-extrabold text-lg">Chi Alpha</div>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2 mt-4 w-full" style={{ maxWidth: 320 }}>
              {DEALS.map(d => (
                <div key={d.biz} className="bg-white rounded-lg border border-slate-200 p-2.5 text-center">
                  <div className="text-[11px] font-bold leading-tight" style={{ color: NAVY }}>{d.biz}</div>
                  <div className="text-[10px] text-slate-500 mt-1">{d.deal}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </motion.section>

      {/* ── EVENT TICKETING CALLOUT ── */}
      <motion.section id="tickets" style={{ background: NAVY }} {...reveal}>
        <div className="max-w-6xl mx-auto px-5 py-20 grid md:grid-cols-2 gap-12 items-center">
          <div>
            <span className="inline-block text-xs font-extrabold px-3 py-1 rounded-full mb-4 text-white" style={{ background: ROYAL }}>NEW</span>
            <h2 className="text-3xl md:text-4xl font-extrabold text-white mb-4">Sell tickets. Check in at the door.</h2>
            <p className="text-white/70 mb-7 leading-relaxed">Create ticket pools with QR codes. Multiple ticket tiers. Scan attendees at the door from any device. Apple Wallet ticketing coming soon.</p>
            <a href="/start" className="inline-block font-bold px-6 py-3 rounded-xl" style={{ background: '#fff', color: NAVY }}>Start selling tickets →</a>
          </div>
          <div className="flex justify-center md:justify-end">
            {/* Ticket mockup */}
            <div className="bg-white rounded-2xl p-6 w-72" style={{ border: '2px dashed #CBD5E1' }}>
              <div className="font-extrabold text-base" style={{ color: NAVY }}>CHI ALPHA SPRING FORMAL</div>
              <div className="text-sm text-slate-500 mt-1">Saturday, March 15 · 8:00 PM</div>
              <div className="text-sm text-slate-500">Bridgeport Conference Center</div>
              <div className="h-px bg-slate-100 my-3" />
              <div className="flex justify-between text-xs"><span className="text-slate-400">General Admission</span><span className="font-bold" style={{ color: NAVY }}>TG-2026-0042</span></div>
              <div className="mt-4 mx-auto" style={{ width: 120, height: 120, display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 2 }}>
                {Array.from({ length: 49 }).map((_, i) => <div key={i} style={{ background: [0, 1, 2, 6, 7, 8, 12, 14, 16, 18, 20, 22, 24, 28, 30, 32, 34, 40, 42, 46, 47, 48].includes(i) ? NAVY : 'transparent' }} />)}
              </div>
              <div className="text-[11px] text-slate-400 text-center mt-3">Show this at the door</div>
            </div>
          </div>
        </div>
      </motion.section>

      {/* ── PRICING ── */}
      <motion.section id="pricing" className="max-w-6xl mx-auto px-5 py-20" {...reveal}>
        <h2 className="text-3xl md:text-4xl font-extrabold text-center mb-2" style={{ color: NAVY }}>Simple pricing that scales with you</h2>
        <p className="text-center text-slate-500 mb-12">Start free. Upgrade when you’re ready.</p>
        <div className="grid md:grid-cols-2 gap-6 max-w-3xl mx-auto">
          {/* Free */}
          <div className="border-2 rounded-3xl p-8 relative bg-white" style={{ borderColor: ROYAL }}>
            <span className="absolute -top-3 left-8 text-white text-xs font-bold px-3 py-1 rounded-full" style={{ background: ROYAL }}>Most popular</span>
            <p className="text-4xl font-extrabold mb-1" style={{ color: NAVY }}>$0<span className="text-xl text-slate-400">/month</span></p>
            <p className="text-sm text-slate-400 mb-6">Free to get started</p>
            <ul className="flex flex-col gap-2.5 text-sm text-slate-600 mb-6">
              {['Unlimited payment pools', 'Budget accounts', 'Fundraising pages', 'Event ticketing with QR codes', 'Text blasts (5/month)', 'Spirit shop', 'Discount card program', 'Member management'].map(i => (
                <li key={i} className="flex items-start gap-2.5"><Check />{i}</li>
              ))}
            </ul>
            <div className="h-px bg-slate-100 mb-4" />
            <p className="text-xs text-slate-400 mb-5">Small transaction fee when money moves. That’s it.</p>
            <a href="/start" className="block text-center text-white font-bold py-3 rounded-xl" style={{ background: NAVY }}>Get started free →</a>
          </div>
          {/* Enterprise */}
          <div className="rounded-3xl p-8" style={{ background: NAVY }}>
            <span className="inline-block text-xs font-bold px-3 py-1 rounded-full mb-4 text-white" style={{ background: 'rgba(255,255,255,0.2)' }}>For large organizations</span>
            <p className="text-4xl font-extrabold text-white mb-1">Custom pricing</p>
            <p className="text-sm text-white/50 mb-6">Built for scale</p>
            <ul className="flex flex-col gap-2.5 text-sm text-white/80 mb-6">
              {['Everything in Free', 'Apple Pay ticketing', 'Multi-team dashboard', 'Athletic director view', 'Compliance reports + tax filing', 'Unlimited text blasts', 'Instant payouts', 'Dedicated account manager', 'White-label options', 'API access'].map(i => (
                <li key={i} className="flex items-start gap-2.5"><CheckW />{i}</li>
              ))}
            </ul>
            <div className="h-px bg-white/15 mb-4" />
            <p className="text-xs text-white/50 mb-5">Perfect for school districts, national Greek orgs, and rec leagues</p>
            <a href={`mailto:${CONTACT}`} className="block text-center text-white font-bold py-3 rounded-xl border border-white/40">Contact us →</a>
            <p className="text-center text-xs text-white/50 mt-3">{CONTACT}</p>
          </div>
        </div>
      </motion.section>

      {/* ── FAQ ── */}
      <motion.section id="faq" style={{ background: '#F0F2F7' }} {...reveal}>
        <div className="max-w-3xl mx-auto px-5 py-20">
          <h2 className="text-3xl md:text-4xl font-extrabold text-center mb-12" style={{ color: NAVY }}>Questions, answered</h2>
          <div className="flex flex-col gap-3">
            {FAQS.map((f, i) => (
              <div key={i} className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                <button onClick={() => setOpenFaq(openFaq === i ? null : i)} className="w-full flex items-center justify-between px-6 py-5 text-left">
                  <span className="font-semibold" style={{ color: NAVY }}>{f.q}</span>
                  <span className="text-xl transition-transform" style={{ color: ROYAL, transform: openFaq === i ? 'rotate(45deg)' : 'none' }}>+</span>
                </button>
                {openFaq === i && <div className="px-6 pb-5 text-slate-500 text-sm leading-relaxed">{f.a}</div>}
              </div>
            ))}
          </div>
        </div>
      </motion.section>

      {/* ── FINAL CTA ── */}
      <motion.section style={{ background: NAVY }} {...reveal}>
        <div className="max-w-6xl mx-auto px-5 py-20 text-center">
          <h2 className="text-3xl md:text-4xl font-extrabold text-white mb-3">Get your org set up in 5 minutes</h2>
          <p className="text-white/60 mb-8">Free to start. No credit card. No contracts. Cancel anytime.</p>
          <a href="/start" className="inline-block font-bold px-8 py-3.5 rounded-xl" style={{ background: '#fff', color: NAVY }}>Get started free →</a>
        </div>
      </motion.section>

      {/* ── FOOTER ── */}
      <footer className="border-t border-slate-100 py-10">
        <div className="max-w-6xl mx-auto px-5 flex flex-col md:flex-row items-center justify-between gap-4 text-center md:text-left">
          <span className="font-bold" style={{ color: NAVY }}>Tailgate Systems</span>
          <div className="flex items-center gap-6 text-sm text-slate-400">
            <a href="#" className="hover:text-[#2B5CE6]">Privacy</a>
            <a href="#" className="hover:text-[#2B5CE6]">Terms</a>
            <a href={`mailto:${CONTACT}`} className="hover:text-[#2B5CE6]">Contact</a>
          </div>
          <p className="text-xs text-slate-400">© 2026 Tailgate Systems. Payments processed by Stripe.</p>
        </div>
      </footer>
    </div>
  )
}
