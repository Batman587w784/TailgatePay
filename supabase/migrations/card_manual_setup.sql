-- Manual discount-card setup. Run in the Supabase SQL editor (do not auto-run).

ALTER TABLE orgs ADD COLUMN IF NOT EXISTS card_buy_slug TEXT;
ALTER TABLE orgs ADD COLUMN IF NOT EXISTS card_status TEXT DEFAULT 'none';
ALTER TABLE orgs ADD COLUMN IF NOT EXISTS card_request_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS card_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID REFERENCES orgs(id),
  org_name TEXT,
  contact_email TEXT,
  contact_phone TEXT,
  area TEXT,
  status TEXT DEFAULT 'new',
  created_at TIMESTAMPTZ DEFAULT now()
);
