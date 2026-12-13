# Tailgate — Product Requirements Document
# Version 1.5 — June 2026
# Status: v1.0 product LIVE at tailgatepay.com. Pools overhaul in progress.

---

## 1. WHAT TAILGATE IS

Tailgate is money management and fundraising for community organizations —
youth sports teams, Greek life chapters, school programs, booster clubs,
and nonprofits.

Core promise: "Free to get started." Zero platform fee on payment collection.
Orgs collect dues, run fundraisers, sell tickets, run concessions, and sell
discount cards — all from one simple platform.

Revenue comes from: donation tips, discount card splits, spirit shop margins,
instant payout fees, and (later) event/concession service fees.

Positioning: The money platform built for teams. Simpler than Stripe, 
warmer than a bank, with the fundraising tools of GoFundMe and the clean
feel of the Switch app.

---

## 2. CORE PRINCIPLES

- Zero fees on pools — pure pass-through via Stripe Connect. Non-negotiable.
- "Free to get started" is the only marketing message. Never mention fees.
- No emojis — SVG icons only.
- Switch + GoFundMe feel — clean tiles, goal bars, simple, warm. Not Stripe-dense.
- Phone-first — everything works on mobile, no app required (app is a bonus).
- One-way feature toggles — features activate, creating commitment.
- Personalization = retention — logos, photos, covers make orgs feel ownership.

---

## 3. BRAND & DESIGN

Colors:
- White #FFFFFF — surfaces, cards
- Navy #0D1F6E — headings, primary text, primary buttons
- Royal Blue #2B5CE6 — links, accents, interactive
- Light Gray #F0F2F7 — page backgrounds
- Dark mode: BG #0A0F1E, Surface #111827

Font: DM Sans throughout.
Logo: Navy pickup truck + laurel on white.

---

## 4. THREE PUBLIC SURFACES

Tab order (LOCKED — do not change): Support | Pay | Shop
URL: /[slug]/support, /[slug]/pay (Pay tab), /[slug]/shop
Default tab: Pay (center)

### Pay tab — Money pools
The four pool types (see section 5). Members pay dues, buy tickets, 
order concessions, contribute to fundraisers.

### Support tab — Donations (DO NOT MODIFY — it is polished and complete)
One-time + monthly recurring giving. GoFundMe-style. Tip slider (16.5% default).
Donor wall, goal bar, share. This page is perfect — leave it alone.

### Shop tab — Spirit shop + discount cards (both fully fleshed out)
Spirit shop: full store — real Printful products tailored to the org type,
  image/name/price grid, checkout (size, shipping, payment), real fulfillment.
Discount card hero: "Get Local Discount Cards in Your Area"
  Links to tailgatecards.com/activate/o/[slug] when active (manual setup)

---

## 5. POOL TYPES (the core of money management)

A pool is a money bucket. Four types share a foundation, render differently.

Shared foundation: name, cover, optional goal, contributor tracking, 
shareable link (/[slug]/pay/[pool-slug]), active/closed status.

### Type 1 — Collection
Use: dues, registration, travel fees, equipment
Creator sets: amount per person, optional due date, optional roster
Public: pay your share, see your status
Admin: roster (paid/partial/unpaid), reminders, export, who's behind

### Type 2 — Fundraiser  
Use: general fundraising, philanthropy, capital campaigns
Creator sets: goal amount, story, cover
Public: GoFundMe-style — give any amount, goal bar, donor wall
Admin: total raised, donor list, momentum

### Type 3 — Event
Use: games, formals, banquets, tournaments
Creator sets: date, location, ticket tiers (name/price/capacity)
Public: event card, tier selector, quantity, QR ticket
Admin: tickets sold, check-in console, attendee list, CSV export

### Type 4 — Concession
Use: concession stands, bake sales, merch tables
Creator sets: menu items (name, price, optional image)
Public: item grid, tap-to-add, cart, fast checkout
Admin: sales feed, item totals, revenue, daily report

Org-type ordering (creation flow shows most-relevant first):
- Greek: Collection, Event, Fundraiser, Concession
- Sports: Concession, Event, Collection, Fundraiser
- School: Fundraiser, Event, Collection, Concession
- Nonprofit: Fundraiser, Event, Collection, Concession

---

## 6. ROLES

| Role | Sees |
|------|------|
| Owner | Full dashboard — balance, all pools, budget, members, settings, all tools |
| Org Admin | Scoped — assigned budget accounts only, pools, members (no approve/decline), no settings, no Primary Balance |
| Member | Slim — my payments, my share link, upcoming events, leaderboard position |
| Superadmin (Sean) | /admin — all orgs, revenue, transactions, users, card requests |

No treasurer role — admins are scoped to specific budget accounts instead.

---

## 7. MONEY MANAGEMENT

Budget sub-accounts: virtual splits of the org's Stripe balance.
  Named buckets (Travel, Equipment, Tournament), move money between them,
  assign admins to specific accounts, transaction ledger per account.

Primary Balance: the org's actual Stripe available balance (owner only).

Instant payout: move money to bank in minutes, 2% fee (built).

Clarity goal: dashboard should make it obvious — "money you collect lands 
here, move it to your bank anytime or organize into budget accounts."
Tutorial/walkthrough planned (not yet built).

---

## 8. GROWTH FEATURES

Referrals: $5 per card sold by referred orgs (60-day window, max 1000 cards).
  On dashboard home bottom (not sidebar).

Distributor links: every member gets a share link (?d=[token]).
  Attribution carries to Support/Shop via sessionStorage.
  Leaderboard by $ raised.

Text blast: segmented SMS to members (3/day limit).

Dynamic OG images: custom social previews per pool/org.

---

## 9. MONETIZATION (locked)

| Stream | Revenue | Status |
|--------|---------|--------|
| Pools (all 4 types) | $0 platform fee — pass-through | Live |
| Donations | Tip slider (16.5% default) | Live |
| Monthly giving | 5% tip | Live |
| Discount cards | $12.50/card ($25, 50/50 split) | Manual now, API later |
| Spirit shop | 20-30% margin | Fully built (Printful) |
| Instant payout | 0.5% spread (2% charge, 1.5% cost) | Built |
| Event/Concession | 5% service fee | Phase 3 |
| Director multi-org | $99-199/mo | Phase 3 |
| Float interest | ~4-5% APY (Thread Bank) | Phase 4 |

---

## 10. INTEGRATIONS

Card platform (tailgatecards.com):
  Separate professional NFC platform (built by contractor).
  Connected by: buy links (display) + activation webhook (rewards).
  Manual setup now (admin pastes slug), API integration later.
  Links: /activate/o/[org-slug], /activate/d/[distributor-slug]
  DO NOT rebuild — keep separate, wire via links + webhook.

Stripe Connect: org accounts, transfers, instant payouts.
Twilio: OTP, payment confirmations, reminders, blasts.
Resend: email receipts, welcome, reminders, ticket confirmations.
Printful: spirit shop (when activated).
PostHog + Sentry + FullStory: analytics + errors + session replay.

---

## 11. BUILD STATUS

### LIVE & COMPLETE
- Auth (phone OTP), onboarding wizard
- Dashboard (real data, dark mode, logo upload, profile completion)
- Donations + monthly recurring (Support page — polished, locked)
- Budget sub-accounts (ledger, move money, scoped admins)
- Self-register + role routing
- Roles: owner/admin/member scoped dashboards
- Member dashboard (payments, share link, events, leaderboard)
- Superadmin /admin (orgs, revenue, transactions, users)
- Referral engine, text blast, OG images
- Security: rate limiting, Zod validation, auth guards, webhook verification,
  spend monitoring, security headers, RLS policies
- PWA manifest + icons
- Landing page
- Payment confirmations (SMS + email)

### IN PROGRESS (pools overhaul — current work)
- Pool types: Collection, Fundraiser, Event, Concession (foundation)
- Redesigned creation flow (type-first, org-type ordering)
- Per-type public rendering
- Per-type dashboard detail views
- Concession POS (menu + cart) — newest piece
- Spirit shop (Printful) — fully fleshed out: real products tailored by org type, checkout + fulfillment
- Discount cards — fully fleshed out on the Shop tab

### BUILT BUT DEPRIORITIZED FOR LAUNCH
- Apple Wallet tickets — foundation ready, needs certs

### MANUAL FOR NOW
- Discount card setup — admin pastes slug, 24hr "we'll reach out" flow

### NOT BUILT — PHASE 3
- Director multi-org tier ($99-199/mo)
- Compliance reports + AI categorization
- Event/concession service fees
- Marketing site (Framer at jointailgate.com)

### NOT BUILT — PHASE 4
- iOS app (Capacitor wrapper + push notifications) — TARGET: 2 weeks
- Google Play (PWABuilder/Capacitor)
- Thread Bank float interest
- Stripe Issuing debit cards
- Full card platform API integration (replaces manual)

---

## 12. IMMEDIATE ROADMAP

### Now — Pools & Money Overhaul (before iOS)
1. Pool type foundation + creation flow — current prompt
2. Public pay page per-type rendering
3. Concession type (menu + cart + POS)
4. Dashboard pool detail per-type views
5. Money management clarity pass
6. Role page refinement

### Next — Launch Prep
7. Reposition around money management (other features "coming soon")
8. Manual card setup flow
9. Get FIRST REAL ORG using it (highest priority — not a feature)

### Then — iOS App (2-week target)
10. Capacitor wrapper
11. Native push notifications (the feature that passes Apple review)
12. Route payments to Safari (Apple compliance)
13. Submit to App Store + Google Play

### Later — Phase 3 Growth
14. Card platform API integration (replaces manual)
15. Director multi-org tier
16. Compliance suite
17. Marketing site

---

## 13. THE ONE THING THAT MATTERS MOST

Get one real org using the product. Not more features.
A coach, a chapter officer, a booster treasurer. Set it up with them live.
Watch them use it. Their feedback shapes everything.
When they sell 10 cards: first $125 in revenue. The flywheel starts.
