-- sms_tracking.sql
-- Light SMS usage tracking + a single high runaway backstop (NOT a per-org cap).
-- We only track how many texts each org sends per month so heavy senders surface in
-- /admin; the hard stop is a constant (SMS_MONTHLY_BACKSTOP = 5000 in lib/smsLimit.ts),
-- not a per-org column. Idempotent — these columns may already exist from sms_limits.sql.

ALTER TABLE orgs ADD COLUMN IF NOT EXISTS sms_sent_this_month INT  DEFAULT 0;
ALTER TABLE orgs ADD COLUMN IF NOT EXISTS sms_period_start    DATE DEFAULT date_trunc('month', now());

-- Note: the backstop is a code constant (5000), so there is no per-org cap column to add.
