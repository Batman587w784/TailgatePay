# Tailgate — Build Status & Handoff

_Snapshot for continuing work. Read alongside `CLAUDE.md` (source of truth) and the PRD._
_Branch: `master`. All features below are committed + pushed._

---

## 1. DO THIS FIRST — manual setup (features won't work until these are done)

### A. Run the SQL migrations (Supabase → SQL Editor → paste file contents → Run)
Run **in this order**. Files live in `supabase/migrations/`. The `--` lines are comments — if one ever errors on paste, delete the comment lines and run only the `CREATE`/`ALTER`/`DROP`/`POLICY` statements.

1. `20260605_donations.sql` — `donations` table (one-time gifts, donor wall, tips)
2. `recurring_donations.sql` — `recurring_donors` table + adds `note`, `donor_phone`, recurring columns to `donations`
3. `distributor_attribution.sql` — adds `donations.distributor_token` (link attribution)
4. `money_accounts.sql` — adds `tailgate_pools.payout_account_id` + `budget_transactions` (the money ledger)
5. `budget_account_admins.sql` — join table for assigning admins to budgets

### B. Supabase settings
- **Storage → `org-assets` bucket → make Public** (writes already work via service role; reads 403 until public). Create the bucket if it doesn't exist.
- **Make Sean superadmin** (so `/admin` opens): `update users set role = 'superadmin' where email = 'seanhuffman30@gmail.com';` (or by `phone`, or via Table Editor → users).
- Email auth is on by default (needed for supporter email-OTP login).

### C. Stripe
- **Webhook endpoint** must send these events to `/api/webhooks/stripe`: `payment_intent.succeeded`, `invoice.payment_succeeded`, `customer.subscription.deleted` (and `checkout.session.completed`, harmless).
- `STRIPE_WEBHOOK_SECRET` (whsec_) in `.env.local`. Local testing: `stripe listen --forward-to localhost:3001/api/webhooks/stripe` **in CMD** (PowerShell breaks the Stripe CLI).
- **Connect capability:** charges currently go to Tailgate's **platform** account (no Connect transfer). Once each org's Connect account has the `transfers` capability, re-add `transfer_data { destination }` in `app/api/stripe/checkout/route.ts` (TODO is marked there).
- **Numbers only move when the webhook fires** — a successful test payment won't update `fundraising_raised`/balances unless the webhook is running + migrations are applied.

### D. Env vars (`.env.local`)
Required: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `STRIPE_SECRET_KEY`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET`, `NEXT_PUBLIC_APP_URL`. Optional: `RESEND_API_KEY` (email receipts no-op without it), Twilio keys (SMS), `NEXT_PUBLIC_GIPHY_API_KEY`.

---

## 2. WHAT'S BUILT (shipped)

**Public surfaces (shared top via `components/PublicHeader.tsx` + `PublicNav.tsx`)**
- `/pay/[slug]` — pools only. Switch-style cover cards, inline detail expand, **bottom-sheet checkout** wrapping the embedded Stripe Payment Element.
- `/donate/[slug]` — GoFundMe-style single box: profile + goal bar, **Give once / Monthly** tabs, preset + editable amounts, **Tailgate tip slider**, top-X%-of-donors banner, inline Payment Element, post-gift **share screen**. Distributor goal rotation when `?d=[token]` present.
- `/shop/[slug]`, `/card/[slug]` — stubs (Printful / card service are Phase 2).
- `components/ShareModal.tsx` — unified `ShareGrid`/`ShareModal`/`ShareButton` (FB, WhatsApp, Messenger, Email, LinkedIn, X, Copy, **branded auto-QR** with save/print). Used on every public page + the donate success screen.
- `components/FeeBreakdown.tsx` — transparent processing-fee display ("Card processing fee", bank note, "Tailgate receives $0").

**Payments / money**
- `app/api/stripe/checkout/route.ts` — pool payments → **PaymentIntent** (inline, no redirect); donations → PaymentIntent with tip. Direct charge (no Connect transfer yet).
- `app/api/stripe/recurring-donation/route.ts` — monthly **subscriptions**. `cancel-subscription` + `/cancel/[token]` + `/giving/[token]` (token-based, no login). `/api/donor/by-token`.
- `app/api/pools/contribute/route.ts` + webhook — record paid pool contributions idempotently; **allocate to the pool's budget account** (`payout_account_id`) and log a `budget_transaction`.
- **Money management:** `/dashboard/budget` ("Budgets") = Primary Balance + named budgets, Move money, **Recent activity** ledger, **Assign admins** per budget. Dashboard home surfaces budgets ("Your accounts" row). Pools have an **Active/Inactive toggle**. Pool create has a "Pay out to account" picker. Virtual-ledger model per CLAUDE.md.

**Dashboard / accounts**
- Real data on `/dashboard` (Stripe balance via `/api/stripe/balance`, counts, MRR tile, profile completion). Budget added to sidebar. Dark mode. Logo upload via `/api/upload` (service role).
- **Supporter login (email OTP):** `/donor/login` → `/donor/[id]` dashboard (`/api/donor/summary`, matched by email). Cancel/manage recurring from there.

**Superadmin**
- `/admin` — view every org (stats), edit name/goal, activate/deactivate. Gated by `users.role='superadmin'` via `app/api/admin/orgs/route.ts` + `lib/auth/roles.ts`.

**Infra**
- Reconstructed real Next.js root layout (`app/layout.tsx`: html/body, DM Sans, globals.css, dark-mode anti-flash). `tsc --noEmit` is clean.

---

## 3. WHAT'S LEFT TO CEMENT (roadmap, roughly in priority order)

### 3a. Roles & permissions (the big one — NOT built; foundation laid)
**Have:** `org_members` already links `user_id` on join; owner is auto-added as an `admin` member; `lib/auth/roles.ts`; `budget_account_admins` assignments; superadmin gate.
**Need:**
- **Org/role resolution everywhere:** today every dashboard page finds the org by `orgs.owner_id`, so **only the owner can open the dashboard** — an invited admin/member currently lands on `/start`. Change resolution to: owner → full; else `org_members.user_id` → role; else **send to `/start` with a Sign-up option** (the fallback Sean asked for).
- **Admin-scoped dashboard:** admin sees only their assigned budgets (`budget_account_admins`) + the pools/fundraisers that feed them.
- **Admin with NO budget (DECIDED):** can still fundraise + do everything "on behalf of the whole org" — money lands in **Primary Balance** — BUT they must **NOT see the Primary Balance figure** (it's the owner's private number). Don't gate them to view-only; let them fundraise under Primary Balance until/unless a budget is assigned.
- **Org operates "next to" its admins:** the org itself runs **general** fundraisers/donations (already true — pools/donations with no `payout_account_id` land in Primary Balance); individual admins can ALSO have their own budgets for the same actions.
- **Member/Distributor view:** no money pages; just their pools to pay + their share link + leaderboard.
- **Onboarding intro (BUILT):** first dashboard visit shows a one-time modal explaining Primary-Balance privacy + budgets/groups + the admin model (persisted in `localStorage` key `tg_intro_<orgId>`; see `app/dashboard/page.tsx`). When roles ship, make sure admins/members get a role-appropriate version (they should NOT be told they can see a Primary Balance they can't).

### 3b. Members = Distributors + leaderboard
- Auto-give every member a share link + a spot on an **org leaderboard** (page not built).
- **Generate the distributor link** in the dashboard (`/donate/[slug]?d=[org_members.distributor_link_token]`). Attribution already works when the param is present (`/api/distributor/stats`), but the dashboard doesn't surface the link yet.
- Recurring donations are **not** distributor-attributed yet (one-time are).

### 3c. Supporter saved cards (approved, not built)
- Stripe **Customer per supporter** (by email) + vaulted payment methods for one-click re-donate/shop. Pairs with the email login. (Consider SetupIntent-first so the Payment Element can be always-on instead of reveal-on-click.)

### 3d. Money / Connect
- Re-enable **Connect transfers** so money lands in the org's account, not the platform (see §1C).
- Pool **spend** out of a budget (record `source_type='spend'` budget_transactions) + instant payout (PRD).

### 3e. Security / correctness hardening
- `donations` is **publicly readable** (donor wall) and now holds `donor_email`/`donor_phone` — tighten the SELECT policy to non-PII columns or move donor-wall reads behind a service route.
- Payment idempotency is a best-effort `payment_intent_id` guard — a DB unique constraint (already on `donations.stripe_payment_intent_id`; add equivalent enforcement for pool_contributors) would close a rare client/webhook race.
- Superadmin can edit name/goal/active only — refunds, transaction views, deeper edits are future.

### 3f. Phase 2 (per CLAUDE.md)
- Spirit Shop (Printful), Discount Cards (card microservice), Resend email templates, Sponsors, referral engine, text blast, OG images, PostHog/Sentry/FullStory, Director tier, compliance reports.

---

## 4. KNOWN DECISIONS / LIMITATIONS (intentional)
- **Direct charge** to platform account (no Connect transfer) — temporary, see §1C.
- **Fabricated "top X% of donors"** banner — built as specified (growth pattern; not real data).
- **Tip = Tailgate revenue** on donations; org keeps principal (`net_to_org`).
- Donate Payment Element is **reveal-on-Donate**, not always-on (SetupIntent path would make it permanent).
- Apple/Google Pay only render over HTTPS with a registered domain (not on localhost).
- `org_members.distributor_link_token` exists; `donations.donor_phone` is now unused for login (email is the key).

---

## 5. QUICK FILE MAP
- Public pages: `app/pay/[slug]`, `app/donate/[slug]`, `app/shop/[slug]`, `app/card/[slug]`
- Shared components: `components/PublicHeader.tsx`, `PublicNav.tsx`, `PublicGoalBar.tsx`, `ShareModal.tsx`, `FeeBreakdown.tsx`, `InlineCheckoutForm.tsx`
- Money: `app/dashboard/budget`, `app/dashboard/pools`, `app/dashboard/pools/new`, `app/api/pools/contribute`, `app/api/webhooks/stripe`
- Donations/recurring: `app/api/stripe/checkout`, `app/api/stripe/recurring-donation`, `app/cancel/[token]`, `app/giving/[token]`, `app/api/donor/*`
- Superadmin/roles: `app/admin`, `app/api/admin/orgs`, `lib/auth/roles.ts`
- Migrations: `supabase/migrations/*.sql`
