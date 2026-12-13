-- Optional association of a pool to a budget account (per-team money tracking).
-- Run in the Supabase SQL editor (do not auto-run).

ALTER TABLE tailgate_pools ADD COLUMN IF NOT EXISTS budget_account_id UUID REFERENCES budget_accounts(id);
CREATE INDEX IF NOT EXISTS tailgate_pools_budget_idx ON tailgate_pools (budget_account_id);
