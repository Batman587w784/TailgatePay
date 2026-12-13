-- Spirit shop orders. Run in the Supabase SQL editor.

CREATE TABLE IF NOT EXISTS shop_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID REFERENCES orgs(id) ON DELETE CASCADE,
  product_id UUID REFERENCES shop_products(id),
  buyer_name TEXT,
  buyer_email TEXT,
  quantity INT DEFAULT 1,
  amount NUMERIC NOT NULL DEFAULT 0,
  variant_name TEXT,
  shipping_address JSONB,
  org_cut NUMERIC,
  platform_cut NUMERIC,
  status TEXT DEFAULT 'paid',
  stripe_payment_intent_id TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Idempotent column adds for existing installs.
ALTER TABLE shop_orders ADD COLUMN IF NOT EXISTS variant_name TEXT;
ALTER TABLE shop_orders ADD COLUMN IF NOT EXISTS shipping_address JSONB;
ALTER TABLE shop_orders ADD COLUMN IF NOT EXISTS org_cut NUMERIC;
ALTER TABLE shop_orders ADD COLUMN IF NOT EXISTS platform_cut NUMERIC;

CREATE INDEX IF NOT EXISTS shop_orders_org_idx ON shop_orders (org_id);
