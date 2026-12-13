-- Sprint 3: 5% platform fee tracking + cash payments.
-- Run in the Supabase SQL editor (do not auto-run).

ALTER TABLE tailgate_pools ADD COLUMN IF NOT EXISTS accept_cash BOOLEAN DEFAULT false;
ALTER TABLE tailgate_pools ADD COLUMN IF NOT EXISTS platform_fee_pct NUMERIC(5,2) DEFAULT 5.00;

-- Track how each contribution was paid (card / us_bank_account / cash).
ALTER TABLE pool_contributors ADD COLUMN IF NOT EXISTS payment_method TEXT;

CREATE TABLE IF NOT EXISTS platform_revenue (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id             UUID REFERENCES orgs(id),
  pool_id            UUID,
  payment_intent_id  TEXT UNIQUE,
  gross_amount_cents INT,
  platform_fee_cents INT,
  stripe_fee_cents   INT,
  net_to_org_cents   INT,
  transaction_type   TEXT DEFAULT 'pool',
  created_at         TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS platform_revenue_org_idx ON platform_revenue (org_id);
