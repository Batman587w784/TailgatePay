-- pool_supporters_rpc.sql
-- Public "who's contributed" wall read path.
--
-- pool_contributors has RLS that (correctly) hides its PII — name/phone/email — from
-- anonymous readers. But the public pay page needs a social-proof list of PAID supporters.
-- This SECURITY DEFINER function is the ONLY thing anon can read: it returns just the
-- public-safe columns (display name, optional supporter message, amount, paid_at) for a
-- pool's PAID, NON-SAMPLE supporters. It NEVER returns phone or email, and sample seed
-- rows are excluded from the count/list. Mirrors the SECURITY DEFINER pattern already used
-- in budget_accounts_rls_fix.sql. Idempotent.
--
-- `status` is returned as a literal 'paid' so existing client render logic (which filters
-- on status === 'paid') keeps working unchanged.

CREATE OR REPLACE FUNCTION public.pool_supporters(p_pool_id uuid)
RETURNS TABLE (
  id          uuid,
  name        text,
  status      text,
  message     text,
  amount_paid numeric,
  paid_at     timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id, name, 'paid'::text AS status, message, amount_paid::numeric, paid_at
  FROM public.pool_contributors
  WHERE pool_id = p_pool_id
    AND status = 'paid'
    AND is_sample = false
  ORDER BY paid_at DESC NULLS LAST
$$;

-- Anon (public visitors) + logged-in users may call it; the function body is all they see.
GRANT EXECUTE ON FUNCTION public.pool_supporters(uuid) TO anon, authenticated;
