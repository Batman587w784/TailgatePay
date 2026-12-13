-- Donations table - backs the GoFundMe-style /donate/[slug] flow.
-- Run this in the Supabase SQL editor before the donate page will fully work.
-- Principal (amount/net_to_org) goes to the org; tip_amount is Tailgate's platform revenue.

CREATE TABLE IF NOT EXISTS donations (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id                   UUID REFERENCES orgs(id) ON DELETE CASCADE,
  donor_name               TEXT,
  donor_email              TEXT,
  amount                   NUMERIC(10,2) NOT NULL,        -- principal the donor gave to the org
  tip_amount               NUMERIC(10,2) DEFAULT 0,       -- optional tip to Tailgate
  net_to_org               NUMERIC(10,2),                 -- amount the org receives (= principal)
  anonymous                BOOLEAN DEFAULT false,         -- hide donor name on the fundraiser
  ref_donor                TEXT,                          -- ?ref= attribution (who shared the link)
  stripe_payment_intent_id TEXT UNIQUE,                   -- idempotency key
  status                   TEXT DEFAULT 'paid',
  created_at               TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS donations_org_id_idx     ON donations (org_id);
CREATE INDEX IF NOT EXISTS donations_created_at_idx ON donations (created_at DESC);

-- RLS: donations are publicly readable for the donor wall; only the service role writes.
ALTER TABLE donations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "donations are publicly readable" ON donations;
CREATE POLICY "donations are publicly readable"
  ON donations FOR SELECT
  USING (true);
