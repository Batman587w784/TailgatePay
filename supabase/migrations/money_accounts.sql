-- Money management: pools pay out to a budget (money) account; ledger of allocations.
-- Run in the Supabase SQL editor (do not auto-run).

-- Which budget account a pool's collections are allocated to (virtual ledger).
ALTER TABLE tailgate_pools ADD COLUMN IF NOT EXISTS payout_account_id UUID REFERENCES budget_accounts(id);

-- Ledger of money movements (pool payments in, transfers between accounts, spend).
CREATE TABLE IF NOT EXISTS budget_transactions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id          UUID REFERENCES orgs(id) ON DELETE CASCADE,
  from_account_id UUID REFERENCES budget_accounts(id),
  to_account_id   UUID REFERENCES budget_accounts(id),
  amount          NUMERIC(10,2) NOT NULL,
  note            TEXT,
  ai_category     TEXT,
  source_type     TEXT,           -- 'pool' | 'transfer' | 'spend'
  source_id       UUID,
  created_by      UUID REFERENCES users(id),
  created_at      TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS budget_transactions_org_idx ON budget_transactions (org_id);
CREATE INDEX IF NOT EXISTS budget_transactions_created_idx ON budget_transactions (created_at DESC);

-- RLS: org owners read their own ledger; service role writes (webhook/contribute).
ALTER TABLE budget_transactions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "org owners read budget transactions" ON budget_transactions;
CREATE POLICY "org owners read budget transactions"
  ON budget_transactions FOR SELECT
  USING (org_id IN (SELECT id FROM orgs WHERE owner_id = auth.uid()));

DROP POLICY IF EXISTS "org owners write budget transactions" ON budget_transactions;
CREATE POLICY "org owners write budget transactions"
  ON budget_transactions FOR INSERT
  WITH CHECK (org_id IN (SELECT id FROM orgs WHERE owner_id = auth.uid()));
