-- Event ticket pools. Run in the Supabase SQL editor (do not auto-run).

-- Ticket-specific fields on tailgate_pools (additive — existing pools unaffected)
ALTER TABLE tailgate_pools
ADD COLUMN IF NOT EXISTS ticket_capacity INT,
ADD COLUMN IF NOT EXISTS tickets_sold INT DEFAULT 0,
ADD COLUMN IF NOT EXISTS event_date TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS event_location TEXT,
ADD COLUMN IF NOT EXISTS ticket_types JSONB DEFAULT '[]'::jsonb;
-- ticket_types format: [{ name: 'General', price: 25, capacity: 100, sold: 0 }]

-- Individual tickets issued
CREATE TABLE IF NOT EXISTS tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pool_id UUID REFERENCES tailgate_pools(id) ON DELETE CASCADE,
  org_id UUID REFERENCES orgs(id),
  contributor_id UUID REFERENCES pool_contributors(id),
  ticket_number TEXT NOT NULL,       -- e.g. "TG-2026-0001"
  ticket_type TEXT DEFAULT 'General',
  holder_name TEXT,
  holder_email TEXT,
  holder_phone TEXT,
  qr_code_data TEXT,                  -- unique string for QR scanning at door
  status TEXT DEFAULT 'valid',        -- valid | used | refunded
  checked_in_at TIMESTAMPTZ,
  stripe_payment_intent_id TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(pool_id, ticket_number)
);

CREATE INDEX IF NOT EXISTS tickets_pool_idx ON tickets (pool_id);
CREATE INDEX IF NOT EXISTS tickets_qr_idx ON tickets (qr_code_data);
