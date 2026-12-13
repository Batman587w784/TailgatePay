# Migrations to run in Supabase (SQL Editor)

Paste each file's contents into the Supabase SQL Editor and run, **in this order**
(later files reference columns/tables created by earlier ones). All are idempotent
(`IF NOT EXISTS` / `DROP ... IF EXISTS`), so re-running is safe.

1. `supabase/migrations/20260605_donations.sql`
2. `supabase/migrations/recurring_donations.sql`
3. `supabase/migrations/distributor_attribution.sql`
4. `supabase/migrations/money_accounts.sql`
5. `supabase/migrations/budget_account_admins.sql`
6. `supabase/migrations/sprint3_member_status.sql`
7. `supabase/migrations/platform_fee.sql`
8. `supabase/migrations/sprint3_rls_fix.sql`
9. `supabase/migrations/sprint4_referrals.sql`   ← Sprint 4
10. `supabase/migrations/sprint4_blasts.sql`     ← Sprint 4
11. `supabase/migrations/fix_donations_rls.sql`  ← Sprint 5 — donor PII lockdown
12. `supabase/migrations/fix_idempotency.sql`    ← Sprint 5 — payment dedupe index
13. `supabase/migrations/fix_missing_columns.sql` ← donations anonymous/tip_amount, pool distributor_id
14. `supabase/migrations/pool_slugs.sql`          ← pool slugs + auto-slug trigger for shareable per-pool URLs
15. `supabase/migrations/ticket_pools.sql`        ← event ticket pools (ticket fields + tickets table)
16. `supabase/migrations/shop_waitlist.sql`       ← spirit-shop email waitlist
17. `supabase/migrations/shop_products.sql`       ← Printful spirit-shop products
18. `supabase/migrations/card_service.sql`        ← orgs.card_service_org_id (card bridge)
19. `supabase/migrations/shop_orders.sql`         ← new — spirit-shop orders (variant, shipping, splits)
20. `supabase/migrations/tickets_complete.sql`    ← tickets table + pool event/ticket columns
21. `supabase/migrations/rls_fixes.sql`           ← RLS for donations PII, tickets, shop products/orders
22. `supabase/migrations/card_manual_setup.sql`   ← orgs card_buy_slug/card_status + card_requests table
23. `supabase/migrations/pool_types_overhaul.sql`  ← canonical pool types + menu_items column
24. `supabase/migrations/pool_budget_link.sql`     ← tailgate_pools.budget_account_id (per-team link)
25. `supabase/migrations/shop_variants.sql`        ← shop_products.variants + printful_sync_product_id + shop_orders.printful_order_id
26. `supabase/migrations/member_all_budgets.sql`   ← org_members.all_budgets (Organization Admin all)
27. `supabase/migrations/pool_supporter_messages.sql` ← pool_contributors.message (fundraiser supporter comments)
28. `supabase/migrations/pool_payout_backfill.sql`    ← backfill payout_account_id = budget_account_id (route money for existing assignments)
29. `supabase/migrations/budget_accounts_rls.sql`     ← RLS policy so owners can create budget accounts (superseded by #30)
30. `supabase/migrations/budget_accounts_rls_fix.sql` ← new — FIX infinite recursion in #29 (SECURITY DEFINER helper). Run this one.
31. `supabase/migrations/card_simple.sql`              ← simple discount cards: orgs.card_buy_link/card_requested_at/cards_sold + card_requests (one link per org, superadmin-set)
32. `supabase/migrations/user_role.sql`               ← **RUN THIS** — adds the missing `users.role` column the superadmin system needs, and makes Sean superadmin. Without it `/admin` is unreachable.
33. `supabase/migrations/default_pool.sql`            ← **RUN THIS** — `pool_contributors.is_sample` (greyed seed row, uncounted, removed on first real payment) + `orgs.default_pool_created` (don't recreate a deleted General Fund pool). Existing orgs are flagged done.
34. `supabase/migrations/sms_limits.sql`              ← per-org monthly SMS cap columns + `sms_extension_requests`. (Superseded by the lighter tracking model in #35, but the columns are reused — run it or #35; both are idempotent.)
35. `supabase/migrations/sms_tracking.sql`           ← **RUN THIS** — light SMS usage tracking (`orgs.sms_sent_this_month/sms_period_start`). No per-org cap; the hard stop is a code constant backstop (5000). Heavy senders surface in /admin.
36. `supabase/migrations/accounts_flexible.sql`      ← **RUN THIS** — identifier-flexible supporter accounts: `users.claimed` + `users.created_via`, phone/email indexes. Invisible account auto-created on payment, claimed via OTP (phone OR email); history is phone/email-keyed across orgs.
37. `supabase/migrations/pool_supporters_rpc.sql`    ← **RUN THIS** — SECURITY DEFINER `pool_supporters(pool_id)` for the public "who's contributed" wall. Returns ONLY public-safe columns (name/message/amount/paid_at) for PAID, non-sample supporters; never phone/email. Fixes the wall showing "be the first" when RLS (correctly) hides the PII table from anon.
38. `supabase/migrations/fundraising_headline_split.sql` ← **RUN THIS** — adds `tailgate_pools.is_default_fund`, marks each org's General Fund pool, and corrects historical `orgs.fundraising_raised` by subtracting payments into NON-default fundraiser/donation pools. After this, only the default fund + Support donations (+ card/shop revenue) feed the top goal bar; every other pool keeps its own total only.

## New env vars (add to `.env.local`)

```
NEXT_PUBLIC_POSTHOG_KEY=     # posthog.com → Project Settings (analytics; no-ops if blank)
NEXT_PUBLIC_SENTRY_DSN=      # sentry.io → Project Settings (error tracking; no-ops if blank)
RESEND_FROM_EMAIL=onboarding@resend.dev   # change to noreply@tailgatepay.com after verifying the domain in Resend
```

`RESEND_API_KEY` should already be set (emails no-op without it).

```
NEXT_PUBLIC_FULLSTORY_ORG_ID=   # fullstory.com → Settings → General (session replay; no-ops if blank)
PEXELS_API_KEY=                 # pexels.com/api (free) — pool cover photo/video search; no-ops if blank
```

Branded preset covers: create a public Supabase Storage bucket **`pool-covers`**, upload the
~24 designs, and paste their public URLs into `lib/coverPresets.ts` (per pool type). Until then
the cover picker falls back to the built-in gradients.

### Security sprint env (set in Vercel)
```
CRON_SECRET=tailgate-reminders-2026          # already set — gates /api/reminders
NEXT_PUBLIC_APP_URL=https://tailgatepay.com  # used by server→server fetches (sms/email)
```
Rate limiting uses an in-memory store (rate-limiter-flexible) — per-instance, best-effort
on serverless. Move to Upstash/Redis before scaling to many instances.

### Session A env (set in Vercel when ready)
```
PRINTFUL_API_KEY=            # spirit shop — without it, products are generated locally (logo image only)
CARD_SERVICE_URL=https://tailgatecards.com   # discount-card bridge; mock stats returned if unset
CARD_SERVICE_SECRET=         # shared secret for the card-service webhook + API calls

# Apple Wallet tickets (when the Apple Developer account is ready):
APPLE_PASS_CERT_B64=         # base64 signer certificate
APPLE_PASS_KEY_B64=          # base64 signer key
APPLE_PASS_KEY_PASSPHRASE=
APPLE_WWDR_CERT_B64=         # base64 Apple WWDR cert
APPLE_TEAM_ID=               # Apple Developer Team ID
APPLE_PASS_TYPE_ID=pass.com.tailgatepay.ticket
```
The Apple Wallet route returns 503 `{ comingSoon: true }` until `APPLE_PASS_CERT_B64` is set.

## Watch items
- 5% platform fee is recorded in `platform_revenue` but only **collectable once Stripe Connect transfers are re-enabled** (charges still land on the platform account).
- Sentry has **no `withSentryConfig`/instrumentation** yet (run `npx @sentry/wizard@latest -i nextjs` to complete) — `captureError` no-ops until a DSN is set.
- OG `?d=` distributor variant isn't wired (client pages can't pass `searchParams` to `generateMetadata`); static per-page OG works.
- `referral_earnings` rows are created `pending`; there's no payout/settlement job yet.
