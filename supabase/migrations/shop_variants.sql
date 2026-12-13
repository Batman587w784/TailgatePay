-- Real Printful sync variants for spirit shop products. Run in the Supabase SQL editor.

ALTER TABLE shop_products ADD COLUMN IF NOT EXISTS variants JSONB DEFAULT '[]';
ALTER TABLE shop_products ADD COLUMN IF NOT EXISTS printful_sync_product_id TEXT;

-- Track the real Printful order created on purchase.
ALTER TABLE shop_orders ADD COLUMN IF NOT EXISTS printful_order_id TEXT;
