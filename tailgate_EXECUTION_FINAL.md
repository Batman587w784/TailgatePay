# TAILGATE — FINAL EXECUTION PLAN
# Companion to tailgate_PRD_FINAL.md
# The prompt sequence to launch. One logical change per session. Commit after each.

---

## HOW TO USE THIS
- Work top to bottom. Each numbered item = one Claude Code session.
- Full replacement files, not diffs. Commit after each working change.
- Dashboard = laptop-first. Public /pay = mobile-first. State it in layout prompts.
- No emojis (Tabler SVG only). Framer Motion. Skeleton loaders. Confetti on pay.
- Broken session → git checkout -- . and retry.
- Design tokens: Navy #0D1F6E, Royal #2B5CE6, White, Light Gray #F0F2F7, 
  Green #059669, Amber #B45309, Red #DC2626. DM Sans. Radius 10/12/6.

---

# PHASE 1 — FINISH TAILGATE PAY (what ships)

## 1.1 — Collections wedge + auto-nudge ★
Most exists in pools. Add: scheduled auto-reminders to unpaid (SMS/email, 
no manual send), "Remind all unpaid" + per-person, clean paid/unpaid list.

## 1.2 — Free unlimited text blast
Remove 3/day cap → unlimited free. Keep segmentation (all/unpaid/paid).
Verify Twilio cost first (~1¢/text).

## 1.3 — Default General Fund pool + auto goals + logo onboarding
(Bundle these three — they're interdependent: pool needs goal + logo.)
- Auto smart-default goal by org type; always-visible bar; drop $1k threshold.
- Logo upload step in /start (optional, skip-for-now, org-assets, 400px, WebP).
- Auto-create General Fund fundraiser pool on signup: logo cover or "Let's get 
  started" GIF; greyed "Sample Supporter · example" row that removes on first 
  real payment; fully editable/deletable; don't recreate if deleted.

## 1.4 — Support-page rebuild: card-as-hero ★
Hero = BUY A DISCOUNT CARD (quantity). Donation secondary + attribution nudge. 
Goal thermometer + leaderboard module on top. Logo banner. 
SUPERSEDES old "don't touch Support" rule. Keep donation working, demoted.

## 1.5 — Card purchase + quantity + pass creation + email bind ★ (the big one)
- Quantity selector (buy multiple / gift).
- On purchase: collect email, create wallet pass linked to email record.
- Pass "view details" routes back to Tailgate → first tap verifies email → 
  binds email to device → locks secondary entries (anti-fraud).
- Gift mechanic: forward pass if wallet allows, else send to phone; 
  "spread the love" prompt on first open.
- Distributor attribution via /c/[token] redirect (org-level until card 
  webhook confirmed).

## 1.6 — One-tap share everywhere
Personal link share on collections, fundraising, leaderboard. Native in app.

## 1.7 — Account system (phone-primary, invisible, claimable)
Auto-create on payment; attach if exists; merge on exact match; unified OTP 
(email OR phone); claim → history across orgs; supporter account page.

## 1.8 — Finish pools overhaul
Per-type public rendering (collection/fundraiser/event/concession), 
concession cart + checkout, per-type dashboard detail views.

## 1.9 — Mobile polish + inline checkout + supporter list
Inline dropdown checkout everywhere (not popups). "Who's paying" list on 
pools + donations. 390px audit, no horizontal scroll, bottom tab bar clean.

---

# PHASE 2 — BRIDGE CARDS INTO PAY
(Build the RECEIVING side during Phase 1 so apps are "connected and waiting.")

## 2.1 — card.activated webhook → unified tracking
Our handler records org_id, distributor_id, card_id, amount, timestamp.
DEPENDENCY: confirm card team's webhook shape + shared secret.

## 2.2 — Unified distributor leaderboard ★ the big unlock
Card sales + donation shares → one leaderboard table. Card-driven, 
dollar-displayed. Distributor sees own rank; org sees full; Sean platform-wide. 
Feels like a leaderboard, not a report.

## 2.3 — Shareable branded FB leaderboard graphics
Tier 2 one-tap share / Tier 3 auto-generate. Reuse for milestones, top seller.

## 2.4 — Dynamic OG previews (Satori) — "Help [Org] raise $X" with logo + bar.

---

# PHASE 3 — NATIVE iOS + GROWTH

## 3.1 — Capacitor wrap (Windows, creates ios/ folder)
## 3.2 — Native share + push notifications (admins + members)
## 3.3 — Codemagic build + submit (cloud Macs, no MacBook)
## 3.4 — CARDS-REPO: replace merchant QR-scan with confirm button + add 
         report-a-problem button (app-layer edits only, confirm git remote first)
## 3.5 — District roll-up dashboard (schools segment)
## 3.6 — PostHog full events + Sentry

---

# READY-TO-RUN PROMPTS (Phase 1, in order)

## ===== PROMPT 1.1 — COLLECTIONS WEDGE + AUTO-NUDGE =====

Read CLAUDE.md and tailgate_PRD_FINAL.md. Add auto-nudge to collections.
The wedge: a team manager never manually chases a parent again. Commit per group.

TASK GROUP 1 — Auto-nudge scheduling
For collection pools with a due date, automatically send reminders to unpaid 
contributors without the admin doing anything:
  - Schedule: 7 days before due, 2 days before, day of, 3 days after (overdue).
  - Send via SMS (primary) + email if on file.
  - Use the existing reminders cron (app/api/reminders) — extend it to handle 
    per-pool auto-nudge based on due_date and contributor status.
  - Only nudge status='unpaid' or 'partial'. Never nudge paid.
  - Respect a per-pool "auto-remind" toggle (default ON).
  - Log each send so we don't double-send.

TASK GROUP 2 — Manual reminder controls (pool detail)
  - "Remind all unpaid" button (bulk).
  - Per-person "Send reminder" on each unpaid row.
  - Show last-reminded timestamp per person.

TASK GROUP 3 — Clean paid/unpaid list
  - Green check = paid, amber = partial, red = unpaid.
  - Sort unpaid first. Show amount due/paid, date.

Run tsc --noEmit. Commit "feat: collections auto-nudge + manual reminders".
Print: the nudge schedule, the toggle, what to test.

## ===== PROMPT 1.2 — FREE UNLIMITED TEXT BLAST =====

Read CLAUDE.md. Remove the text blast daily limit — make it free + unlimited.
Commit at end.

- Find the 3/day blast cap (likely lib/ratelimit or the blast route). Remove it.
- Keep segmentation: all / unpaid / paid / members.
- Keep rate-limit only as ABUSE protection (e.g. max 1 blast per 30 sec to 
  prevent accidental double-send), not a daily cap.
- Confirm Twilio sends to all recipients in batches without hitting limits.

Run tsc --noEmit. Commit "feat: unlimited free text blast".
Print: what the limit was, what it is now, abuse protection kept.

## ===== PROMPT 1.3 — DEFAULT POOL + AUTO GOALS + LOGO ONBOARDING =====

Read CLAUDE.md and tailgate_PRD_FINAL.md §5,6,10. Three interdependent pieces: 
auto goals, logo in onboarding, and the auto-created default General Fund pool.
Commit after each group.

TASK GROUP 1 — Auto fundraising goals
On org create / first pool, if no goal: set smart default by org_type 
(greek 5000, sports 3000, school 5000, nonprofit 10000, default 2500), 
set fundraising_enabled=true. Goal bar always visible everywhere, never 
"set a goal first". Small optional "Adjust goal" link. Remove any $1000 gate.

TASK GROUP 2 — Logo upload in onboarding
Add optional logo step to /start ("Skip for now" always present). Upload to 
Supabase Storage 'org-assets', resize max 400px, store WebP. If skipped, org 
name renders in banner spots.

TASK GROUP 3 — Default General Fund pool
On org creation, auto-create a FUNDRAISER pool "General Fund" (or "[Org] 
General Fund"):
  - Accepts donations immediately. Pre-set with the auto goal.
  - Cover: org logo if uploaded, else a default "Let's get started" GIF 
    (store one default GIF URL in config).
  - Seed ONE contributor row: name "Sample Supporter", labeled "· example", 
    greyed/distinct styling, amount shown but NOT counted toward totals/goal.
  - On the org's FIRST real payment anywhere, remove the sample row.
  - Fully editable/deletable. If deleted, set a flag so it's NOT recreated.

Migration: add columns if needed (is_sample on contributors; 
default_pool_created flag on orgs).

Run tsc --noEmit and npm run build. Commit per group.
Print: goal defaults, logo flow, the default pool behavior, migration to run.

## ===== PROMPT 1.4 — SUPPORT-PAGE REBUILD (CARD-AS-HERO) =====

Read CLAUDE.md and tailgate_PRD_FINAL.md §4. Rebuild the Support page so the 
DISCOUNT CARD is the hero and donation is secondary. 
IMPORTANT: this DELIBERATELY supersedes the old "do not touch Support" rule. 
Keep donation fully functional, just demoted. Mobile-first. Commit per group.

TASK GROUP 1 — Card-as-hero
Top of Support page:
  - Goal thermometer (org progress) + card-driven leaderboard module 
    (top distributors, dollar-displayed; if no data yet, show a clean 
    "be the first to sell" state).
  - HERO: "Support [Org] — Get Your Discount Card" with quantity selector.
    Subtext: "~40 local deals, helps [Org] reach their goal."
    [Buy Card — $25] (or qty × $25). Links to the card buy flow / their link.

TASK GROUP 2 — Donation demoted to secondary
  - Below the card hero: "Prefer to just donate?" expandable/secondary section.
  - Keep ALL existing donation logic (amounts, monthly, tip slider, donor 
    list) — just move it below and make it visually quieter.
  - Attribution nudge near donate: "Grabbing a card counts toward [Distributor]'s 
    total and gets you local deals."

TASK GROUP 3 — Logo banner
  - Org logo as the Support page banner/hero image. Fallback: org name large 
    + gradient.

Run tsc --noEmit and npm run build. Commit per group.
Print: new Support layout top-to-bottom, confirm donation still works, 
confirm it's mobile-first.

## ===== PROMPT 1.5 — CARD PURCHASE + WALLET PASS + EMAIL BIND =====
(The biggest/most novel. Run carefully, test each group. This may span the 
Tailgate Pay repo AND require coordination with the cards repo for the actual 
pass — build the Tailgate Pay side here; flag what the cards repo must provide.)

Read CLAUDE.md and tailgate_PRD_FINAL.md §3. Build the card-as-pass purchase 
flow with email-to-device binding (anti-fraud) and the gift mechanic. Commit per group.

TASK GROUP 1 — Purchase + quantity
  - Card buy flow with quantity selector (1+).
  - Collect email (required for the pass) + phone.
  - On payment success: create a card record per quantity, each linked to 
    the buyer's email. Generate a unique card code per card.

TASK GROUP 2 — Wallet pass creation
  - For each card, generate a wallet pass (Apple/Google). 
  - The pass links back to Tailgate (a URL on the pass that opens our verify page).
  - NOTE: real .pkpass signing needs Apple Wallet certs — if not present, 
    build the flow + stub the pass generation with a clear TODO + 503, so 
    the rest works and we slot certs in later.

TASK GROUP 3 — Email-verify + device bind (anti-fraud)
  - First time a pass is opened / "view details" tapped → routes to our 
    /verify page → user confirms email (OTP) → bind that email to that device 
    (store device identifier).
  - Once bound, lock secondary entries: the same card can't be activated on a 
    different device. One card source = one device.

TASK GROUP 4 — Gift / multi-card mechanic
  - If buyer bought multiple: let them assign extras to phone numbers/emails.
  - If wallet pass-forwarding is supported, allow direct forward; else send 
    the card to a phone number with an add-to-wallet link.
  - "Spread the love" prompt on a recipient's first open: 
    "Want to send a card to someone else? / Buy more for your people."

Migration: cards table (code, org_id, buyer_email, buyer_phone, status, 
bound_device, bound_at, distributor_token, created_at).

Run tsc --noEmit and npm run build. Commit per group.
Print: the full purchase→pass→verify→bind lifecycle, the gift flow, what the 
cards repo must provide, Apple Wallet cert status, migration to run.

## ===== PROMPT 1.6 — ONE-TAP SHARE EVERYWHERE =====

Read CLAUDE.md. Make sharing one tap everywhere. Commit at end.
  - lib/share helper: native share in-app (Capacitor Share when available), 
    web share modal / navigator.share fallback.
  - Wire to: each pool, fundraiser, the org page, leaderboard, distributor link.
  - Each generates a friendly message + correct URL.
Run tsc --noEmit. Commit "feat: one-tap share everywhere". Print where share appears.

## ===== PROMPT 1.7 — ACCOUNT SYSTEM (phone-primary, invisible, claimable) =====

Read CLAUDE.md and tailgate_PRD_FINAL.md §2. Build identifier-flexible accounts.
Phone primary, email optional. Commit per group.

TG1 — Schema: users.claimed bool default false, created_via text; phone 
indexed as primary lookup; email nullable secondary.
TG2 — Auto-create on payment: look up by phone → attach or create unclaimed; 
if email matches an emailed-only record, attach phone (merge). Invisible to payer.
TG3 — Receipts: SMS primary; email if given.
TG4 — Claim flow: enter phone or email → OTP → claimed=true → signed in → 
history across all orgs.
TG5 — Supporter account page: payment/donation/ticket/card history, sign out.
TG6 — Merge logic: match on exact phone first, then email; merge histories; 
conservative; log merges.

Run tsc --noEmit and npm run build. Commit per group.
Print: account lifecycle, merge rules, migration, what to test.

## ===== PROMPT 1.8 — FINISH POOLS OVERHAUL =====

Read CLAUDE.md and tailgate_PRD_FINAL.md §5. Finish all 4 pool types end to end.
Commit per group.
TG1 — Per-type public rendering (collection/fundraiser/event/concession expand 
correctly inline).
TG2 — Concession cart + checkout (menu cards w/ images, add to cart, running 
total, checkout, save cart to contribution).
TG3 — Per-type dashboard detail (collection roster+cash markers; fundraiser 
donors; event tickets+check-in; concession sales feed).
TG4 — Confirm square-tile grid + detail panel (desktop) + slide-over (mobile).
Run tsc --noEmit and npm run build. Commit per group. Print each type's status.

## ===== PROMPT 1.9 — MOBILE POLISH + INLINE CHECKOUT + SUPPORTER LIST =====

Read CLAUDE.md. Final mobile polish before the wrap. Commit per group.
TG1 — Inline dropdown checkout everywhere (except tickets), never popups.
TG2 — "Who's paying" supporter list on collection + fundraiser pools + donations 
(avatar initials, name or Anonymous, amount, time-ago, count, privacy-respecting).
TG3 — 390px audit: no horizontal scroll, no overflow, 44px taps, 16px inputs, 
bottom tab bar (Home|Pay|Fundraise|More) + persistent Share clean.
Run tsc --noEmit and npm run build. Commit per group. Print what was fixed.

---

# AFTER PHASE 1 → PHASE 2 PROMPTS, THEN PHASE 3 (iOS + Codemagic)
(Write these when Phase 1 ships. Phase 2 webhook receiving-side can be built 
during Phase 1 so the apps are connected and waiting.)

---

# OPEN ITEMS TO CLOSE (don't let them block)
- [ ] Card team: does card.activated echo ref/buyer-contact? (gates attribution)
- [ ] Twilio SMS cost at volume (before 1.2)
- [ ] Apple Wallet certs (for 1.5 real passes)
- [ ] Wallet pass-forwarding capability (decides gift mechanic path)
- [ ] FB Groups vs Pages (gates auto-post)
- [ ] Gift/spread-the-love consent (TCPA/CAN-SPAM)
- [ ] Cards repo git remote confirmed before any edits
- [ ] VALIDATE LIVE — little-league + nonprofit

# EXTRA STUFF / LATER (parking lot)
- Cards unlock milestone, revenue→goal ledger, supporter page design polish, 
  magic-link vs OTP, logo compression pipeline, distributor in-app, 
  director multi-org tier, compliance suite, marketing site, Thread Bank, 
  Stripe Issuing.
