# Deploy Checklist

## Before deploying to production

### 1. Stripe Connect
- [ ] Activate test Connect account at dashboard.stripe.com/test/connect/accounts
- [ ] Complete test onboarding for acct_1Te5agBPTjlMdhAe
- [ ] Re-enable transfer_data in app/api/stripe/checkout/route.ts (TODO marked there)
- [ ] Test end-to-end: payment → money in org account (not platform account)

### 2. Supabase
- [ ] Run all migrations (see MIGRATIONS_TODO.md)
- [ ] Verify org-assets storage bucket exists and is public
- [ ] Verify RLS policies on donations table (PII exposure fix — fix_donations_rls.sql)

### 3. Environment variables in Vercel dashboard
Add ALL of these to Vercel → your project → Settings → Environment Variables:
- NEXT_PUBLIC_SUPABASE_URL
- NEXT_PUBLIC_SUPABASE_ANON_KEY
- SUPABASE_SERVICE_ROLE_KEY
- STRIPE_SECRET_KEY (use live key for production)
- NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY (use live key)
- STRIPE_WEBHOOK_SECRET (get new one from Stripe dashboard for production URL)
- TWILIO_ACCOUNT_SID
- TWILIO_AUTH_TOKEN
- TWILIO_PHONE_NUMBER
- RESEND_API_KEY
- RESEND_FROM_EMAIL=noreply@tailgatepay.com (after domain verified)
- NEXT_PUBLIC_APP_URL=https://tailgatepay.com
- NEXT_PUBLIC_DOMAIN=tailgatepay.com
- NEXT_PUBLIC_POSTHOG_KEY
- NEXT_PUBLIC_SENTRY_DSN
- GIPHY_API_KEY
- CRON_SECRET=tailgate-reminders-2026
- PRINTFUL_API_KEY (when ready)

### 4. Domain setup
- [ ] In Vercel: Settings → Domains → Add tailgatepay.com
- [ ] Copy Vercel nameservers/DNS records
- [ ] In your domain registrar: update DNS to point to Vercel
- [ ] Wait 10-30 min for DNS propagation
- [ ] Verify HTTPS works at tailgatepay.com

### 5. Stripe webhook for production
- [ ] In Stripe dashboard: Webhooks → Add endpoint
- [ ] URL: https://tailgatepay.com/api/webhooks/stripe
- [ ] Events: payment_intent.succeeded, invoice.payment_succeeded, customer.subscription.deleted
- [ ] Copy new whsec_ → add to Vercel env vars as STRIPE_WEBHOOK_SECRET

### 6. Post-deploy smoke test
- [ ] tailgatepay.com loads
- [ ] /start onboarding completes
- [ ] Create a pool
- [ ] Make a payment with test card
- [ ] Webhook fires (check Stripe dashboard)
- [ ] Dark mode works
- [ ] Mobile layout on real phone
