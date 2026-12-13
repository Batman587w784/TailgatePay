-- RLS hardening for donations PII, tickets, shop products/orders.
-- Run in the Supabase SQL editor (do NOT auto-run). Idempotent.
-- NOTE: this ENABLES RLS on these tables. Service-role API routes bypass RLS, so
-- writes (issuance, checkout, webhooks) keep working. Test the public shop, the
-- /tickets/[id] page (uses a service-role route), and dashboards after running.

-- ── Donations: lock down PII ──────────────────────────────────────
ALTER TABLE donations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public can view donations" ON donations;
DROP POLICY IF EXISTS "Anyone can view donations" ON donations;
DROP POLICY IF EXISTS "Org members can read org donations" ON donations;
DROP POLICY IF EXISTS "Donors read own donations" ON donations;

CREATE POLICY "Org members can read org donations"
ON donations FOR SELECT
USING (
  org_id IN (
    SELECT id FROM orgs WHERE owner_id = auth.uid()
    UNION
    SELECT org_id FROM org_members
    WHERE user_id = auth.uid() AND status = 'active'
  )
);

CREATE POLICY "Donors read own donations"
ON donations FOR SELECT
USING (donor_email = (SELECT email FROM users WHERE id = auth.uid()));

-- ── Tickets: org members read; public views go through the service-role API ──
ALTER TABLE tickets ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Org members can read tickets" ON tickets;
CREATE POLICY "Org members can read tickets"
ON tickets FOR SELECT
USING (
  org_id IN (
    SELECT id FROM orgs WHERE owner_id = auth.uid()
    UNION
    SELECT org_id FROM org_members WHERE user_id = auth.uid() AND status = 'active'
  )
);
-- /tickets/[id] reads via /api/tickets/[id] (service role), so no public policy is
-- needed. The unguessable qr_code_data stays private; tighten further in Phase 2.

-- ── Shop products: public reads active; org reads all (for the dashboard toggle) ──
ALTER TABLE shop_products ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public can read active shop products" ON shop_products;
DROP POLICY IF EXISTS "Org owners can read shop products" ON shop_products;
CREATE POLICY "Public can read active shop products"
ON shop_products FOR SELECT
USING (is_active = true);
CREATE POLICY "Org owners can read shop products"
ON shop_products FOR SELECT
USING (org_id IN (SELECT id FROM orgs WHERE owner_id = auth.uid()));

-- ── Shop orders: only the org owner can read ──
ALTER TABLE shop_orders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Org admins can read shop orders" ON shop_orders;
CREATE POLICY "Org admins can read shop orders"
ON shop_orders FOR SELECT
USING (org_id IN (SELECT id FROM orgs WHERE owner_id = auth.uid()));
