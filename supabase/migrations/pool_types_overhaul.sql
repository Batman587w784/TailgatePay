-- Standardize pool types to the canonical set:
--   'collection' | 'fundraiser' | 'event' | 'concession'
-- Run in the Supabase SQL editor (do not auto-run).

UPDATE tailgate_pools SET type='collection'
  WHERE type IN ('registration','dues','travel','equipment','other');
UPDATE tailgate_pools SET type='fundraiser' WHERE type IN ('donation','fund','philanthropy');
UPDATE tailgate_pools SET type='event' WHERE type='ticket';

-- Concession menu storage. menu_items: [{ id, name, price, image_url?, available }]
ALTER TABLE tailgate_pools ADD COLUMN IF NOT EXISTS menu_items JSONB DEFAULT '[]';

-- Ensure type-specific columns exist (may already from prior sprints).
ALTER TABLE tailgate_pools ADD COLUMN IF NOT EXISTS amount_per_person NUMERIC;
ALTER TABLE tailgate_pools ADD COLUMN IF NOT EXISTS event_date TIMESTAMPTZ;
ALTER TABLE tailgate_pools ADD COLUMN IF NOT EXISTS event_location TEXT;
ALTER TABLE tailgate_pools ADD COLUMN IF NOT EXISTS ticket_types JSONB DEFAULT '[]';
ALTER TABLE tailgate_pools ADD COLUMN IF NOT EXISTS ticket_capacity INT;
ALTER TABLE tailgate_pools ADD COLUMN IF NOT EXISTS tickets_sold INT DEFAULT 0;
