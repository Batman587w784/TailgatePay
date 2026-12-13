-- "Organization Admin (all)" flag — an admin who can manage every budget account
-- (vs. an admin scoped to specific ones via budget_account_admins).
-- Run in the Supabase SQL editor.

ALTER TABLE org_members ADD COLUMN IF NOT EXISTS all_budgets BOOLEAN DEFAULT false;
