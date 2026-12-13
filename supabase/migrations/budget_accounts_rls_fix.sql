-- budget_accounts_rls_fix.sql
-- Fix: "infinite recursion detected in policy for relation budget_accounts".
-- The admin-read policy queried budget_account_admins, whose own policy queries
-- budget_accounts → a cycle. Move the membership check into a SECURITY DEFINER
-- function (runs with definer rights, bypassing RLS) so the loop is broken.
-- Idempotent — safe to run even after the earlier budget_accounts_rls.sql.

CREATE OR REPLACE FUNCTION public.tg_can_read_budget(acct uuid, org uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT
    EXISTS (SELECT 1 FROM orgs WHERE id = org AND owner_id = auth.uid())
    OR EXISTS (
      SELECT 1 FROM budget_account_admins baa
      JOIN org_members om ON om.id = baa.member_id
      WHERE baa.account_id = acct AND om.user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM org_members
      WHERE org_id = org AND user_id = auth.uid() AND status = 'active' AND all_budgets = true
    );
$$;

ALTER TABLE budget_accounts ENABLE ROW LEVEL SECURITY;

-- Drop every prior variant so this is the single source of truth.
DROP POLICY IF EXISTS "org owners manage budget accounts" ON budget_accounts;
DROP POLICY IF EXISTS "budget admins read accounts" ON budget_accounts;
DROP POLICY IF EXISTS "owners manage budget accounts" ON budget_accounts;
DROP POLICY IF EXISTS "members read budget accounts" ON budget_accounts;

-- Owner: full read/write (uses only orgs — no recursion).
CREATE POLICY "owners manage budget accounts"
  ON budget_accounts FOR ALL
  USING      (org_id IN (SELECT id FROM orgs WHERE owner_id = auth.uid()))
  WITH CHECK (org_id IN (SELECT id FROM orgs WHERE owner_id = auth.uid()));

-- Assigned / org-wide admins: read access via the SECURITY DEFINER helper.
CREATE POLICY "members read budget accounts"
  ON budget_accounts FOR SELECT
  USING (public.tg_can_read_budget(id, org_id));
