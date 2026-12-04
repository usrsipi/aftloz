-- AFTLOZ Incremental Migration 012:
-- 1. Single-upload Escrow (`public.media_vault`) with strict RLS & safe SECURITY DEFINER copy RPC
-- 2. Direct sampling -> revealed (completed) instant transition with atomic profile completed trade counts
-- 3. Automatic cleanup triggers & upgraded purge_expired_trade_rooms()
-- 4. Two-sided media columns on `public.trade_bounties`
-- 5. Notification deduplication (`dedup_key` + unique unread index)
-- 6. Owner direct Crew creation policy support
-- Run safely in Supabase SQL Editor after migrations 002..011.

-- 1. Media Vault for private full-length files (blocked to partners until 2/2 lock-in)
CREATE TABLE IF NOT EXISTS public.media_vault (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type text NOT NULL CHECK (entity_type IN ('track', 'trade_offer', 'trade_room_offer', 'bounty_offering')),
  entity_id uuid NOT NULL,
  owner_id uuid NOT NULL,
  owner_provider text NOT NULL DEFAULT 'google' CHECK (owner_provider IN ('discord', 'google')),
  full_media_url text NOT NULL,
  cloudinary_public_id text,
  media_type text NOT NULL DEFAULT 'audio' CHECK (media_type IN ('audio', 'video')),
  duration_seconds numeric,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (entity_type, entity_id)
);

CREATE INDEX IF NOT EXISTS media_vault_owner_idx
  ON public.media_vault (owner_id, owner_provider, created_at DESC);

ALTER TABLE public.media_vault ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Owner of vault entry or site owner can read" ON public.media_vault;
CREATE POLICY "Owner of vault entry or site owner can read" ON public.media_vault
  FOR SELECT
  USING (
    auth.uid() = owner_id
    OR public.is_caller_owner()
  );

DROP POLICY IF EXISTS "Authenticated non-blocked users can insert own vault entry" ON public.media_vault;
CREATE POLICY "Authenticated non-blocked users can insert own vault entry" ON public.media_vault
  FOR INSERT
  WITH CHECK (
    auth.uid() = owner_id
    AND (NOT public.is_caller_blocked() OR public.is_caller_owner())
  );

DROP POLICY IF EXISTS "Owner of vault entry or site owner can update" ON public.media_vault;
CREATE POLICY "Owner of vault entry or site owner can update" ON public.media_vault
  FOR UPDATE
  USING (auth.uid() = owner_id OR public.is_caller_owner())
  WITH CHECK (auth.uid() = owner_id OR public.is_caller_owner());

DROP POLICY IF EXISTS "Owner of vault entry or site owner can delete" ON public.media_vault;
CREATE POLICY "Owner of vault entry or site owner can delete" ON public.media_vault
  FOR DELETE
  USING (auth.uid() = owner_id OR public.is_caller_owner());

-- 2. Safe SECURITY DEFINER RPC to copy a trade_offer (or offered track) vault row into a trade_room_offer vault row
CREATE OR REPLACE FUNCTION public.copy_trade_offer_vault_to_room_offer(
  p_trade_offer_id uuid,
  p_room_offer_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_offer public.trade_offers%ROWTYPE;
  v_room_offer public.trade_room_offers%ROWTYPE;
  v_full_url text;
  v_public_id text;
  v_media_type text;
  v_duration numeric;
BEGIN
  IF v_uid IS NULL THEN
    RETURN false;
  END IF;

  SELECT * INTO v_offer
  FROM public.trade_offers
  WHERE id = p_trade_offer_id;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF v_uid <> v_offer.sender_id AND v_uid <> v_offer.recipient_id AND NOT public.is_caller_owner() THEN
    RETURN false;
  END IF;

  SELECT * INTO v_room_offer
  FROM public.trade_room_offers
  WHERE id = p_room_offer_id;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  -- Try direct trade_offer vault entry first
  SELECT mv.full_media_url, mv.cloudinary_public_id, mv.media_type, mv.duration_seconds
  INTO v_full_url, v_public_id, v_media_type, v_duration
  FROM public.media_vault mv
  WHERE mv.entity_type = 'trade_offer'
    AND mv.entity_id = p_trade_offer_id
  LIMIT 1;

  -- Fall back to offered track's vault entry if user offered a feed demo
  IF v_full_url IS NULL AND v_offer.offered_track_id IS NOT NULL THEN
    SELECT mv.full_media_url, mv.cloudinary_public_id, mv.media_type, mv.duration_seconds
    INTO v_full_url, v_public_id, v_media_type, v_duration
    FROM public.media_vault mv
    WHERE mv.entity_type = 'track'
      AND mv.entity_id = v_offer.offered_track_id
    LIMIT 1;

    IF v_full_url IS NULL THEN
      SELECT t.audio_url, t.cloudinary_public_id, t.media_type, t.duration_seconds
      INTO v_full_url, v_public_id, v_media_type, v_duration
      FROM public.tracks t
      WHERE t.id = v_offer.offered_track_id;
    END IF;
  END IF;

  IF v_full_url IS NULL THEN
    RETURN false;
  END IF;

  INSERT INTO public.media_vault (
    entity_type,
    entity_id,
    owner_id,
    owner_provider,
    full_media_url,
    cloudinary_public_id,
    media_type,
    duration_seconds
  )
  VALUES (
    'trade_room_offer',
    p_room_offer_id,
    v_offer.sender_id,
    v_offer.sender_provider,
    v_full_url,
    v_public_id,
    coalesce(v_media_type, v_room_offer.media_type, 'audio'),
    coalesce(v_duration, v_room_offer.duration_seconds)
  )
  ON CONFLICT (entity_type, entity_id)
  DO UPDATE SET
    full_media_url = EXCLUDED.full_media_url,
    cloudinary_public_id = EXCLUDED.cloudinary_public_id,
    media_type = EXCLUDED.media_type,
    duration_seconds = EXCLUDED.duration_seconds;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.copy_trade_offer_vault_to_room_offer(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.copy_trade_offer_vault_to_room_offer(uuid, uuid) TO authenticated;

-- 2b. Allow Want List trades without an existing feed track via target_bounty_id
ALTER TABLE public.trade_offers
  ADD COLUMN IF NOT EXISTS target_bounty_id uuid REFERENCES public.trade_bounties(id) ON DELETE SET NULL;

ALTER TABLE public.trade_offers
  ALTER COLUMN target_track_id DROP NOT NULL;

ALTER TABLE public.trade_offers DROP CONSTRAINT IF EXISTS trade_offers_target_present_check;
ALTER TABLE public.trade_offers
  ADD CONSTRAINT trade_offers_target_present_check
  CHECK (target_track_id IS NOT NULL OR target_bounty_id IS NOT NULL);

ALTER TABLE public.trade_rooms
  ADD COLUMN IF NOT EXISTS target_bounty_id uuid REFERENCES public.trade_bounties(id) ON DELETE SET NULL;

ALTER TABLE public.trade_rooms
  ALTER COLUMN target_track_id DROP NOT NULL;

ALTER TABLE public.trade_rooms DROP CONSTRAINT IF EXISTS trade_rooms_target_present_check;
ALTER TABLE public.trade_rooms
  ADD CONSTRAINT trade_rooms_target_present_check
  CHECK (target_track_id IS NOT NULL OR target_bounty_id IS NOT NULL);

-- 3. Instant Single-Upload Escrow transition: sampling + 2/2 lock-in -> revealed & completed immediately
CREATE OR REPLACE FUNCTION public.handle_trade_room_state_transition()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ttl_minutes integer := 15;
  v_track public.tracks%ROWTYPE;
  v_bounty public.trade_bounties%ROWTYPE;
  v_room_offer public.trade_room_offers%ROWTYPE;
  v_owner_vault_url text;
  v_owner_vault_type text;
  v_req_vault_url text;
  v_req_vault_type text;
BEGIN
  -- Immutable once revealed / completed or cancelled
  IF OLD.status <> 'active' OR OLD.stage IN ('revealed', 'cancelled') THEN
    NEW.status := OLD.status;
    NEW.stage := OLD.stage;
    NEW.completed_at := OLD.completed_at;
    NEW.expires_at := OLD.expires_at;
    NEW.requester_lock_in := OLD.requester_lock_in;
    NEW.owner_lock_in := OLD.owner_lock_in;
    NEW.requester_cancel := OLD.requester_cancel;
    NEW.owner_cancel := OLD.owner_cancel;
    NEW.owner_full_track_url := OLD.owner_full_track_url;
    NEW.owner_full_title := OLD.owner_full_title;
    NEW.owner_full_media_type := OLD.owner_full_media_type;
    NEW.requester_full_track_url := OLD.requester_full_track_url;
    NEW.requester_full_title := OLD.requester_full_title;
    NEW.requester_full_media_type := OLD.requester_full_media_type;
    RETURN NEW;
  END IF;

  SELECT trade_room_ttl_minutes INTO v_ttl_minutes
  FROM public.site_settings
  WHERE id = 'global';
  v_ttl_minutes := coalesce(v_ttl_minutes, 15);

  -- Instant cancellation (either party or mutual walk-away)
  IF (NEW.requester_cancel = true AND NEW.owner_cancel = true)
     OR NEW.stage = 'cancelled'
     OR NEW.status = 'cancelled' THEN
    NEW.stage := 'cancelled';
    NEW.status := 'cancelled';
    NEW.expires_at := now() + interval '5 minutes';
    RETURN NEW;
  END IF;

  -- Instant Single-Upload Escrow unlock on mutual 2/2 lock-in from sampling stage
  IF OLD.stage = 'sampling' AND NEW.requester_lock_in = true AND NEW.owner_lock_in = true THEN
    IF NEW.accepted_offer_id IS NULL THEN
      RAISE EXCEPTION 'An offered demo must be accepted before locking in the deal.'
        USING ERRCODE = 'P0001';
    END IF;

    -- Owner's full-length track from media_vault (track first, then bounty_offering fallback)
    IF NEW.target_track_id IS NOT NULL THEN
      SELECT * INTO v_track
      FROM public.tracks
      WHERE id = NEW.target_track_id;

      SELECT mv.full_media_url, mv.media_type
      INTO v_owner_vault_url, v_owner_vault_type
      FROM public.media_vault mv
      WHERE mv.entity_type = 'track'
        AND mv.entity_id = NEW.target_track_id
      LIMIT 1;

      NEW.owner_full_track_url := coalesce(NULLIF(trim(NEW.owner_full_track_url), ''), v_owner_vault_url, v_track.audio_url);
      NEW.owner_full_title := coalesce(NULLIF(trim(NEW.owner_full_title), ''), v_track.title, 'Track');
      NEW.owner_full_media_type := coalesce(NEW.owner_full_media_type, v_owner_vault_type, v_track.media_type, 'audio');
    ELSIF NEW.target_bounty_id IS NOT NULL THEN
      SELECT * INTO v_bounty
      FROM public.trade_bounties
      WHERE id = NEW.target_bounty_id;

      SELECT mv.full_media_url, mv.media_type
      INTO v_owner_vault_url, v_owner_vault_type
      FROM public.media_vault mv
      WHERE mv.entity_type = 'bounty_offering'
        AND mv.entity_id = NEW.target_bounty_id
      LIMIT 1;

      NEW.owner_full_track_url := coalesce(
        NULLIF(trim(NEW.owner_full_track_url), ''),
        v_owner_vault_url,
        v_bounty.offering_media_url,
        v_bounty.looking_for_media_url
      );
      NEW.owner_full_title := coalesce(
        NULLIF(trim(NEW.owner_full_title), ''),
        NULLIF(trim(v_bounty.offering_title), ''),
        v_bounty.offering_summary,
        'Want List Offer'
      );
      NEW.owner_full_media_type := coalesce(
        NEW.owner_full_media_type,
        v_owner_vault_type,
        v_bounty.offering_media_type,
        'audio'
      );
    END IF;

    -- Requester's full-length offer from media_vault (fallback to offer snippet if legacy)
    SELECT * INTO v_room_offer
    FROM public.trade_room_offers
    WHERE id = NEW.accepted_offer_id
      AND room_id = NEW.id;

    SELECT mv.full_media_url, mv.media_type
    INTO v_req_vault_url, v_req_vault_type
    FROM public.media_vault mv
    WHERE mv.entity_type = 'trade_room_offer'
      AND mv.entity_id = NEW.accepted_offer_id
    LIMIT 1;

    NEW.requester_full_track_url := coalesce(NULLIF(trim(NEW.requester_full_track_url), ''), v_req_vault_url, v_room_offer.media_url);
    NEW.requester_full_title := coalesce(NULLIF(trim(NEW.requester_full_title), ''), v_room_offer.title, 'Offer');
    NEW.requester_full_media_type := coalesce(NEW.requester_full_media_type, v_req_vault_type, v_room_offer.media_type, 'audio');

    NEW.stage := 'revealed';
    NEW.status := 'completed';
    NEW.completed_at := now();
    NEW.expires_at := now() + make_interval(mins => v_ttl_minutes);

    UPDATE public.profiles
    SET successful_trades_count = coalesce(successful_trades_count, 0) + 1
    WHERE (id = NEW.requester_id AND provider = NEW.requester_provider)
       OR (id = NEW.owner_id AND provider = NEW.owner_provider);

    RETURN NEW;
  END IF;

  -- Legacy Stage 2 vault rooms support: auto-reveal once both URLs are present
  IF OLD.stage = 'vault' THEN
    IF NULLIF(trim(NEW.owner_full_track_url), '') IS NOT NULL
       AND NULLIF(trim(NEW.requester_full_track_url), '') IS NOT NULL THEN
      NEW.stage := 'revealed';
      NEW.status := 'completed';
      NEW.completed_at := now();
      NEW.expires_at := now() + make_interval(mins => v_ttl_minutes);

      UPDATE public.profiles
      SET successful_trades_count = coalesce(successful_trades_count, 0) + 1
      WHERE (id = NEW.requester_id AND provider = NEW.requester_provider)
         OR (id = NEW.owner_id AND provider = NEW.owner_provider);
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_handle_trade_room_state_transition ON public.trade_rooms;
CREATE TRIGGER trg_handle_trade_room_state_transition
  BEFORE UPDATE ON public.trade_rooms
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_trade_room_state_transition();

-- 4. Automatic media_vault cleanup triggers & upgraded purge_expired_trade_rooms()
CREATE OR REPLACE FUNCTION public.cleanup_media_vault_on_room_offer_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.media_vault
    WHERE entity_type = 'trade_room_offer' AND entity_id = OLD.id;
    RETURN OLD;
  ELSIF TG_OP = 'UPDATE' AND NEW.status = 'rejected' AND OLD.status <> 'rejected' THEN
    DELETE FROM public.media_vault
    WHERE entity_type = 'trade_room_offer' AND entity_id = NEW.id;
    RETURN NEW;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_cleanup_vault_room_offer ON public.trade_room_offers;
CREATE TRIGGER trg_cleanup_vault_room_offer
  AFTER UPDATE OR DELETE ON public.trade_room_offers
  FOR EACH ROW
  EXECUTE FUNCTION public.cleanup_media_vault_on_room_offer_change();

CREATE OR REPLACE FUNCTION public.cleanup_media_vault_on_trade_offer_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.media_vault
    WHERE entity_type = 'trade_offer' AND entity_id = OLD.id;
    RETURN OLD;
  ELSIF TG_OP = 'UPDATE' AND NEW.status = 'declined' AND OLD.status <> 'declined' THEN
    DELETE FROM public.media_vault
    WHERE entity_type = 'trade_offer' AND entity_id = NEW.id;
    RETURN NEW;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_cleanup_vault_trade_offer ON public.trade_offers;
CREATE TRIGGER trg_cleanup_vault_trade_offer
  AFTER UPDATE OR DELETE ON public.trade_offers
  FOR EACH ROW
  EXECUTE FUNCTION public.cleanup_media_vault_on_trade_offer_change();

CREATE OR REPLACE FUNCTION public.cleanup_media_vault_on_track_or_bounty_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_TABLE_NAME = 'tracks' THEN
    DELETE FROM public.media_vault
    WHERE entity_type = 'track' AND entity_id = OLD.id;
  ELSIF TG_TABLE_NAME = 'trade_bounties' THEN
    DELETE FROM public.media_vault
    WHERE entity_type = 'bounty_offering' AND entity_id = OLD.id;
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_cleanup_vault_track_delete ON public.tracks;
CREATE TRIGGER trg_cleanup_vault_track_delete
  AFTER DELETE ON public.tracks
  FOR EACH ROW
  EXECUTE FUNCTION public.cleanup_media_vault_on_track_or_bounty_delete();

DROP TRIGGER IF EXISTS trg_cleanup_vault_bounty_delete ON public.trade_bounties;
CREATE TRIGGER trg_cleanup_vault_bounty_delete
  AFTER DELETE ON public.trade_bounties
  FOR EACH ROW
  EXECUTE FUNCTION public.cleanup_media_vault_on_track_or_bounty_delete();

CREATE OR REPLACE FUNCTION public.cleanup_media_vault_on_room_cancel()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'cancelled' AND OLD.status <> 'cancelled' THEN
    DELETE FROM public.media_vault mv
    USING public.trade_room_offers tro
    WHERE tro.room_id = NEW.id
      AND mv.entity_type = 'trade_room_offer'
      AND mv.entity_id = tro.id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_cleanup_vault_room_cancel ON public.trade_rooms;
CREATE TRIGGER trg_cleanup_vault_room_cancel
  AFTER UPDATE ON public.trade_rooms
  FOR EACH ROW
  EXECUTE FUNCTION public.cleanup_media_vault_on_room_cancel();

CREATE OR REPLACE FUNCTION public.purge_expired_trade_rooms()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleted integer := 0;
BEGIN
  DELETE FROM public.media_vault mv
  USING public.trade_room_offers tro
  INNER JOIN public.trade_rooms tr ON tr.id = tro.room_id
  WHERE tr.expires_at IS NOT NULL
    AND tr.expires_at <= now()
    AND mv.entity_type = 'trade_room_offer'
    AND mv.entity_id = tro.id;

  DELETE FROM public.trade_rooms
  WHERE expires_at IS NOT NULL
    AND expires_at <= now();

  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  DELETE FROM public.media_vault mv
  USING public.trade_offers toff
  WHERE toff.status = 'declined'
    AND mv.entity_type = 'trade_offer'
    AND mv.entity_id = toff.id;

  DELETE FROM public.trade_offers
  WHERE status = 'declined'
    AND created_at < now() - interval '7 days';

  RETURN v_deleted;
END;
$$;

-- 5. Two-sided media columns on trade_bounties
ALTER TABLE public.trade_bounties
  ADD COLUMN IF NOT EXISTS looking_for_media_url text,
  ADD COLUMN IF NOT EXISTS looking_for_media_type text,
  ADD COLUMN IF NOT EXISTS offering_media_url text,
  ADD COLUMN IF NOT EXISTS offering_media_type text,
  ADD COLUMN IF NOT EXISTS offering_title text;

ALTER TABLE public.trade_bounties DROP CONSTRAINT IF EXISTS trade_bounties_looking_media_type_check;
ALTER TABLE public.trade_bounties
  ADD CONSTRAINT trade_bounties_looking_media_type_check
  CHECK (looking_for_media_type IS NULL OR looking_for_media_type IN ('audio', 'video'));

ALTER TABLE public.trade_bounties DROP CONSTRAINT IF EXISTS trade_bounties_offering_media_type_check;
ALTER TABLE public.trade_bounties
  ADD CONSTRAINT trade_bounties_offering_media_type_check
  CHECK (offering_media_type IS NULL OR offering_media_type IN ('audio', 'video'));

-- 6. Notification deduplication key + partial unique index for unread alerts
ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS dedup_key text;

CREATE UNIQUE INDEX IF NOT EXISTS notifications_dedup_unread_idx
  ON public.notifications (recipient_id, recipient_provider, dedup_key)
  WHERE dedup_key IS NOT NULL AND is_read = false;

-- 7. Ensure site Owner can insert pre-approved Crews directly in crew_requests
DROP POLICY IF EXISTS "Users can submit crew requests" ON public.crew_requests;
CREATE POLICY "Users can submit crew requests" ON public.crew_requests
  FOR INSERT
  WITH CHECK (
    auth.uid() = requester_id
    OR public.is_caller_owner()
  );
