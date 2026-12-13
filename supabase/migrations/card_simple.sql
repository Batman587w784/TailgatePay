-- Simple discount-card system: one buy-link per org, superadmin-controlled.
-- No distributors, no attribution. Run in the Supabase SQL editor (do not auto-run).
-- Idempotent — safe to re-run. Coexists with card_manual_setup.sql (legacy card_buy_slug).

ALTER TABLE orgs ADD COLUMN IF NOT EXISTS card_buy_link TEXT;
ALTER TABLE orgs ADD COLUMN IF NOT EXISTS card_status TEXT DEFAULT 'none';
-- card_status: 'none' | 'requested' | 'active'
ALTER TABLE orgs ADD COLUMN IF NOT EXISTS card_requested_at TIMESTAMPTZ;
ALTER TABLE orgs ADD COLUMN IF NOT EXISTS cards_sold INT DEFAULT 0;

CREATE TABLE IF NOT EXISTS card_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID REFERENCES orgs(id),
  org_name TEXT, contact_email TEXT, contact_phone TEXT,
  area TEXT, status TEXT DEFAULT 'new', created_at TIMESTAMPTZ DEFAULT now()
);
