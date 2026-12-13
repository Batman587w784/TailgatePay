-- Spirit shop waitlist. Run in the Supabase SQL editor (do not auto-run).

CREATE TABLE IF NOT EXISTS shop_waitlist (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID REFERENCES orgs(id),
  email TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(org_id, email)
);
