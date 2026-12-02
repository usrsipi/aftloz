-- AFTLOZ Incremental Migration 005:
-- 1. Profiles: is_vip & successful_trades_count columns
-- 2. Permanent Owner & VIP Trigger for usrsipi@gmail.com
-- 3. Disposable 1v1 Trade Duel Rooms (trade_rooms, trade_room_offers, trade_room_messages)
--    with 5-attempt cap, mutual lock-in/cancel triggers, atomic trade counter increment,
--    and 24-hour auto-expiry cleanup RPC (purge_expired_trade_rooms)
-- 4. Dual Video & Audio Trade Offer support (optional pre-offer media on trade_offers)
-- 5. Site Requests upgrade: Idea vs Bug categories + optional media attachment (image/video)
-- 6. Expanded notification types + Realtime publication
-- Run safely in Supabase SQL Editor after migrations 002, 003, and 004.

-- 1. Profiles: is_vip + successful_trades_count
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_vip boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS successful_trades_count integer NOT NULL DEFAULT 0;

-- 2. Permanent Owner & VIP Trigger for usrsipi@gmail.com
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
  BEFORE INSERT ON public.profiles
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

-- 3. Relax trade_offers for direct 1v1 duel invites + support video/audio
ALTER TABLE public.trade_offers
  ADD COLUMN IF NOT EXISTS offered_media_type text NOT NULL DEFAULT 'audio';

ALTER TABLE public.trade_offers DROP CONSTRAINT IF EXISTS trade_offers_offered_media_type_check;
ALTER TABLE public.trade_offers
  ADD CONSTRAINT trade_offers_offered_media_type_check
  CHECK (offered_media_type IN ('audio', 'video'));

ALTER TABLE public.trade_offers
  ALTER COLUMN offered_audio_url DROP NOT NULL;

ALTER TABLE public.trade_offers DROP CONSTRAINT IF EXISTS trade_offers_offered_title_check;
ALTER TABLE public.trade_offers
  ADD CONSTRAINT trade_offers_offered_title_check
  CHECK (char_length(trim(offered_title)) BETWEEN 0 AND 120);

-- 4. Disposable 1v1 Trade Duel Rooms
CREATE TABLE IF NOT EXISTS public.trade_rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trade_offer_id uuid UNIQUE REFERENCES public.trade_offers(id) ON DELETE SET NULL,
  target_track_id uuid NOT NULL REFERENCES public.tracks(id) ON DELETE CASCADE,
  requester_id uuid NOT NULL,
  requester_provider text NOT NULL CHECK (requester_provider IN ('discord', 'google')),
  owner_id uuid NOT NULL,
  owner_provider text NOT NULL CHECK (owner_provider IN ('discord', 'google')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'cancelled')),
  attempts_used integer NOT NULL DEFAULT 0 CHECK (attempts_used >= 0 AND attempts_used <= 5),
  accepted_offer_id uuid,
  requester_lock_in boolean NOT NULL DEFAULT false,
  owner_lock_in boolean NOT NULL DEFAULT false,
  requester_cancel boolean NOT NULL DEFAULT false,
  owner_cancel boolean NOT NULL DEFAULT false,
  completed_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT trade_rooms_requester_fkey
    FOREIGN KEY (requester_id, requester_provider)
    REFERENCES public.profiles(id, provider) ON DELETE CASCADE,
  CONSTRAINT trade_rooms_owner_fkey
    FOREIGN KEY (owner_id, owner_provider)
    REFERENCES public.profiles(id, provider) ON DELETE CASCADE,
  CONSTRAINT trade_rooms_distinct_parties_check
    CHECK (requester_id <> owner_id OR requester_provider <> owner_provider)
);

CREATE INDEX IF NOT EXISTS trade_rooms_requester_idx
  ON public.trade_rooms (requester_id, requester_provider, created_at DESC);

CREATE INDEX IF NOT EXISTS trade_rooms_owner_idx
  ON public.trade_rooms (owner_id, owner_provider, created_at DESC);

CREATE INDEX IF NOT EXISTS trade_rooms_expires_idx
  ON public.trade_rooms (expires_at)
  WHERE expires_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.trade_room_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.trade_rooms(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL,
  sender_provider text NOT NULL CHECK (sender_provider IN ('discord', 'google')),
  attempt_number integer NOT NULL CHECK (attempt_number BETWEEN 1 AND 5),
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 120),
  media_url text NOT NULL,
  cloudinary_public_id text,
  media_type text NOT NULL DEFAULT 'audio' CHECK (media_type IN ('audio', 'video')),
  duration_seconds numeric,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT trade_room_offers_sender_fkey
    FOREIGN KEY (sender_id, sender_provider)
    REFERENCES public.profiles(id, provider) ON DELETE CASCADE,
  CONSTRAINT trade_room_offers_unique_attempt
    UNIQUE (room_id, attempt_number)
);

CREATE INDEX IF NOT EXISTS trade_room_offers_room_idx
  ON public.trade_room_offers (room_id, attempt_number ASC);

CREATE TABLE IF NOT EXISTS public.trade_room_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.trade_rooms(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL,
  sender_provider text NOT NULL CHECK (sender_provider IN ('discord', 'google')),
  body text NOT NULL CHECK (char_length(trim(body)) BETWEEN 1 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT trade_room_messages_sender_fkey
    FOREIGN KEY (sender_id, sender_provider)
    REFERENCES public.profiles(id, provider) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS trade_room_messages_room_idx
  ON public.trade_room_messages (room_id, created_at ASC);

-- Trigger A: Enforce 5-attempt cap & auto-increment attempt_number safely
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

  IF v_room.attempts_used >= 5 THEN
    RAISE EXCEPTION 'Maximum of 5 offer attempts reached for this trade duel.' USING ERRCODE = 'P0001';
  END IF;

  NEW.attempt_number := v_room.attempts_used + 1;
  NEW.status := coalesce(NEW.status, 'pending');

  UPDATE public.trade_rooms
  SET attempts_used = v_room.attempts_used + 1
  WHERE id = NEW.room_id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_handle_trade_room_offer_insert ON public.trade_room_offers;
CREATE TRIGGER trg_handle_trade_room_offer_insert
  BEFORE INSERT ON public.trade_room_offers
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_trade_room_offer_insert();

-- Trigger B: Sync accepted_offer_id when owner accepts or rejects an offer
CREATE OR REPLACE FUNCTION public.handle_trade_room_offer_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status = 'accepted' THEN
      -- Mark any previously accepted offers in this room as rejected so 1 offer stays active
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
        AND status = 'active';
    ELSIF NEW.status = 'rejected' THEN
      UPDATE public.trade_rooms
      SET
        accepted_offer_id = NULL,
        requester_lock_in = false,
        owner_lock_in = false
      WHERE id = NEW.room_id
        AND accepted_offer_id = NEW.id
        AND status = 'active';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_handle_trade_room_offer_review ON public.trade_room_offers;
CREATE TRIGGER trg_handle_trade_room_offer_review
  AFTER UPDATE ON public.trade_room_offers
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_trade_room_offer_review();

-- Trigger C: Atomic mutual Lock-In completion (+1 trade count on both profiles + 24h expiry)
-- and mutual Walk-Away cancellation (24h expiry)
CREATE OR REPLACE FUNCTION public.handle_trade_room_state_transition()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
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

  -- Mutual Lock-In & Accept
  IF NEW.requester_lock_in = true AND NEW.owner_lock_in = true THEN
    IF NEW.accepted_offer_id IS NULL THEN
      RAISE EXCEPTION 'An offered demo must be accepted before locking in the deal.'
        USING ERRCODE = 'P0001';
    END IF;

    NEW.status := 'completed';
    NEW.completed_at := now();
    NEW.expires_at := now() + interval '24 hours';

    UPDATE public.profiles
    SET successful_trades_count = successful_trades_count + 1
    WHERE (id = NEW.requester_id AND provider = NEW.requester_provider)
       OR (id = NEW.owner_id AND provider = NEW.owner_provider);

    RETURN NEW;
  END IF;

  -- Mutual Walk-Away / Cancel
  IF NEW.requester_cancel = true AND NEW.owner_cancel = true THEN
    NEW.status := 'cancelled';
    NEW.expires_at := now() + interval '24 hours';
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

-- RPC to purge expired trade rooms (expires_at <= now())
CREATE OR REPLACE FUNCTION public.purge_expired_trade_rooms()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleted integer := 0;
BEGIN
  DELETE FROM public.trade_rooms
  WHERE expires_at IS NOT NULL
    AND expires_at <= now();

  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

REVOKE ALL ON FUNCTION public.purge_expired_trade_rooms() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.purge_expired_trade_rooms() TO authenticated;

-- RLS for trade_rooms
ALTER TABLE public.trade_rooms ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Participants or owner can view trade rooms" ON public.trade_rooms;
CREATE POLICY "Participants or owner can view trade rooms" ON public.trade_rooms
  FOR SELECT
  USING (
    auth.uid() = requester_id
    OR auth.uid() = owner_id
    OR public.is_caller_owner()
  );

DROP POLICY IF EXISTS "Participants can create trade rooms" ON public.trade_rooms;
CREATE POLICY "Participants can create trade rooms" ON public.trade_rooms
  FOR INSERT
  WITH CHECK (
    (auth.uid() = requester_id OR auth.uid() = owner_id OR public.is_caller_owner())
    AND (NOT public.is_caller_banned() OR public.is_caller_owner())
  );

DROP POLICY IF EXISTS "Participants can update trade rooms" ON public.trade_rooms;
CREATE POLICY "Participants can update trade rooms" ON public.trade_rooms
  FOR UPDATE
  USING (
    auth.uid() = requester_id
    OR auth.uid() = owner_id
    OR public.is_caller_owner()
  )
  WITH CHECK (
    (auth.uid() = requester_id OR auth.uid() = owner_id OR public.is_caller_owner())
    AND (NOT public.is_caller_banned() OR public.is_caller_owner())
  );

DROP POLICY IF EXISTS "Participants or owner can delete trade rooms" ON public.trade_rooms;
CREATE POLICY "Participants or owner can delete trade rooms" ON public.trade_rooms
  FOR DELETE
  USING (
    auth.uid() = requester_id
    OR auth.uid() = owner_id
    OR public.is_caller_owner()
  );

-- RLS for trade_room_offers
ALTER TABLE public.trade_room_offers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Room participants or owner can view room offers" ON public.trade_room_offers;
CREATE POLICY "Room participants or owner can view room offers" ON public.trade_room_offers
  FOR SELECT
  USING (
    public.is_caller_owner()
    OR EXISTS (
      SELECT 1 FROM public.trade_rooms r
      WHERE r.id = room_id
        AND (r.requester_id = auth.uid() OR r.owner_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS "Room requester can insert room offers" ON public.trade_room_offers;
CREATE POLICY "Room requester can insert room offers" ON public.trade_room_offers
  FOR INSERT
  WITH CHECK (
    auth.uid() = sender_id
    AND (NOT public.is_caller_banned() OR public.is_caller_owner())
    AND EXISTS (
      SELECT 1 FROM public.trade_rooms r
      WHERE r.id = room_id
        AND r.status = 'active'
        AND r.requester_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Room participants or owner can update room offers" ON public.trade_room_offers;
CREATE POLICY "Room participants or owner can update room offers" ON public.trade_room_offers
  FOR UPDATE
  USING (
    public.is_caller_owner()
    OR EXISTS (
      SELECT 1 FROM public.trade_rooms r
      WHERE r.id = room_id
        AND (r.owner_id = auth.uid() OR r.requester_id = auth.uid())
    )
  )
  WITH CHECK (
    public.is_caller_owner()
    OR EXISTS (
      SELECT 1 FROM public.trade_rooms r
      WHERE r.id = room_id
        AND (r.owner_id = auth.uid() OR r.requester_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS "Room participants or owner can delete room offers" ON public.trade_room_offers;
CREATE POLICY "Room participants or owner can delete room offers" ON public.trade_room_offers
  FOR DELETE
  USING (
    public.is_caller_owner()
    OR EXISTS (
      SELECT 1 FROM public.trade_rooms r
      WHERE r.id = room_id
        AND (r.requester_id = auth.uid() OR r.owner_id = auth.uid())
    )
  );

-- RLS for trade_room_messages
ALTER TABLE public.trade_room_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Room participants or owner can view duel chat" ON public.trade_room_messages;
CREATE POLICY "Room participants or owner can view duel chat" ON public.trade_room_messages
  FOR SELECT
  USING (
    public.is_caller_owner()
    OR EXISTS (
      SELECT 1 FROM public.trade_rooms r
      WHERE r.id = room_id
        AND (r.requester_id = auth.uid() OR r.owner_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS "Room participants can send duel chat" ON public.trade_room_messages;
CREATE POLICY "Room participants can send duel chat" ON public.trade_room_messages
  FOR INSERT
  WITH CHECK (
    auth.uid() = sender_id
    AND (NOT public.is_caller_banned() OR public.is_caller_owner())
    AND EXISTS (
      SELECT 1 FROM public.trade_rooms r
      WHERE r.id = room_id
        AND (r.requester_id = auth.uid() OR r.owner_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS "Senders or owner can delete duel chat" ON public.trade_room_messages;
CREATE POLICY "Senders or owner can delete duel chat" ON public.trade_room_messages
  FOR DELETE
  USING (auth.uid() = sender_id OR public.is_caller_owner());

-- 5. Site Requests upgrade: Idea vs Bug + optional screenshot/video attachment
ALTER TABLE public.site_requests
  ADD COLUMN IF NOT EXISTS media_url text,
  ADD COLUMN IF NOT EXISTS media_type text;

ALTER TABLE public.site_requests DROP CONSTRAINT IF EXISTS site_requests_media_type_check;
ALTER TABLE public.site_requests
  ADD CONSTRAINT site_requests_media_type_check
  CHECK (media_type IS NULL OR media_type IN ('image', 'video'));

ALTER TABLE public.site_requests DROP CONSTRAINT IF EXISTS site_requests_category_check;
ALTER TABLE public.site_requests
  ADD CONSTRAINT site_requests_category_check
  CHECK (category IN ('idea', 'bug', 'edit', 'change', 'remove'));

-- 6. Notifications expanded types for Trade Duel Rooms
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications
  ADD CONSTRAINT notifications_type_check CHECK (
    type IN (
      'reaction',
      'comment',
      'reply',
      'friend_request',
      'friend_accepted',
      'friend_accept',
      'crew_request',
      'crew_approved',
      'crew_rejected',
      'crew_status',
      'crew_edit',
      'genre_request',
      'genre_suggestion',
      'trade_offer',
      'trade_accepted',
      'trade_declined',
      'trade_duel_started',
      'trade_duel_offer',
      'trade_duel_completed',
      'site_request',
      'dm'
    )
  );

-- 7. Realtime publication updates
ALTER TABLE public.trade_rooms REPLICA IDENTITY FULL;
ALTER TABLE public.trade_room_offers REPLICA IDENTITY FULL;
ALTER TABLE public.trade_room_messages REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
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
