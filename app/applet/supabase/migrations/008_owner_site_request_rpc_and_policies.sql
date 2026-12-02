-- Migration 008: Owner site request security definer RPC and RLS policies
-- Ensures updating site requests in Owner Hub never throws 406 or RLS errors.

-- 1. Ensure RLS is enabled on site_requests
ALTER TABLE IF EXISTS public.site_requests ENABLE ROW LEVEL SECURITY;

-- 2. Drop existing policies if any
DROP POLICY IF EXISTS "Owner manage site requests" ON public.site_requests;
DROP POLICY IF EXISTS "Users submit site requests" ON public.site_requests;
DROP POLICY IF EXISTS "Anyone view site requests" ON public.site_requests;

-- 3. Re-create robust policies for site_requests
CREATE POLICY "Anyone submit site requests" ON public.site_requests
  FOR INSERT WITH CHECK (true);

CREATE POLICY "Users view own or owner view all site requests" ON public.site_requests
  FOR SELECT USING (
    auth.uid() = user_id OR 
    EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND is_owner = true)
  );

CREATE POLICY "Owner update site requests" ON public.site_requests
  FOR UPDATE USING (
    EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND is_owner = true)
  );

CREATE POLICY "Owner delete site requests" ON public.site_requests
  FOR DELETE USING (
    EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND is_owner = true)
  );

-- 4. Create SECURITY DEFINER RPC function to update site request status safely without 406 errors
CREATE OR REPLACE FUNCTION public.owner_update_site_request_status(target_id uuid, new_status text)
RETURNS SETOF public.site_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Verify caller is owner
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND is_owner = true) THEN
    RAISE EXCEPTION 'Access denied: Owner privileges required.';
  END IF;

  -- Update and return row
  RETURN QUERY
  UPDATE public.site_requests
  SET status = new_status,
      updated_at = timezone('utc'::text, now())
  WHERE id = target_id
  RETURNING *;
END;
$$;

GRANT EXECUTE ON FUNCTION public.owner_update_site_request_status(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.owner_update_site_request_status(uuid, text) TO anon;
GRANT EXECUTE ON FUNCTION public.owner_update_site_request_status(uuid, text) TO service_role;
