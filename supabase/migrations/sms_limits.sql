-- sms_limits.sql
-- Monthly SMS cap per org so a heavy org can't run up the Twilio bill. Both the
-- auto-nudge reminders AND manual blasts count against the cap (OTP auth texts do NOT).
-- Orgs can request an extension; superadmin approves in /admin. Idempotent.

ALTER TABLE orgs ADD COLUMN IF NOT EXISTS sms_monthly_cap     INT  DEFAULT 1000;
ALTER TABLE orgs ADD COLUMN IF NOT EXISTS sms_sent_this_month INT  DEFAULT 0;
ALTER TABLE orgs ADD COLUMN IF NOT EXISTS sms_period_start    DATE DEFAULT date_trunc('month', now());

CREATE TABLE IF NOT EXISTS sms_extension_requests (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id           UUID REFERENCES orgs(id),
  org_name         TEXT,
  current_cap      INT,
  requested_amount INT,
  reason           TEXT,
  status           TEXT DEFAULT 'pending',
  created_at       TIMESTAMPTZ DEFAULT now()
);
