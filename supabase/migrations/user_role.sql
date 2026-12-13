-- THE superadmin fix: add the platform role column the admin system depends on.
--
-- getSuperadminUser() / requireSuperadmin() (lib/auth/roles.ts) read users.role, and
-- /api/admin/* + the /admin layout gate on it. The column was never created, so every
-- "UPDATE users SET role='superadmin' WHERE email=..." failed with
--   ERROR: column "users.role" does not exist
-- and /admin always redirected to /dashboard. Run this in the Supabase SQL editor.

ALTER TABLE users ADD COLUMN IF NOT EXISTS role TEXT DEFAULT 'user';
-- Note: plain TEXT, no CHECK/enum — 'superadmin' is accepted with no constraint to alter.

-- Make the founder a superadmin. The app login is the phone-based account
-- (id 9ac71fc4…, phone 3048440010) whose profile carries this email — matches one row.
UPDATE users SET role = 'superadmin' WHERE email = 'seanhuffman30@gmail.com';

-- Fallback, set by profile id directly if the email lookup ever misses:
-- UPDATE users SET role = 'superadmin' WHERE id = '9ac71fc4-ebbe-4543-bb0d-9da9efd662d4';
