-- pool_supporter_messages.sql
-- Lets supporters leave a short public comment when they pay (fundraiser pools show
-- a supporters wall with these messages). Idempotent.

ALTER TABLE pool_contributors
  ADD COLUMN IF NOT EXISTS message TEXT;
