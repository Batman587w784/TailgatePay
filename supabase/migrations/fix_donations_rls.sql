-- Sprint 5: lock down the donations table (it holds donor PII).
-- Run in the Supabase SQL editor (do not auto-run).

ALTER TABLE donations ENABLE ROW LEVEL SECURITY;

-- Remove any permissive public-read policy (names vary by how it was created).
DROP POLICY IF EXISTS "Public can view donations" ON donations;
DROP POLICY IF EXISTS "Anyone can view donations" ON donations;
DROP POLICY IF EXISTS "donations are viewable by everyone" ON donations;

-- Org owners + active members can read their org's donations.
DROP POLICY IF EXISTS "Org admins can read org donations" ON donations;
CREATE POLICY "Org admins can read org donations"
ON donations FOR SELECT
USING (
  org_id IN (
    SELECT id FROM orgs WHERE owner_id = auth.uid()
    UNION
    SELECT org_id FROM org_members
    WHERE user_id = auth.uid() AND status = 'active'
  )
);

-- Donors can read their own donations (matched by their account email).
DROP POLICY IF EXISTS "Donors can read own donations" ON donations;
CREATE POLICY "Donors can read own donations"
ON donations FOR SELECT
USING (donor_email = (SELECT email FROM users WHERE id = auth.uid()));

-- NOTE: the public donor wall should now read via a service-role route that
-- selects only non-PII columns (name, amount) — not the raw table.
