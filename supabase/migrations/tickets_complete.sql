-- Event tickets (idempotent — safe to re-run even if ticket_pools.sql #15 was applied).

CREATE TABLE IF NOT EXISTS tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pool_id UUID REFERENCES tailgate_pools(id) ON DELETE CASCADE,
  org_id UUID REFERENCES orgs(id),
  contributor_id UUID REFERENCES pool_contributors(id),
  ticket_number TEXT NOT NULL,
  ticket_type TEXT DEFAULT 'General Admission',
  holder_name TEXT,
  holder_email TEXT,
  holder_phone TEXT,
  qr_code_data TEXT,
  status TEXT DEFAULT 'valid',
  checked_in_at TIMESTAMPTZ,
  stripe_payment_intent_id TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(pool_id, ticket_number)
);

CREATE INDEX IF NOT EXISTS tickets_pool_idx ON tickets (pool_id);
CREATE INDEX IF NOT EXISTS tickets_qr_idx ON tickets (qr_code_data);

ALTER TABLE tailgate_pools ADD COLUMN IF NOT EXISTS ticket_capacity INT;
ALTER TABLE tailgate_pools ADD COLUMN IF NOT EXISTS tickets_sold INT DEFAULT 0;
ALTER TABLE tailgate_pools ADD COLUMN IF NOT EXISTS event_date TIMESTAMPTZ;
ALTER TABLE tailgate_pools ADD COLUMN IF NOT EXISTS event_location TEXT;
ALTER TABLE tailgate_pools ADD COLUMN IF NOT EXISTS ticket_types JSONB DEFAULT '[]';
