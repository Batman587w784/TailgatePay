-- budget_accounts_rls.sql
-- Fix: creating a budget failed with "new row violates row-level security policy
-- for table budget_accounts" because RLS was enabled with no policy permitting the
-- org owner to insert. This grants owners full access, and assigned admins read access.
-- Idempotent.

ALTER TABLE budget_accounts ENABLE ROW LEVEL SECURITY;

-- Owner: full read/write on their org's budget accounts.
DROP POLICY IF EXISTS "org owners manage budget accounts" ON budget_accounts;
CREATE POLICY "org owners manage budget accounts"
  ON budget_accounts FOR ALL
  USING      (org_id IN (SELECT id FROM orgs WHERE owner_id = auth.uid()))
  WITH CHECK (org_id IN (SELECT id FROM orgs WHERE owner_id = auth.uid()));

-- Assigned admins (specific budgets) + org-wide admins: read access.
DROP POLICY IF EXISTS "budget admins read accounts" ON budget_accounts;
CREATE POLICY "budget admins read accounts"
  ON budget_accounts FOR SELECT
  USING (
    id IN (
      SELECT baa.account_id FROM budget_account_admins baa
      JOIN org_members om ON om.id = baa.member_id
      WHERE om.user_id = auth.uid()
    )
    OR org_id IN (
      SELECT org_id FROM org_members
      WHERE user_id = auth.uid() AND status = 'active' AND all_budgets = true
    )
  );
