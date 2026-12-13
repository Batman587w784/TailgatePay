-- Recurring donations + donor accounts. Run in the Supabase SQL editor (do not auto-run).
-- Builds on 20260605_donations.sql.

-- Donation extras
ALTER TABLE donations ADD COLUMN IF NOT EXISTS note         TEXT;       -- optional donor message
ALTER TABLE donations ADD COLUMN IF NOT EXISTS donor_phone  TEXT;       -- for donor sign-in matching

-- Recurring linkage on the per-charge donation rows
ALTER TABLE donations ADD COLUMN IF NOT EXISTS is_recurring           BOOLEAN DEFAULT false;
ALTER TABLE donations ADD COLUMN IF NOT EXISTS stripe_subscription_id TEXT;
ALTER TABLE donations ADD COLUMN IF NOT EXISTS stripe_customer_id     TEXT;
ALTER TABLE donations ADD COLUMN IF NOT EXISTS cancel_token           TEXT UNIQUE;

CREATE INDEX IF NOT EXISTS donations_donor_phone_idx ON donations (donor_phone);
CREATE INDEX IF NOT EXISTS donations_subscription_idx ON donations (stripe_subscription_id);

-- Recurring donors (one row per active/cancelled subscription)
CREATE TABLE IF NOT EXISTS recurring_donors (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id                 UUID REFERENCES orgs(id) ON DELETE CASCADE,
  donor_name             TEXT NOT NULL,
  donor_email            TEXT NOT NULL,
  donor_phone            TEXT,
  stripe_customer_id     TEXT NOT NULL,
  stripe_subscription_id TEXT UNIQUE NOT NULL,
  amount_cents           INT NOT NULL,             -- principal per month
  tip_pct                NUMERIC(5,2) DEFAULT 5.00,
  tip_amount_cents       INT NOT NULL,
  total_amount_cents     INT NOT NULL,             -- principal + tip (what's charged)
  anonymous              BOOLEAN DEFAULT false,
  cancel_token           TEXT UNIQUE NOT NULL,      -- doubles as the donor's giving-page token
  status                 TEXT DEFAULT 'active',     -- active | cancelled | past_due
  total_given_cents      INT DEFAULT 0,             -- running total across billing cycles
  started_at             TIMESTAMPTZ DEFAULT now(),
  cancelled_at           TIMESTAMPTZ,
  next_billing_date      TIMESTAMPTZ,
  created_at             TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS recurring_donors_org_idx   ON recurring_donors (org_id);
CREATE INDEX IF NOT EXISTS recurring_donors_phone_idx ON recurring_donors (donor_phone);

-- RLS: recurring_donors holds PII + cancel tokens. Token/donor reads go through
-- service-role API routes. Org owners may read their own org's recurring donors
-- (powers the dashboard MRR tile).
ALTER TABLE recurring_donors ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "org owners read recurring donors" ON recurring_donors;
CREATE POLICY "org owners read recurring donors"
  ON recurring_donors FOR SELECT
  USING (org_id IN (SELECT id FROM orgs WHERE owner_id = auth.uid()));

-- NOTE: donations is publicly readable (donor wall) from the base migration. Now that it
-- carries donor_phone, consider restricting that SELECT policy to non-PII columns, or move
-- donor-wall reads behind a service-role route.
