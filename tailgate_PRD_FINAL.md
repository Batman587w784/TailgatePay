# TAILGATE — FINAL PRD
# Version 2.0 · June 2026 · The consolidated source of truth
# Supersedes: v1.4, v1.5, v1.6, session PRD, unified architecture, strategy v2
# Companion doc: tailgate_EXECUTION_FINAL.md (the prompt sequence)

---

## 0. THE CORE THESIS
Instant access is the product. The moment an org signs up they are 
operational — collecting payments, running a fundraiser, ready to sell cards. 
No sales call, no setup wait. Under 5 minutes from first screen to working.

Two strategic truths layered on top:
- THE CARD IS THE HERO everywhere money is raised (it's the revenue).
- DON'T MONETIZE THE ENGINE — collections, blast, share, leaderboard stay 
  free. Cards make money. The free layer is the Trojan Horse.

---

## 1. WHAT TAILGATE IS
Money management + fundraising for community orgs — youth sports, Greek life, 
schools, booster clubs, nonprofits.
"Free to get started." Zero platform fee on collection.
One platform: dues, fundraisers, tickets, concessions, discount cards, merch.
Positioning: simpler than Stripe, warmer than a bank, GoFundMe's fundraising 
with the Switch app's clean feel.

---

## 2. ACCOUNT MODEL (phone-primary, identifier-flexible)
- PHONE is the primary identifier. Email optional secondary.
- Every transaction silently attaches to the identifier.
- Account AUTO-CREATED INVISIBLY on first payment — payer isn't told.
- Claim later: OTP to whichever identifier is on file → full history across orgs.
- Receipts: SMS primary; email too if given (Stripe receipt covers email).

Two tiers:
- SUPPORTERS / MEMBERS = same tier. Member = supporter linked to an org.
- DISTRIBUTORS = upgrade (member with share link). Desktop-primary. BUILD LATER.

Backend to build: auto-create on payment; attach if identifier exists; 
merge on exact phone/email match; unified OTP (email OR phone); receipt routing.

---

## 3. THE CARD-AS-PASS FLOW (NEW — core monetization loop)
This is how a shared link becomes a sold card becomes a locked, individualized pass.

1. Distributor shares their link → buyer lands on the Support page.
2. Buyer buys a discount card → provides email at purchase.
3. System creates an Apple/Google Wallet pass linked to that email record.
4. Buyer adds the pass to their wallet.
5. The pass can't hold the discount logic itself — "view pass details" / 
   tapping the pass routes them BACK to the Tailgate system.
6. FIRST tap: they verify their email once → that email binds to that device.
7. This LOCKS secondary entries — one card source = one device = individualized. 
   Prevents one card being reused across many phones (anti-fraud).

### Gift / multi-card mechanic
- Buyer can purchase multiple cards.
- Distribution depends on wallet capability:
  - IF wallet pass-forwarding works (like forwarding a concert ticket) → 
    buyer forwards the pass directly to someone; good for the rest of the year.
  - IF NOT → send the extra card to a phone number; recipient gets it via text.
- "Spread the love" loop: when a recipient first opens/logs in → prompt 
  "Want to spread the love? Send a card to someone / buy more for your people." 
  Turns a constraint into a viral chain instead of a lost sale.

### Compliance
Gift framing (named sender, transactional, opt-out). Verify TCPA/CAN-SPAM 
before launch — built this way it's standard gift-card behavior.

---

## 4. THREE PUBLIC SURFACES
Tab order LOCKED: Pay | Support | Shop. Default: Support (center).

### Pay (/[slug]/pay) — money pools (4 types)
### Support (/[slug]/support) — REBUILT: card-as-hero
- Hero CTA: BUY A DISCOUNT CARD (quantity selectable). 
  "Support [org], get ~40 local deals, power their goal."
- Donation = secondary/quieter + attribution nudge ("grabbing a card counts 
  toward [Jake]'s total and gets you local deals").
- Goal thermometer + card-driven leaderboard module on top.
- Org logo as banner (fallback: org name + gradient).
- THIS SUPERSEDES the old "do not touch Support" rule — deliberate rebuild.
  Donation stays functional, just demoted below the card.
### Shop (/[slug]/shop) — discount card section + spirit shop (tabled/coming soon)

---

## 5. POOL TYPES (core money management)
Shared foundation: name, cover, optional goal, contributor tracking, 
shareable link, active/closed.
- Collection — dues/registration/travel.
- Fundraiser — goal-based giving (GoFundMe style).
- Event — tickets, QR, check-in.
- Concession — menu, cart, POS.
Org-type ordering: greek=Collection-first; sports=Concession-first; 
school/nonprofit=Fundraiser-first.

### DEFAULT "GENERAL FUND" POOL (auto-created on signup)
- A real, working FUNDRAISER pool — accepts donations from minute one.
- Instant-access proof + empty-state fix + tutorial-by-existing.
- Cover: org logo if uploaded, else a funny "Let's get started" GIF.
- One greyed "Sample Supporter · example" row → auto-removes on first real 
  payment, never counts toward totals.
- Fully editable/deletable. If deleted, don't recreate.

---

## 6. FUNDRAISING GOALS (auto, always visible)
- Auto smart default by org type (greek $5k, sports $3k, school $5k, 
  nonprofit $10k, default $2.5k). Never require setup.
- Goal bar ALWAYS visible (all public tabs + dashboard top). Adjustable.
- Dropped the $1,000 threshold — full access day one.
- FUTURE: 20% shop margin + 50% card revenue → goal total (needs ledger).
- FUTURE: dashboard "Total generated for [Org]" headline.

---

## 7. ROLES
Owner (full) · Org Admin (scoped to budgets, no settings/balance) · 
Member (slim: payments, share, events, leaderboard) · 
Superadmin/Sean (/admin — DONE, working).
No treasurer — admins scoped to budget accounts.

---

## 8. MONEY MANAGEMENT
Budget sub-accounts (virtual Stripe splits, move money, scoped admins, ledger).
Primary Balance (owner only). Instant payout (2% fee, built).
Budget per-team detail view (click team → its pools + fundraising).
Clarity pass + tutorial (Lottie carousel queued).

---

## 9. GROWTH / DISTRIBUTION
- One-tap share everywhere (collections, fundraising, leaderboard).
- Free unlimited text blast (remove old 3/day cap; verify Twilio cost).
- Card-driven leaderboard (rank by cards sold, dollar-displayed, every card=$25). 
  Module atop Support page, NOT a 4th tab. Contextual rank nudges (login+post-sale).
- Shareable branded FB leaderboard graphics (Tier 2 one-tap / Tier 3 auto-gen).
- Dynamic OG previews (Satori) — "Help [Org] raise $X".
- Referrals: $5/card by referred orgs (dashboard home bottom).

---

## 10. ONBOARDING
- Under 10 min, guided first-open, one-line clarity.
- Logo upload step (optional, "skip for now", Supabase 'org-assets', 
  resize 400px, WebP). Feeds: default pool cover, Support banner, sidebar, 
  receipts, shop, OG, card face.
- Auto-creates the default General Fund pool + auto goal.

---

## 11. MONETIZATION (locked)
Pools $0 · Donations 16.5% tip · Monthly 5% · Cards $12.50/card ($25, 50/50) · 
Shop 20-30% (tabled) · Instant payout 0.5% spread · Event/Concession 5% (P3) · 
Director $99-199/mo (P3) · Float interest (P4).

---

## 12. INTEGRATIONS
- Cards (tailgatecards.com): separate NFC platform (contractor-built). 
  Manual now — superadmin pastes org buy link → auto-QR. 
  Bridge via webhook + buy links. DO NOT rebuild core. App-layer edits only. 
  Confirm git remote before ANY edits (no undo otherwise).
- Stripe Connect, Twilio, Resend, Printful (shop tabled), PostHog/Sentry/FullStory.

---

## 13. THE ONE APP (iOS)
One app, role-detected: org admins + members at launch; distributors later 
(desktop-primary). App = manage + share. Supporters use web. 
Loads live site → update content without resubmitting. 
Native share (core) + push notifications (Apple 4.2 approval feature).
Build via Codemagic (cloud Macs — no MacBook). Apple Developer account active.

---

## 14. BUILD STATUS
DONE: auth, onboarding, dashboard, donations+recurring, budgets, roles, 
member dashboard, superadmin (working), referrals, text blast, OG, security, 
PWA, landing, confirmations, pool slugs, supporter list, inline checkout, 
simple cards (manual+QR), Switch-style mobile, most UI fixes.
IN PROGRESS: pools overhaul (per-type render, concession cart, detail views).
TABLED: spirit shop (contractor spec handed off), Apple Wallet tickets (needs certs).

---

## 15. CARDS-REPO WORK (tailgatecards.com — flagged separate, app-layer only)
These are changes to the OTHER repo. Track here, build carefully, confirm 
git remote first. App-layer only — never touch packages/, auth guards, migrations.
- [ ] REMOVE merchant QR-scan redemption → replace with a simple CONFIRM 
      BUTTON the cardholder taps to confirm each use. (Phase 3.4)
- [ ] ADD "Report a problem" button on the card/redemption page (broken 
      discount, merchant issue) → routes back to us to fix. (Phase 3.4)
- [ ] Wallet pass routing back to Tailgate for email-verify + device bind (§3).
- [ ] Confirm card.activated webhook echoes ref/buyer-contact (gates attribution).

---

## 16. PARKING LOT (decided-later)
Cards unlock milestone · revenue→goal attribution ledger · supporter account 
page design · magic-link vs numeric OTP · logo compression pipeline spec · 
distributor in-app experience · FB Groups vs Pages (gates auto-post).

---

## 17. THE ONE THING THAT MATTERS MOST
Get one real org using it live (little-league + nonprofit). Watch them. 
Capture their exact words. First cards sold = first revenue + leaderboard 
= the loop spins. Everything reorders based on what they tell you.
