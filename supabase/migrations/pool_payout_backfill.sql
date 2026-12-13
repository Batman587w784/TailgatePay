-- pool_payout_backfill.sql
-- Earlier UIs set budget_account_id, but money allocation reads payout_account_id.
-- Backfill so existing pool→budget assignments actually route money. Idempotent.

UPDATE tailgate_pools
SET payout_account_id = budget_account_id
WHERE budget_account_id IS NOT NULL
  AND payout_account_id IS DISTINCT FROM budget_account_id;
