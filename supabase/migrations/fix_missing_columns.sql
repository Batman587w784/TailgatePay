-- Sprint 5 follow-up: ensure expected columns exist.
-- Run in the Supabase SQL editor (do not auto-run).

-- Donor wall privacy flag
ALTER TABLE donations
ADD COLUMN IF NOT EXISTS anonymous BOOLEAN DEFAULT false;

-- Tip as its own column
ALTER TABLE donations
ADD COLUMN IF NOT EXISTS tip_amount NUMERIC;

-- Distributor attribution on pool payments
ALTER TABLE pool_contributors
ADD COLUMN IF NOT EXISTS distributor_id UUID REFERENCES org_members(id);

-- Backfill tip_amount from existing data.
-- NOTE (correction vs spec): this codebase stores the org's net as `net_to_org`,
-- not `net_amount`, so the backfill uses net_to_org.
UPDATE donations
SET tip_amount = CASE
  WHEN net_to_org IS NOT NULL AND amount IS NOT NULL
  THEN amount - net_to_org
  ELSE 0
END
WHERE tip_amount IS NULL;
