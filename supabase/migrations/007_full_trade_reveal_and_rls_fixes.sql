-- AFTLOZ Incremental Migration 007:
-- 1. Reaffirm permanent usrsipi@gmail.com Owner + VIP trigger (BEFORE INSERT OR UPDATE) + sync_owner_role()
-- 2. Fix site_requests HTTP 406 RLS policies for Owner Hub updates/reads/deletes
-- 3. Upgrade trade_rooms for 2-Stage "Demo -> Full Track Reveal" (sampling -> vault -> revealed | cancelled)
--    with hardcoded 2-minute post-completion/cancellation expiry & atomic successful_trades_count increment
-- 4. Enable REPLICA IDENTITY FULL + Realtime publication for crews, feedback, and trade duel tables
-- Run safely in Supabase SQL Editor after migrations 002–006.

-- ============================================================================
-- 1. Permanent Owner & VIP Trigger + sync_owner_role() for usrsipi@gmail.com
-- ============================================================================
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

UPDATE public.profiles p
SET
  is_owner = true,
  is_vip = true
FROM auth.users u
WHERE p.id = u.id
  AND lower(coalesce(u.email, '')) = 'usrsipi@gmail.com'
  AND (p.is_owner = false OR p.is_vip = false);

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

-- ============================================================================
-- 2. Fix site_requests RLS (eliminates HTTP 406 on Owner status updates)
-- ============================================================================
ALTER TABLE public.site_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Submitter or owner can view site requests" ON public.site_requests;
CREATE POLICY "Submitter or owner can view site requests" ON public.site_requests
  FOR SELECT
  USING (
    auth.uid() = user_id
    OR public.is_caller_owner()
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_owner = true
    )
  );

DROP POLICY IF EXISTS "Non-banned users can submit site requests" ON public.site_requests;
CREATE POLICY "Non-banned users can submit site requests" ON public.site_requests
  FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND (NOT public.is_caller_banned() OR public.is_caller_owner())
  );

DROP POLICY IF EXISTS "Owners can manage site requests" ON public.site_requests;
CREATE POLICY "Owners can manage site requests" ON public.site_requests
  FOR UPDATE
  USING (
    public.is_caller_owner()
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_owner = true
    )
  )
  WITH CHECK (
    public.is_caller_owner()
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_owner = true
    )
  );

DROP POLICY IF EXISTS "Owners can delete site requests" ON public.site_requests;
CREATE POLICY "Owners can delete site requests" ON public.site_requests
  FOR DELETE
  USING (
    auth.uid() = user_id
    OR public.is_caller_owner()
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_owner = true
    )
  );

-- ============================================================================
-- 3. Upgrade trade_rooms to 2-Stage "Demo -> Full Track Reveal"
-- ============================================================================
ALTER TABLE public.trade_rooms
  ADD COLUMN IF NOT EXISTS stage text NOT NULL DEFAULT 'sampling',
  ADD COLUMN IF NOT EXISTS owner_full_track_url text,
  ADD COLUMN IF NOT EXISTS owner_full_title text,
  ADD COLUMN IF NOT EXISTS owner_full_media_type text,
  ADD COLUMN IF NOT EXISTS requester_full_track_url text,
  ADD COLUMN IF NOT EXISTS requester_full_title text,
  ADD COLUMN IF NOT EXISTS requester_full_media_type text;

ALTER TABLE public.trade_rooms DROP CONSTRAINT IF EXISTS trade_rooms_stage_check;
ALTER TABLE public.trade_rooms
  ADD CONSTRAINT trade_rooms_stage_check
  CHECK (stage IN ('sampling', 'vault', 'revealed', 'cancelled'));

ALTER TABLE public.trade_rooms DROP CONSTRAINT IF EXISTS trade_rooms_owner_full_media_type_check;
ALTER TABLE public.trade_rooms
  ADD CONSTRAINT trade_rooms_owner_full_media_type_check
  CHECK (owner_full_media_type IS NULL OR owner_full_media_type IN ('audio', 'video'));

ALTER TABLE public.trade_rooms DROP CONSTRAINT IF EXISTS trade_rooms_requester_full_media_type_check;
ALTER TABLE public.trade_rooms
  ADD CONSTRAINT trade_rooms_requester_full_media_type_check
  CHECK (requester_full_media_type IS NULL OR requester_full_media_type IN ('audio', 'video'));

-- Backfill any existing rows
UPDATE public.trade_rooms
SET stage = CASE
  WHEN status = 'completed' THEN 'revealed'
  WHEN status = 'cancelled' THEN 'cancelled'
  WHEN requester_lock_in = true AND owner_lock_in = true AND accepted_offer_id IS NOT NULL THEN 'vault'
  ELSE 'sampling'
END
WHERE stage = 'sampling'
  AND (status IN ('completed', 'cancelled') OR (requester_lock_in = true AND owner_lock_in = true));

-- Guard Stage 1 offer insertion while stage = 'sampling'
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

  IF v_room.status <> 'active' OR v_room.stage <> 'sampling' THEN
    RAISE EXCEPTION 'Demo offers can only be submitted during Demo Sampling.' USING ERRCODE = 'P0001';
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

-- Guard offer review so lock-ins reset only during Stage 1 ('sampling')
CREATE OR REPLACE FUNCTION public.handle_trade_room_offer_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status = 'accepted' THEN
      UPDATE public.trade_room_offers
      SET status = 'rejected'
      WHERE room_id = NEW.room_id
        AND id <> NEW.id
        AND status = 'accepted';

      UPDATE public.trade_rooms
      SET
        accepted_offer_id = NEW.id,
        requester_lock_in = false,
        owner_lock_in = false
      WHERE id = NEW.room_id
        AND status = 'active'
        AND stage = 'sampling';
    ELSIF NEW.status = 'rejected' THEN
      UPDATE public.trade_rooms
      SET
        accepted_offer_id = NULL,
        requester_lock_in = false,
        owner_lock_in = false
      WHERE id = NEW.room_id
        AND accepted_offer_id = NEW.id
        AND status = 'active'
        AND stage = 'sampling';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 2-Stage state transition trigger with hardcoded 2-minute post-reveal/cancel expiry
CREATE OR REPLACE FUNCTION public.handle_trade_room_state_transition()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner_ready boolean := false;
  v_requester_ready boolean := false;
BEGIN
  -- Immutable once completed or cancelled
  IF OLD.status <> 'active' THEN
    NEW.status := OLD.status;
    NEW.stage := OLD.stage;
    NEW.completed_at := OLD.completed_at;
    NEW.expires_at := OLD.expires_at;
    NEW.requester_lock_in := OLD.requester_lock_in;
    NEW.owner_lock_in := OLD.owner_lock_in;
    NEW.requester_cancel := OLD.requester_cancel;
    NEW.owner_cancel := OLD.owner_cancel;
    NEW.accepted_offer_id := OLD.accepted_offer_id;
    NEW.owner_full_track_url := OLD.owner_full_track_url;
    NEW.owner_full_title := OLD.owner_full_title;
    NEW.owner_full_media_type := OLD.owner_full_media_type;
    NEW.requester_full_track_url := OLD.requester_full_track_url;
    NEW.requester_full_title := OLD.requester_full_title;
    NEW.requester_full_media_type := OLD.requester_full_media_type;
    RETURN NEW;
  END IF;

  -- Prevent reverting stage or demo lock-ins once vault has been entered
  IF OLD.stage IN ('vault', 'revealed') THEN
    NEW.stage := OLD.stage;
    NEW.requester_lock_in := true;
    NEW.owner_lock_in := true;
    NEW.accepted_offer_id := OLD.accepted_offer_id;
  END IF;

  -- Mutual Walk-Away / Cancel (active in Stage 1 or Stage 2) -> hardcoded 2-minute expiry
  IF NEW.requester_cancel = true AND NEW.owner_cancel = true THEN
    NEW.status := 'cancelled';
    NEW.stage := 'cancelled';
    NEW.expires_at := now() + interval '2 minutes';
    RETURN NEW;
  END IF;

  -- Stage 1 -> Stage 2: Mutual "Like Demo ✓" unlocks Full-Track Vault
  IF OLD.stage = 'sampling' AND NEW.requester_lock_in = true AND NEW.owner_lock_in = true THEN
    IF NEW.accepted_offer_id IS NULL THEN
      RAISE EXCEPTION 'An offered demo must be accepted before moving to the Full-Track Vault.'
        USING ERRCODE = 'P0001';
    END IF;

    NEW.stage := 'vault';
    NEW.status := 'active';
  END IF;

  -- Stage 2 -> Stage 3: Both parties uploaded sealed full tracks -> Final Reveal + 2-minute expiry
  IF NEW.stage = 'vault' THEN
    v_owner_ready := coalesce(nullif(trim(NEW.owner_full_track_url), ''), '') <> '';
    v_requester_ready := coalesce(nullif(trim(NEW.requester_full_track_url), ''), '') <> '';

    IF v_owner_ready AND v_requester_ready THEN
      NEW.stage := 'revealed';
      NEW.status := 'completed';
      NEW.completed_at := now();
      NEW.expires_at := now() + interval '2 minutes';

      UPDATE public.profiles
      SET successful_trades_count = successful_trades_count + 1
      WHERE (id = NEW.requester_id AND provider = NEW.requester_provider)
         OR (id = NEW.owner_id AND provider = NEW.owner_provider);

      RETURN NEW;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_handle_trade_room_state_transition ON public.trade_rooms;
CREATE TRIGGER trg_handle_trade_room_state_transition
  BEFORE UPDATE ON public.trade_rooms
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_trade_room_state_transition();

-- ============================================================================
-- 4. Realtime Publication + REPLICA IDENTITY FULL
-- ============================================================================
ALTER TABLE public.crew_requests REPLICA IDENTITY FULL;
ALTER TABLE public.crew_edit_requests REPLICA IDENTITY FULL;
ALTER TABLE public.crew_memberships REPLICA IDENTITY FULL;
ALTER TABLE public.site_requests REPLICA IDENTITY FULL;
ALTER TABLE public.trade_rooms REPLICA IDENTITY FULL;
ALTER TABLE public.trade_room_offers REPLICA IDENTITY FULL;
ALTER TABLE public.trade_room_messages REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.crew_requests;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.crew_edit_requests;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.crew_memberships;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.site_requests;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.trade_rooms;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.trade_room_offers;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.trade_room_messages;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;
