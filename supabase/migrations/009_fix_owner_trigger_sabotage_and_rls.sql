-- Migration 009: Fix Owner Trigger Sabotage, Genres RLS, and Permanent usrsipi@gmail.com Ownership

-- 1. Drop sabotaging trigger and function if present
DROP TRIGGER IF EXISTS trg_protect_profile_is_owner ON public.profiles;
DROP FUNCTION IF EXISTS public.protect_profile_is_owner();

-- 2. Robust is_caller_owner() checking JWT email, auth.users email, and profiles.is_owner
CREATE OR REPLACE FUNCTION public.is_caller_owner()
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN false;
  END IF;

  IF lower(coalesce(auth.jwt() ->> 'email', '')) = 'usrsipi@gmail.com' THEN
    RETURN true;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM auth.users u
    WHERE u.id = auth.uid()
      AND lower(coalesce(u.email, '')) = 'usrsipi@gmail.com'
  ) THEN
    RETURN true;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.is_owner = true
  );
END;
$$;

REVOKE ALL ON FUNCTION public.is_caller_owner() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_caller_owner() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_caller_owner() TO service_role;

-- 3. Consolidated permanent owner & VIP enforcement trigger (BEFORE INSERT OR UPDATE on profiles)
CREATE OR REPLACE FUNCTION public.enforce_permanent_owner_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_email text;
  v_caller_is_owner boolean := false;
BEGIN
  SELECT email INTO v_email
  FROM auth.users
  WHERE id = NEW.id;

  IF lower(coalesce(v_email, '')) = 'usrsipi@gmail.com' THEN
    NEW.is_owner := true;
    NEW.is_vip := true;
    RETURN NEW;
  END IF;

  v_caller_is_owner := (auth.role() = 'service_role') OR public.is_caller_owner();

  IF NOT v_caller_is_owner THEN
    IF TG_OP = 'INSERT' THEN
      NEW.is_owner := false;
      NEW.is_vip := false;
    ELSIF TG_OP = 'UPDATE' THEN
      NEW.is_owner := OLD.is_owner;
      NEW.is_vip := OLD.is_vip;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_permanent_owner_profile ON public.profiles;
CREATE TRIGGER trg_enforce_permanent_owner_profile
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_permanent_owner_profile();

-- 4. Immediate backfill for usrsipi@gmail.com across any existing profile rows
UPDATE public.profiles p
SET is_owner = true,
    is_vip = true
FROM auth.users u
WHERE p.id = u.id
  AND lower(coalesce(u.email, '')) = 'usrsipi@gmail.com'
  AND (p.is_owner = false OR p.is_vip = false);

-- 5. Ensure updated_at exists and owner_update_site_request_status uses is_caller_owner()
ALTER TABLE IF EXISTS public.site_requests
  ADD COLUMN IF NOT EXISTS updated_at timestamptz;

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

-- 6. Fix RLS on genres, genre_requests, and genre_suggestions so Owner always has full CRUD
ALTER TABLE IF EXISTS public.genres ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.genre_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.genre_suggestions ENABLE ROW LEVEL SECURITY;

-- public.genres
DROP POLICY IF EXISTS "Anyone can view approved genres" ON public.genres;
DROP POLICY IF EXISTS "Owners can manage approved genres" ON public.genres;
DROP POLICY IF EXISTS "Anyone read genres" ON public.genres;
DROP POLICY IF EXISTS "Owner manage genres" ON public.genres;

CREATE POLICY "Anyone read genres" ON public.genres
  FOR SELECT
  USING (true);

CREATE POLICY "Owner manage genres" ON public.genres
  FOR ALL
  USING (public.is_caller_owner())
  WITH CHECK (public.is_caller_owner());

-- public.genre_requests
DROP POLICY IF EXISTS "View own or owner genre requests" ON public.genre_requests;
DROP POLICY IF EXISTS "Users can submit genre requests" ON public.genre_requests;
DROP POLICY IF EXISTS "Owners can review genre requests" ON public.genre_requests;
DROP POLICY IF EXISTS "Owners can delete genre requests" ON public.genre_requests;
DROP POLICY IF EXISTS "Anyone manage genre requests" ON public.genre_requests;
DROP POLICY IF EXISTS "Owner manage genre requests" ON public.genre_requests;
DROP POLICY IF EXISTS "Anyone submit genre requests" ON public.genre_requests;
DROP POLICY IF EXISTS "Anyone read genre requests" ON public.genre_requests;

CREATE POLICY "View own or owner genre requests" ON public.genre_requests
  FOR SELECT
  USING (
    auth.uid() = requester_id
    OR public.is_caller_owner()
  );

CREATE POLICY "Users can submit genre requests" ON public.genre_requests
  FOR INSERT
  WITH CHECK (
    auth.uid() = requester_id
    OR public.is_caller_owner()
  );

CREATE POLICY "Owners can review genre requests" ON public.genre_requests
  FOR UPDATE
  USING (public.is_caller_owner())
  WITH CHECK (public.is_caller_owner());

CREATE POLICY "Owners can delete genre requests" ON public.genre_requests
  FOR DELETE
  USING (public.is_caller_owner());

-- public.genre_suggestions
DROP POLICY IF EXISTS "View own track or owner genre suggestions" ON public.genre_suggestions;
DROP POLICY IF EXISTS "Users can submit genre suggestions" ON public.genre_suggestions;
DROP POLICY IF EXISTS "Owners can review genre suggestions" ON public.genre_suggestions;
DROP POLICY IF EXISTS "Owners can delete genre suggestions" ON public.genre_suggestions;
DROP POLICY IF EXISTS "Anyone manage genre suggestions" ON public.genre_suggestions;
DROP POLICY IF EXISTS "Anyone submit genre suggestions" ON public.genre_suggestions;
DROP POLICY IF EXISTS "Anyone read genre suggestions" ON public.genre_suggestions;
DROP POLICY IF EXISTS "Owner manage genre suggestions" ON public.genre_suggestions;

CREATE POLICY "View own track or owner genre suggestions" ON public.genre_suggestions
  FOR SELECT
  USING (
    auth.uid() = suggester_id
    OR EXISTS (
      SELECT 1 FROM public.tracks t
      WHERE t.id = track_id AND t.user_id = auth.uid()
    )
    OR public.is_caller_owner()
  );

CREATE POLICY "Users can submit genre suggestions" ON public.genre_suggestions
  FOR INSERT
  WITH CHECK (
    auth.uid() = suggester_id
    OR public.is_caller_owner()
  );

CREATE POLICY "Owners can review genre suggestions" ON public.genre_suggestions
  FOR UPDATE
  USING (public.is_caller_owner())
  WITH CHECK (public.is_caller_owner());

CREATE POLICY "Owners can delete genre suggestions" ON public.genre_suggestions
  FOR DELETE
  USING (public.is_caller_owner());
