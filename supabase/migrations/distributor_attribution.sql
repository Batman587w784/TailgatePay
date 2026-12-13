-- Attribute donations to the distributor whose link drove them (?d=token).
-- Run in the Supabase SQL editor (do not auto-run).

ALTER TABLE donations ADD COLUMN IF NOT EXISTS distributor_token TEXT;
CREATE INDEX IF NOT EXISTS donations_distributor_token_idx ON donations (distributor_token);
