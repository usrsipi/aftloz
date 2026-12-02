-- AFTLOZ Incremental Migration 006:
-- 1. Bulletproof permanent Owner & VIP trigger (BEFORE INSERT OR UPDATE) + sync_owner_role() RPC for usrsipi@gmail.com
-- 2. Global site_settings table with Owner-configurable Trade Duel auto-delete timer (default 15 minutes)
-- 3. Raise Trade Duel offer cap from 5 to 10 across constraints & trigger
-- 4. Dynamic configurable expiry timer inside handle_trade_room_state_transition()
-- 5. get_profile_achievement_stats(p_user_id, p_provider) RPC for expanded 12-badge Achievements Showcase
-- Run safely in Supabase SQL Editor after migrations 002, 003, 004, and 005.

-- 1. Permanent Owner & VIP Trigger (fires on BOTH INSERT and UPDATE)
CREATE OR REPLACE FUNCTION public.enforce_permanent_owner_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_email text;
BEGIN
  SELECT email INTO v_email
  FROM auth.users
  WHERE id = NEW.id;

  IF lower(coalesce(v_email, '')) = 'usrsipi@gmail.com' THEN
    NEW.is_owner := true;
    NEW.is_vip := true;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_permanent_owner_profile ON public.profiles;
CREATE TRIGGER trg_enforce_permanent_owner_profile
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_permanent_owner_profile();

-- Idempotent backfill for any existing usrsipi@gmail.com profile rows
UPDATE public.profiles p
SET
  is_owner = true,
  is_vip = true
FROM auth.users u
WHERE p.id = u.id
  AND lower(coalesce(u.email, '')) = 'usrsipi@gmail.com'
  AND (p.is_owner = false OR p.is_vip = false);

-- Explicit SECURITY DEFINER RPC callable right after login/session bootstrap
CREATE OR REPLACE FUNCTION public.sync_owner_role()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid;
  v_jwt_email text;
  v_user_email text;
  v_is_founder boolean := false;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RETURN false;
  END IF;

  v_jwt_email := lower(coalesce(auth.jwt() ->> 'email', ''));
  SELECT lower(coalesce(email, '')) INTO v_user_email
  FROM auth.users
  WHERE id = v_uid;

  v_is_founder := (v_jwt_email = 'usrsipi@gmail.com' OR v_user_email = 'usrsipi@gmail.com');

  IF v_is_founder THEN
    UPDATE public.profiles
    SET
      is_owner = true,
      is_vip = true
    WHERE id = v_uid
      AND (is_owner = false OR is_vip = false);
    RETURN true;
  END IF;

  RETURN false;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_owner_role() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sync_owner_role() TO authenticated;

-- 2. Global Site Settings (Owner-configurable Trade Duel Expiry Timer; default 15 minutes)
CREATE TABLE IF NOT EXISTS public.site_settings (
  id text PRIMARY KEY DEFAULT 'global',
  trade_room_ttl_minutes integer NOT NULL DEFAULT 15 CHECK (trade_room_ttl_minutes IN (5, 15, 60, 1440)),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.site_settings (id, trade_room_ttl_minutes)
VALUES ('global', 15)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view site settings" ON public.site_settings;
CREATE POLICY "Public can view site settings" ON public.site_settings
  FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Owner can insert site settings" ON public.site_settings;
CREATE POLICY "Owner can insert site settings" ON public.site_settings
  FOR INSERT
  WITH CHECK (public.is_caller_owner());

DROP POLICY IF EXISTS "Owner can update site settings" ON public.site_settings;
CREATE POLICY "Owner can update site settings" ON public.site_settings
  FOR UPDATE
  USING (public.is_caller_owner())
  WITH CHECK (public.is_caller_owner());

-- 3. Raise Trade Duel offer cap from 5 to 10
DO $$
DECLARE
  v_con record;
BEGIN
  FOR v_con IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.trade_rooms'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%attempts_used%'
  LOOP
    EXECUTE format('ALTER TABLE public.trade_rooms DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;

  FOR v_con IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.trade_room_offers'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%attempt_number%'
  LOOP
    EXECUTE format('ALTER TABLE public.trade_room_offers DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;
END $$;

ALTER TABLE public.trade_rooms
  ADD CONSTRAINT trade_rooms_attempts_used_check
  CHECK (attempts_used >= 0 AND attempts_used <= 10);

ALTER TABLE public.trade_room_offers
  ADD CONSTRAINT trade_room_offers_attempt_number_check
  CHECK (attempt_number BETWEEN 1 AND 10);

CREATE OR REPLACE FUNCTION public.handle_trade_room_offer_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_room public.trade_rooms%ROWTYPE;
BEGIN
  SELECT * INTO v_room
  FROM public.trade_rooms
  WHERE id = NEW.room_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Trade duel room not found.' USING ERRCODE = 'P0001';
  END IF;

  IF v_room.status <> 'active' THEN
    RAISE EXCEPTION 'This trade duel room is already %.', v_room.status USING ERRCODE = 'P0001';
  END IF;

  IF v_room.attempts_used >= 10 THEN
    RAISE EXCEPTION 'Maximum of 10 offer attempts reached for this trade duel.' USING ERRCODE = 'P0001';
  END IF;

  NEW.attempt_number := v_room.attempts_used + 1;
  NEW.status := coalesce(NEW.status, 'pending');

  UPDATE public.trade_rooms
  SET attempts_used = v_room.attempts_used + 1
  WHERE id = NEW.room_id;

  RETURN NEW;
END;
$$;

-- 4. Update state transition trigger to read configurable TTL from site_settings (default 15m)
CREATE OR REPLACE FUNCTION public.handle_trade_room_state_transition()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ttl_minutes integer := 15;
BEGIN
  IF OLD.status <> 'active' THEN
    -- Immutable once completed or cancelled
    NEW.status := OLD.status;
    NEW.completed_at := OLD.completed_at;
    NEW.expires_at := OLD.expires_at;
    NEW.requester_lock_in := OLD.requester_lock_in;
    NEW.owner_lock_in := OLD.owner_lock_in;
    NEW.requester_cancel := OLD.requester_cancel;
    NEW.owner_cancel := OLD.owner_cancel;
    RETURN NEW;
  END IF;

  SELECT trade_room_ttl_minutes INTO v_ttl_minutes
  FROM public.site_settings
  WHERE id = 'global';

  v_ttl_minutes := coalesce(v_ttl_minutes, 15);

  -- Mutual Lock-In & Accept
  IF NEW.requester_lock_in = true AND NEW.owner_lock_in = true THEN
    IF NEW.accepted_offer_id IS NULL THEN
      RAISE EXCEPTION 'An offered demo must be accepted before locking in the deal.'
        USING ERRCODE = 'P0001';
    END IF;

    NEW.status := 'completed';
    NEW.completed_at := now();
    NEW.expires_at := now() + make_interval(mins => v_ttl_minutes);

    UPDATE public.profiles
    SET successful_trades_count = successful_trades_count + 1
    WHERE (id = NEW.requester_id AND provider = NEW.requester_provider)
       OR (id = NEW.owner_id AND provider = NEW.owner_provider);

    RETURN NEW;
  END IF;

  -- Mutual Walk-Away / Cancel
  IF NEW.requester_cancel = true AND NEW.owner_cancel = true THEN
    NEW.status := 'cancelled';
    NEW.expires_at := now() + make_interval(mins => v_ttl_minutes);
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

-- 5. Profile Achievement Stats RPC for all 12 Badges (Trades, Demos, Community)
CREATE OR REPLACE FUNCTION public.get_profile_achievement_stats(
  p_user_id uuid,
  p_provider text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_successful_trades integer := 0;
  v_demos_count integer := 0;
  v_reactions_received integer := 0;
  v_reactions_given integer := 0;
  v_has_crew boolean := false;
  v_has_social_links boolean := false;
  v_has_founder_cosign boolean := false;
BEGIN
  SELECT
    coalesce(p.successful_trades_count, 0),
    (p.crew_id IS NOT NULL),
    (
      coalesce(nullif(trim(p.youtube_url), ''), '') <> '' OR
      coalesce(nullif(trim(p.tiktok_url), ''), '') <> '' OR
      coalesce(nullif(trim(p.discord_handle), ''), '') <> '' OR
      coalesce(nullif(trim(p.instagram_url), ''), '') <> '' OR
      coalesce(nullif(trim(p.roblox_url), ''), '') <> ''
    )
  INTO v_successful_trades, v_has_crew, v_has_social_links
  FROM public.profiles p
  WHERE p.id = p_user_id
    AND p.provider = p_provider;

  SELECT count(*)::integer INTO v_demos_count
  FROM public.tracks t
  WHERE t.user_id = p_user_id
    AND t.provider = p_provider
    AND t.is_hidden = false;

  SELECT count(*)::integer INTO v_reactions_received
  FROM public.reactions r
  INNER JOIN public.tracks t ON t.id = r.track_id
  WHERE t.user_id = p_user_id
    AND t.provider = p_provider
    AND t.is_hidden = false;

  SELECT count(*)::integer INTO v_reactions_given
  FROM public.reactions r
  WHERE r.user_id = p_user_id
    AND r.provider = p_provider;

  SELECT (
    EXISTS (
      SELECT 1
      FROM public.reactions r
      INNER JOIN public.tracks t ON t.id = r.track_id
      INNER JOIN public.profiles actor ON actor.id = r.user_id AND actor.provider = r.provider
      WHERE t.user_id = p_user_id
        AND t.provider = p_provider
        AND t.is_hidden = false
        AND actor.is_owner = true
        AND (actor.id <> p_user_id OR actor.provider <> p_provider)
    )
    OR EXISTS (
      SELECT 1
      FROM public.comments c
      INNER JOIN public.tracks t ON t.id = c.track_id
      INNER JOIN public.profiles actor ON actor.id = c.user_id AND actor.provider = c.provider
      WHERE t.user_id = p_user_id
        AND t.provider = p_provider
        AND t.is_hidden = false
        AND actor.is_owner = true
        AND (actor.id <> p_user_id OR actor.provider <> p_provider)
    )
  ) INTO v_has_founder_cosign;

  RETURN jsonb_build_object(
    'successful_trades_count', coalesce(v_successful_trades, 0),
    'demos_count', coalesce(v_demos_count, 0),
    'reactions_received_count', coalesce(v_reactions_received, 0),
    'reactions_given_count', coalesce(v_reactions_given, 0),
    'has_crew', coalesce(v_has_crew, false),
    'has_social_links', coalesce(v_has_social_links, false),
    'has_founder_cosign', coalesce(v_has_founder_cosign, false)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_profile_achievement_stats(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_profile_achievement_stats(uuid, text) TO anon, authenticated;
