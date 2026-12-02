-- Migration 008: Owner site request SECURITY DEFINER RPC and RLS policies
-- Fixes HTTP 406 / zero-row errors when marking site requests Reviewed or Resolved in Owner Hub.

-- 1. Ensure updated_at exists on site_requests before updating it
ALTER TABLE IF EXISTS public.site_requests
  ADD COLUMN IF NOT EXISTS updated_at timestamptz;

ALTER TABLE IF EXISTS public.site_requests ENABLE ROW LEVEL SECURITY;

-- 2. Drop legacy/overlapping policies cleanly
DROP POLICY IF EXISTS "Owner manage site requests" ON public.site_requests;
DROP POLICY IF EXISTS "Users submit site requests" ON public.site_requests;
DROP POLICY IF EXISTS "Anyone view site requests" ON public.site_requests;
DROP POLICY IF EXISTS "Anyone submit site requests" ON public.site_requests;
DROP POLICY IF EXISTS "Users view own or owner view all site requests" ON public.site_requests;
DROP POLICY IF EXISTS "Owner update site requests" ON public.site_requests;
DROP POLICY IF EXISTS "Owner delete site requests" ON public.site_requests;
DROP POLICY IF EXISTS "Submitter or owner can view site requests" ON public.site_requests;
DROP POLICY IF EXISTS "Non-banned users can submit site requests" ON public.site_requests;
DROP POLICY IF EXISTS "Owners can manage site requests" ON public.site_requests;
DROP POLICY IF EXISTS "Owners can delete site requests" ON public.site_requests;

-- 3. Recreate secure RLS policies for site_requests
CREATE POLICY "Submitter or owner can view site requests" ON public.site_requests
  FOR SELECT
  USING (
    auth.uid() = user_id
    OR public.is_caller_owner()
  );

CREATE POLICY "Non-banned users can submit site requests" ON public.site_requests
  FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND (NOT public.is_caller_banned() OR public.is_caller_owner())
  );

CREATE POLICY "Owners can manage site requests" ON public.site_requests
  FOR UPDATE
  USING (public.is_caller_owner())
  WITH CHECK (public.is_caller_owner());

CREATE POLICY "Owners can delete site requests" ON public.site_requests
  FOR DELETE
  USING (
    auth.uid() = user_id
    OR public.is_caller_owner()
  );

-- 4. SECURITY DEFINER RPC to update site_requests status cleanly without 406 errors
CREATE OR REPLACE FUNCTION public.owner_update_site_request_status(
  target_id uuid,
  new_status text
)
RETURNS SETOF public.site_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  IF NOT public.is_caller_owner() THEN
    RAISE EXCEPTION 'Access denied: Owner privileges required.'
      USING ERRCODE = '42501';
  END IF;

  IF new_status NOT IN ('pending', 'reviewed', 'resolved') THEN
    RAISE EXCEPTION 'Invalid status: %', new_status
      USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  UPDATE public.site_requests
  SET status = new_status,
      updated_at = timezone('utc'::text, now())
  WHERE id = target_id
  RETURNING *;
END;
$$;

REVOKE ALL ON FUNCTION public.owner_update_site_request_status(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.owner_update_site_request_status(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.owner_update_site_request_status(uuid, text) TO service_role;
