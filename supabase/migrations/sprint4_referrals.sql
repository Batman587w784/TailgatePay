-- Sprint 4: referral engine. Run in the Supabase SQL editor (do not auto-run).

ALTER TABLE orgs ADD COLUMN IF NOT EXISTS referral_token TEXT UNIQUE;
ALTER TABLE orgs ADD COLUMN IF NOT EXISTS referred_by_org_id UUID REFERENCES orgs(id);
ALTER TABLE orgs ADD COLUMN IF NOT EXISTS tier TEXT DEFAULT 'starter';

CREATE TABLE IF NOT EXISTS referral_earnings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  referring_org_id UUID REFERENCES orgs(id),
  referred_org_id UUID REFERENCES orgs(id),
  card_id UUID,
  amount NUMERIC(10,2) DEFAULT 5.00,
  status TEXT DEFAULT 'pending',
  window_start TIMESTAMPTZ,
  window_end TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS referral_earnings_referring_idx ON referral_earnings (referring_org_id);
CREATE INDEX IF NOT EXISTS orgs_referred_by_idx ON orgs (referred_by_org_id);

-- Backfill referral tokens for existing orgs
UPDATE orgs
SET referral_token = substr(md5(random()::text || id::text), 1, 8)
WHERE referral_token IS NULL;
