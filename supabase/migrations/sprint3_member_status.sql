-- Sprint 3: member self-registration + approval status.
-- Run in the Supabase SQL editor (do not auto-run).

ALTER TABLE org_members ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'active';
ALTER TABLE org_members ADD COLUMN IF NOT EXISTS join_reason TEXT;
ALTER TABLE org_members ADD COLUMN IF NOT EXISTS requested_at TIMESTAMPTZ;

-- Existing rows predate the status column: treat them as active.
UPDATE org_members SET status = 'active' WHERE status IS NULL;

-- Every active member is also a distributor: backfill a share token where missing.
UPDATE org_members
SET distributor_link_token = substr(md5(random()::text || id::text), 1, 16)
WHERE status = 'active' AND (distributor_link_token IS NULL OR distributor_link_token = '');

CREATE INDEX IF NOT EXISTS org_members_status_idx ON org_members (org_id, status);
CREATE INDEX IF NOT EXISTS org_members_user_idx   ON org_members (user_id);
