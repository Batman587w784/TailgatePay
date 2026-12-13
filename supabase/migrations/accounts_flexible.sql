-- accounts_flexible.sql
-- Identifier-flexible supporter accounts: PHONE primary, email optional secondary.
-- An invisible account is auto-created on first payment (claimed=false) and later
-- claimed via OTP to phone OR email. History is keyed by donor_phone / donor_email on
-- the donations + pool_contributors rows, so claiming a phone/email surfaces a person's
-- full cross-org history. Idempotent.

ALTER TABLE users ADD COLUMN IF NOT EXISTS claimed     BOOLEAN DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS created_via TEXT;   -- 'payment' | 'signup' | 'invite'

-- Phone is the primary lookup; email is the secondary lookup. Both nullable.
CREATE INDEX IF NOT EXISTS idx_users_phone ON users (phone);
CREATE INDEX IF NOT EXISTS idx_users_email ON users (email);

-- Everyone who already exists got here through the org-signup / auth flow, so they are
-- real, claimed accounts.
UPDATE users SET claimed = true        WHERE claimed IS NULL OR claimed = false;
UPDATE users SET created_via = 'signup' WHERE created_via IS NULL;
