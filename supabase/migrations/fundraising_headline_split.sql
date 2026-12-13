-- fundraising_headline_split.sql
-- Separate the org HEADLINE fundraising total (orgs.fundraising_raised → the top goal bar)
-- from per-pool collections.
--
-- The headline counts ONLY:
--   • the default "General Fund" / donations pool   (marked with is_default_fund below)
--   • Support-page donations — one-time + monthly    (donations table; unchanged in code)
--   • discount-card revenue, org's $12.50 net        (already credited by the card webhook)
--   • spirit-shop sales, org's ~20%                  (TODO: wired in code once tracked)
--
-- It must NOT count collection/dues pools, events/tickets, concessions, or any additional
-- fundraiser pool. Each pool still tracks its own collected_amount, progress bar, and
-- supporter list — those are untouched. Idempotent.

-- 1. Distinct marker for the auto-created default donations pool.
ALTER TABLE tailgate_pools
  ADD COLUMN IF NOT EXISTS is_default_fund boolean NOT NULL DEFAULT false;

-- 2. Backfill: mark each org's "General Fund" pool (oldest match wins if there are dupes).
UPDATE tailgate_pools t SET is_default_fund = true
WHERE t.is_default_fund = false
  AND t.id = (
    SELECT id FROM tailgate_pools
    WHERE org_id = t.org_id AND name ILIKE '%General Fund%'
    ORDER BY created_at ASC
    LIMIT 1
  );

-- 3. Correct historical headline totals. Previously EVERY fundraiser/donation pool was
--    mirrored into fundraising_raised; now only the default fund should be. Subtract exactly
--    the over-counted amount — paid, non-sample payments into NON-default fundraiser/donation
--    pools. Donations, the default fund, and card revenue are all preserved (not recomputed).
UPDATE orgs o
SET fundraising_raised = GREATEST(0, COALESCE(o.fundraising_raised, 0) - COALESCE(x.extra, 0))
FROM (
  SELECT tp.org_id, SUM(pc.amount_paid) AS extra
  FROM pool_contributors pc
  JOIN tailgate_pools tp ON tp.id = pc.pool_id
  WHERE tp.is_default_fund = false
    AND tp.type IN ('fundraiser', 'donation')
    AND pc.status = 'paid'
    AND pc.is_sample = false
  GROUP BY tp.org_id
) x
WHERE o.id = x.org_id;
