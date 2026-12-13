-- Sprint 5: prevent double-recording of pool payments.
-- Run in the Supabase SQL editor (do not auto-run).
--
-- NOTE (correction vs spec): Postgres does not support "ADD CONSTRAINT IF NOT EXISTS",
-- and a UNIQUE *constraint* cannot have a WHERE clause. A partial unique requires a
-- unique INDEX, which is what we use here. If this errors on creation, you have
-- existing duplicate stripe_payment_intent_id rows — dedupe them first, then re-run.

CREATE UNIQUE INDEX IF NOT EXISTS pool_contributors_payment_intent_unique
ON pool_contributors (stripe_payment_intent_id)
WHERE stripe_payment_intent_id IS NOT NULL;
