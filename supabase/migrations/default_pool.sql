-- default_pool.sql
-- Auto-created "General Fund" pool on org signup + the sample-supporter seed row.
--   • pool_contributors.is_sample  — marks the greyed "Sample Supporter · example"
--     seed row. It is NEVER counted toward collected_amount / fundraising_raised
--     (those columns are bumped only on real payments), and is deleted on the org's
--     first real payment anywhere.
--   • orgs.default_pool_created     — set true once the General Fund pool is created,
--     so a deleted default pool is NOT silently recreated on the next signup pass.
-- Idempotent: safe to re-run.

ALTER TABLE pool_contributors
  ADD COLUMN IF NOT EXISTS is_sample boolean NOT NULL DEFAULT false;

ALTER TABLE orgs
  ADD COLUMN IF NOT EXISTS default_pool_created boolean NOT NULL DEFAULT false;

-- Existing orgs predate the auto-pool — mark them done so we never retro-inject one.
UPDATE orgs SET default_pool_created = true WHERE default_pool_created = false;
