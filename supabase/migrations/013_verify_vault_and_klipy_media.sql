-- AFTLOZ Incremental Migration 013:
-- 1. Symmetric 4-Step Verify Vault Trade Flow:
--    Step 1 (sampling) -> Step 2 (vault: both upload full tracks > Step 1 duration)
--    -> Step 3 (verify: 3x 5s preview slices, mutual confirm OR cancel/report fake)
--    -> Step 4 (revealed: downloads unlocked)
-- 2. KLIPY GIF & Sticker media columns on comments, shoutbox_messages, trade_room_messages, direct_messages
-- Run safely in Supabase SQL Editor after migrations 002..012.

-- 1. Extend trade_offers with duration_seconds so Step 1 sample duration carries cleanly into rooms
ALTER TABLE public.trade_offers
  ADD COLUMN IF NOT EXISTS duration_seconds numeric;

-- 2. Extend trade_rooms for 4-step Verify Vault flow
ALTER TABLE public.trade_rooms
  ADD COLUMN IF NOT EXISTS owner_sample_duration_seconds numeric,
  ADD COLUMN IF NOT EXISTS requester_sample_duration_seconds numeric,
  ADD COLUMN IF NOT EXISTS owner_vault_duration_seconds numeric,
  ADD COLUMN IF NOT EXISTS requester_vault_duration_seconds numeric,
  ADD COLUMN IF NOT EXISTS owner_verify_confirm boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS requester_verify_confirm boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS verify_report_reason text,
  ADD COLUMN IF NOT EXISTS verify_reported_by uuid;

ALTER TABLE public.trade_rooms DROP CONSTRAINT IF EXISTS trade_rooms_stage_check;
ALTER TABLE public.trade_rooms
  ADD CONSTRAINT trade_rooms_stage_check
  CHECK (stage IN ('sampling', 'vault', 'verify', 'revealed', 'cancelled'));

-- 3. Replace state transition trigger with strict 4-step Verify Vault enforcement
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
  v_owner_sample_dur numeric := 0;
  v_req_sample_dur numeric := 0;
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
    NEW.owner_vault_duration_seconds := OLD.owner_vault_duration_seconds;
    NEW.requester_vault_duration_seconds := OLD.requester_vault_duration_seconds;
    NEW.owner_verify_confirm := OLD.owner_verify_confirm;
    NEW.requester_verify_confirm := OLD.requester_verify_confirm;
    RETURN NEW;
  END IF;

  SELECT trade_room_ttl_minutes INTO v_ttl_minutes
  FROM public.site_settings
  WHERE id = 'global';
  v_ttl_minutes := coalesce(v_ttl_minutes, 15);

  -- Instant cancellation / Report Fake: never unlock downloads
  IF (NEW.requester_cancel = true AND NEW.owner_cancel = true)
     OR NEW.stage = 'cancelled'
     OR NEW.status = 'cancelled' THEN
    NEW.stage := 'cancelled';
    NEW.status := 'cancelled';
    NEW.owner_full_track_url := NULL;
    NEW.requester_full_track_url := NULL;
    NEW.owner_verify_confirm := false;
    NEW.requester_verify_confirm := false;
    NEW.expires_at := now() + interval '5 minutes';
    RETURN NEW;
  END IF;

  -- STEP 1 -> STEP 2: Both liked Step 1 sample (2/2) -> move to Full-Track Vault (uploads required from BOTH)
  IF OLD.stage = 'sampling' AND NEW.requester_lock_in = true AND NEW.owner_lock_in = true THEN
    IF NEW.accepted_offer_id IS NULL THEN
      RAISE EXCEPTION 'An offered demo must be accepted before advancing to the Full-Track Vault.'
        USING ERRCODE = 'P0001';
    END IF;

    IF NEW.target_track_id IS NOT NULL THEN
      SELECT * INTO v_track
      FROM public.tracks
      WHERE id = NEW.target_track_id;

      NEW.owner_sample_duration_seconds := coalesce(NEW.owner_sample_duration_seconds, v_track.duration_seconds, 0);
      NEW.owner_full_title := coalesce(NULLIF(trim(NEW.owner_full_title), ''), v_track.title, 'Owner Full Track');
      NEW.owner_full_media_type := coalesce(NEW.owner_full_media_type, v_track.media_type, 'audio');
    ELSIF NEW.target_bounty_id IS NOT NULL THEN
      SELECT * INTO v_bounty
      FROM public.trade_bounties
      WHERE id = NEW.target_bounty_id;

      NEW.owner_sample_duration_seconds := coalesce(NEW.owner_sample_duration_seconds, 0);
      NEW.owner_full_title := coalesce(
        NULLIF(trim(NEW.owner_full_title), ''),
        NULLIF(trim(v_bounty.offering_title), ''),
        v_bounty.offering_summary,
        'Owner Full Track'
      );
      NEW.owner_full_media_type := coalesce(NEW.owner_full_media_type, v_bounty.offering_media_type, 'audio');
    ELSE
      NEW.owner_sample_duration_seconds := coalesce(NEW.owner_sample_duration_seconds, 0);
    END IF;

    SELECT * INTO v_room_offer
    FROM public.trade_room_offers
    WHERE id = NEW.accepted_offer_id
      AND room_id = NEW.id;

    NEW.requester_sample_duration_seconds := coalesce(NEW.requester_sample_duration_seconds, v_room_offer.duration_seconds, 0);
    NEW.requester_full_title := coalesce(NULLIF(trim(NEW.requester_full_title), ''), v_room_offer.title, 'Partner Full Track');
    NEW.requester_full_media_type := coalesce(NEW.requester_full_media_type, v_room_offer.media_type, 'audio');

    -- Clear vault URLs & verify flags so BOTH sides must upload fresh full tracks in Step 2
    NEW.owner_full_track_url := NULL;
    NEW.requester_full_track_url := NULL;
    NEW.owner_vault_duration_seconds := NULL;
    NEW.requester_vault_duration_seconds := NULL;
    NEW.owner_verify_confirm := false;
    NEW.requester_verify_confirm := false;

    NEW.stage := 'vault';
    NEW.status := 'active';
    RETURN NEW;
  END IF;

  -- STEP 2 -> STEP 3: Both upload full tracks strictly longer than their Step 1 demo -> Verify Vault
  IF OLD.stage = 'vault' THEN
    v_owner_sample_dur := coalesce(OLD.owner_sample_duration_seconds, NEW.owner_sample_duration_seconds, 0);
    v_req_sample_dur := coalesce(OLD.requester_sample_duration_seconds, NEW.requester_sample_duration_seconds, 0);

    IF NULLIF(trim(NEW.owner_full_track_url), '') IS NOT NULL
       AND NEW.owner_full_track_url IS DISTINCT FROM OLD.owner_full_track_url THEN
      IF coalesce(NEW.owner_vault_duration_seconds, 0) <= 0 THEN
        RAISE EXCEPTION 'Could not verify the full track duration for Demo Owner.'
          USING ERRCODE = 'P0001';
      END IF;
      IF v_owner_sample_dur > 0 AND NEW.owner_vault_duration_seconds <= v_owner_sample_dur THEN
        RAISE EXCEPTION 'Full track (%s) must be strictly longer than your Step 1 demo (%s).',
          round(NEW.owner_vault_duration_seconds, 1),
          round(v_owner_sample_dur, 1)
          USING ERRCODE = 'P0001';
      END IF;
    END IF;

    IF NULLIF(trim(NEW.requester_full_track_url), '') IS NOT NULL
       AND NEW.requester_full_track_url IS DISTINCT FROM OLD.requester_full_track_url THEN
      IF coalesce(NEW.requester_vault_duration_seconds, 0) <= 0 THEN
        RAISE EXCEPTION 'Could not verify the full track duration for Trade Partner.'
          USING ERRCODE = 'P0001';
      END IF;
      IF v_req_sample_dur > 0 AND NEW.requester_vault_duration_seconds <= v_req_sample_dur THEN
        RAISE EXCEPTION 'Full track (%s) must be strictly longer than your Step 1 demo (%s).',
          round(NEW.requester_vault_duration_seconds, 1),
          round(v_req_sample_dur, 1)
          USING ERRCODE = 'P0001';
      END IF;
    END IF;

    NEW.owner_verify_confirm := false;
    NEW.requester_verify_confirm := false;

    IF NULLIF(trim(NEW.owner_full_track_url), '') IS NOT NULL
       AND NULLIF(trim(NEW.requester_full_track_url), '') IS NOT NULL THEN
      NEW.stage := 'verify';
      NEW.status := 'active';
    ELSE
      NEW.stage := 'vault';
      NEW.status := 'active';
    END IF;

    RETURN NEW;
  END IF;

  -- STEP 3 -> STEP 4: Verify Vault mutual 2/2 confirmation unlocks downloads
  IF OLD.stage = 'verify' THEN
    -- Freeze uploaded full track URLs & durations during verification
    NEW.owner_full_track_url := OLD.owner_full_track_url;
    NEW.requester_full_track_url := OLD.requester_full_track_url;
    NEW.owner_vault_duration_seconds := OLD.owner_vault_duration_seconds;
    NEW.requester_vault_duration_seconds := OLD.requester_vault_duration_seconds;

    IF NEW.owner_verify_confirm = true AND NEW.requester_verify_confirm = true THEN
      NEW.stage := 'revealed';
      NEW.status := 'completed';
      NEW.completed_at := now();
      NEW.expires_at := now() + make_interval(mins => v_ttl_minutes);

      UPDATE public.profiles
      SET successful_trades_count = coalesce(successful_trades_count, 0) + 1
      WHERE (id = NEW.requester_id AND provider = NEW.requester_provider)
         OR (id = NEW.owner_id AND provider = NEW.owner_provider);
    ELSE
      NEW.stage := 'verify';
      NEW.status := 'active';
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

-- 4. KLIPY GIF & Sticker rich media columns across comments, lobby chat, trade chat, and DMs
ALTER TABLE public.comments
  ADD COLUMN IF NOT EXISTS media_url text,
  ADD COLUMN IF NOT EXISTS media_type text;

ALTER TABLE public.shoutbox_messages
  ADD COLUMN IF NOT EXISTS media_url text,
  ADD COLUMN IF NOT EXISTS media_type text;

ALTER TABLE public.trade_room_messages
  ADD COLUMN IF NOT EXISTS media_url text,
  ADD COLUMN IF NOT EXISTS media_type text;

ALTER TABLE public.direct_messages
  ADD COLUMN IF NOT EXISTS media_url text,
  ADD COLUMN IF NOT EXISTS media_type text;

-- Drop legacy body-length CHECK constraints (including unnamed inline ones) and allow media-only posts
DO $$
DECLARE
  r record;
  v_tables text[] := ARRAY['comments', 'shoutbox_messages', 'trade_room_messages', 'direct_messages'];
  v_tbl text;
BEGIN
  FOREACH v_tbl IN ARRAY v_tables LOOP
    FOR r IN
      SELECT c.conname
      FROM pg_constraint c
      WHERE c.conrelid = ('public.' || v_tbl)::regclass
        AND c.contype = 'c'
        AND (
          pg_get_constraintdef(c.oid) ILIKE '%body%'
          OR pg_get_constraintdef(c.oid) ILIKE '%media_type%'
        )
    LOOP
      EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I', v_tbl, r.conname);
    END LOOP;
  END LOOP;
END $$;

ALTER TABLE public.comments
  ADD CONSTRAINT comments_media_type_check
  CHECK (media_type IS NULL OR media_type IN ('gif', 'sticker')),
  ADD CONSTRAINT comments_body_or_media_check
  CHECK ((char_length(trim(body)) >= 1 OR NULLIF(trim(media_url), '') IS NOT NULL) AND char_length(body) <= 500);

ALTER TABLE public.shoutbox_messages
  ADD CONSTRAINT shoutbox_media_type_check
  CHECK (media_type IS NULL OR media_type IN ('gif', 'sticker')),
  ADD CONSTRAINT shoutbox_body_or_media_check
  CHECK ((char_length(trim(body)) >= 1 OR NULLIF(trim(media_url), '') IS NOT NULL) AND char_length(body) <= 400);

ALTER TABLE public.trade_room_messages
  ADD CONSTRAINT trade_room_messages_media_type_check
  CHECK (media_type IS NULL OR media_type IN ('gif', 'sticker')),
  ADD CONSTRAINT trade_room_messages_body_or_media_check
  CHECK ((char_length(trim(body)) >= 1 OR NULLIF(trim(media_url), '') IS NOT NULL) AND char_length(body) <= 1000);

ALTER TABLE public.direct_messages
  ADD CONSTRAINT direct_messages_media_type_check
  CHECK (media_type IS NULL OR media_type IN ('gif', 'sticker')),
  ADD CONSTRAINT direct_messages_body_or_media_check
  CHECK ((char_length(trim(body)) >= 1 OR NULLIF(trim(media_url), '') IS NOT NULL) AND char_length(body) <= 1000);
