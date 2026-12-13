# CLAUDE.md — Tailgate Systems
# Single source of truth for Claude Code. Read ENTIRELY before touching files.
# Synced: PRD FINAL v2.0 — June 2026 · Branch: master
# Companion docs in repo: tailgate_PRD_FINAL.md, tailgate_EXECUTION_FINAL.md

## WHO / WHERE
Sean H., solo founder. Repo: C:\Users\seanh\tailgatepay
Live: tailgatepay.com · Local: localhost:3001 (NOT 3000)

## THE PRODUCT
Tailgate = money management + fundraising for community orgs (youth sports, 
Greek life, schools, booster clubs, nonprofits). Free to get started.
Three public tabs: Pay | Support | Shop. Support is DEFAULT (center).
- /[slug]/pay → 4 pool types (collection, fundraiser, event, concession)
- /[slug]/support → BEING REBUILT to card-as-hero (donation secondary)
- /[slug]/shop → discount card section + spirit shop (tabled)

## STACK
Next.js 16 (App Router, TS), Supabase (Postgres+RLS+Storage), Stripe Connect 
Express, Twilio (SMS/OTP), Resend (email), Printful (shop-tabled), Vercel, 
Tailwind, DM Sans. Port 3001.

## ACCOUNT MODEL (phone-primary)
Phone primary identifier, email optional secondary. Auto-create INVISIBLE 
account on first payment. Claim later via OTP to whichever identifier on file.
Receipts: SMS primary, email if given.

## DESIGN — NEVER DEVIATE
Navy #0D1F6E (headings/primary/buttons), Royal #2B5CE6 (CTA/links/bars), 
White surfaces, Light Gray #F0F2F7 bg, Dark BG #0A0F1E / Surface #111827, 
Green #059669 paid, Amber #B45309 partial/cash, Red #DC2626 unpaid.
DM Sans. Radius 10px buttons / 12px cards / 6px badges.
No surface gradients. No shadow heavier than rgba(0,0,0,0.06).
NO EMOJIS ANYWHERE — Tabler outline SVG icons only (badges too).
Framer Motion. Skeleton loaders. Confetti on payment success.

## CRITICAL RULES — NEVER BREAK
1. FREE TO GET STARTED — never show platform fee to payers.
2. POOLS ARE $0 PLATFORM FEE — pure pass-through. (Reverted from old 5%.)
   Payer sees only: amount + "Card processing fee" (Stripe) + total.
3. Goal bar ALWAYS visible — auto smart-default by org type, never "set goal first".
4. Feature toggles ONE-WAY — confirm modal, no off switch.
5. Next.js async params: const { slug } = await params
6. PowerShell breaks Stripe CLI (use CMD) and && (use separate lines).
7. No dummy data — real Supabase queries.
8. tsc --noEmit clean before every commit.
9. Port 3001.
10. Dashboard = laptop-first. Public /pay = mobile-first. State in layout prompts.

## SUPPORT PAGE = CARD-AS-HERO (supersedes old "don't touch" rule)
Being rebuilt: discount card is the hero CTA (quantity selectable), donation 
demoted to quieter secondary + attribution nudge. Goal thermometer + 
card-driven leaderboard module on top. Org logo as banner.

## MEMBERS = DISTRIBUTORS
Every approved member gets a distributor_link_token. No separate role.
Share: tailgatepay.com/[slug]/support?d=[token]. Leaderboard appears after 
first card sale. Roles: org_admin | member | pending | removed.

## AUTO GOALS (smart defaults)
greek $5k, sports $3k, school $5k, nonprofit $10k, default $2.5k.
Always visible, adjustable, never required. No $1000 threshold.

## DEFAULT GENERAL FUND POOL (auto-created on signup)
Real working fundraiser pool, accepts donations immediately. Cover = org logo 
or "Let's get started" GIF. One greyed "Sample Supporter · example" row that 
removes on first real payment, never counts toward totals. Editable/deletable; 
don't recreate if deleted.

## CARDS (tailgatecards.com) — SEPARATE, MANUAL NOW, MORE LATER
Separate NFC platform (contractor). Manual: superadmin pastes org buy link → 
auto-QR on public page. App-layer edits only on that repo; confirm git remote 
first. Wallet-pass binding + merchant-confirm-button + report button = 
documented in PRD, build LATER (needs Apple certs). NOT in current sprint.

## CARD UPSELL ON EVERY SUCCESS SCREEN
After any successful payment: show "[Org] Discount Card — $25/yr · org earns 
$12.50" + [Get your card →] → /[slug]/support. Skip only if active card exists.

## WHAT'S BUILT
Phone OTP, onboarding, dashboard (real data, dark mode, logo upload, profile 
completion), pool creation/list/detail, 4 pool-type foundation, inline 
bottom-sheet checkout, confetti, donations + monthly recurring (Support — 
being rebuilt to card-hero), ShareModal, PublicGoalBar/Nav/Header, budget 
sub-accounts, fundraising toggles, members + invites, settings + Stripe 
Connect, supporter OTP login + dashboard, superadmin /admin (WORKING), 
Stripe webhook, SMS/reminders/GIF proxy, referrals, text blast, OG images, 
security suite, PWA, simple discount cards (manual+QR), Switch-style mobile, 
supporter list, self-register + role routing.

## CURRENT SPRINT — Phase 1 Tailgate Pay (run order)
1.8 finish pools → 1.3 default pool+goals+logo → 1.4 Support card-hero → 
1.9 mobile polish → 1.1 auto-nudge → 1.2 blast → 1.6 share → 1.7 accounts.
Full prompts in tailgate_EXECUTION_FINAL.md.

## MONETIZATION
Pools $0 · Donations 16.5% tip · Monthly 5% · Cards $12.50/card (50/50 of $25) 
· Shop 20-30% (tabled) · Instant payout 0.5% spread · Event/Concession 5% (P3) 
· Director $99-199/mo (P3). Referral: 20% of referred org's shop/card margin, 
60 days, up to $5000 (NOT donations).

## MIGRATIONS TO TRACK (run in Supabase SQL Editor, add as written)
Keep a MIGRATIONS_TODO.md. Recent: card_simple, checkout/supporter, plus 
upcoming: pool_types_overhaul, is_sample on contributors, default_pool flag, 
accounts_flexible, auto-goals.

## STRIPE TEST
4242…=success, 4000…0002=decline, 4000…3155=3DS. Connect: acct_1Te5agBPTjlMdhAe.

## COMMANDS
npm run dev · npx tsc --noEmit (before commit) · 
git add -A && git commit -m "..." && git push · 
stripe listen --forward-to localhost:3001/api/webhooks/stripe (CMD only)

## PROMPT DISCIPLINE
One logical change per session. Commit after each. Full replacement files, 
not diffs. Broken → git checkout -- . and retry.