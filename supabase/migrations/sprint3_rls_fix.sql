-- IMPORTANT: Run this in Supabase SQL Editor
-- This fixes the gate screen always showing even for approved members
-- Also enables self-registration (pending inserts)
--
-- Notes on corrections vs. the original spec:
--   * Postgres has no "CREATE POLICY IF NOT EXISTS" — we use DROP ... IF EXISTS + CREATE.
--   * An org_members SELECT policy that subqueries org_members causes
--     "infinite recursion detected in policy". We route that check through a
--     SECURITY DEFINER helper (runs as definer, bypassing RLS on the inner read).

ALTER TABLE org_members ENABLE ROW LEVEL SECURITY;

-- Helper: org_ids the current user can administer (owner or active org_admin).
-- SECURITY DEFINER so the inner org_members read does NOT re-trigger RLS.
CREATE OR REPLACE FUNCTION public.user_admin_org_ids()
RETURNS SETOF uuid
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT id FROM orgs WHERE owner_id = auth.uid()
  UNION
  SELECT org_id FROM org_members
  WHERE user_id = auth.uid() AND role = 'org_admin' AND status = 'active'
$$;

-- Allow users to read their own org_members record
DROP POLICY IF EXISTS "Members can read own membership" ON org_members;
CREATE POLICY "Members can read own membership"
ON org_members FOR SELECT
USING (user_id = auth.uid());

-- Allow users to insert their own pending membership (self-register)
DROP POLICY IF EXISTS "Users can request membership" ON org_members;
CREATE POLICY "Users can request membership"
ON org_members FOR INSERT
WITH CHECK (user_id = auth.uid() AND status = 'pending');

-- Org admins and owners can read all members of their org
DROP POLICY IF EXISTS "Org admins can read all members" ON org_members;
CREATE POLICY "Org admins can read all members"
ON org_members FOR SELECT
USING (org_id IN (SELECT public.user_admin_org_ids()));

-- Owners and admins can update member status
DROP POLICY IF EXISTS "Owners can update member status" ON org_members;
CREATE POLICY "Owners can update member status"
ON org_members FOR UPDATE
USING (org_id IN (SELECT public.user_admin_org_ids()));
