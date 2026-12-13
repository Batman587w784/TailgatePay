-- Assign org members as admins of specific budgets (money accounts).
-- Run in the Supabase SQL editor (do not auto-run).
-- (Enforcement: admins logging in with scoped access ships with the roles system.)

CREATE TABLE IF NOT EXISTS budget_account_admins (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID REFERENCES budget_accounts(id) ON DELETE CASCADE,
  member_id  UUID REFERENCES org_members(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE (account_id, member_id)
);

CREATE INDEX IF NOT EXISTS budget_account_admins_account_idx ON budget_account_admins (account_id);

ALTER TABLE budget_account_admins ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "owners manage account admins" ON budget_account_admins;
CREATE POLICY "owners manage account admins"
  ON budget_account_admins FOR ALL
  USING      (account_id IN (SELECT ba.id FROM budget_accounts ba JOIN orgs o ON o.id = ba.org_id WHERE o.owner_id = auth.uid()))
  WITH CHECK (account_id IN (SELECT ba.id FROM budget_accounts ba JOIN orgs o ON o.id = ba.org_id WHERE o.owner_id = auth.uid()));
