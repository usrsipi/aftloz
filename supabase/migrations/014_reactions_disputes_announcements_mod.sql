-- AFTLOZ Incremental Migration 014:
-- 1. Reactions overhaul: replace old emoji options with strictly 'like' | 'dislike'
-- 2. Feed Comment Likes table (comment_likes) + RLS + Realtime
-- 3. Verify Vault Fake Report Dispute Review Window + Counter-Report + Owner Resolution RPCs
-- 4. Live Site-Wide Announcements (site_announcements) + Owner Broadcast RPCs + Realtime
-- 5. Moderation Logs, Custom Duration RPC (removed kick), Account Delete Comment RPC, Manual Lobby Reset RPC
-- Run safely in Supabase SQL Editor after migrations 002..013.

-- ============================================================================
-- 1. Reactions Overhaul ('like' | 'dislike')
-- ============================================================================
DO $$
DECLARE
  r record;
BEGIN
  IF to_regclass('public.reactions') IS NOT NULL THEN
    -- Drop any existing emoji CHECK constraint before migrating values
    FOR r IN
      SELECT c.conname
      FROM pg_constraint c
      WHERE c.conrelid = 'public.reactions'::regclass
        AND c.contype = 'c'
        AND pg_get_constraintdef(c.oid) ILIKE '%emoji%'
    LOOP
      EXECUTE format('ALTER TABLE public.reactions DROP CONSTRAINT IF EXISTS %I', r.conname);
    END LOOP;

    -- Map legacy emojis cleanly into 'like' and 'dislike'
    UPDATE public.reactions
    SET emoji = 'like'
    WHERE emoji IN ('🔥', '💯', '🎧', '⚡');

    UPDATE public.reactions
    SET emoji = 'dislike'
    WHERE emoji IN ('😐', '💀', '🤡');

    DELETE FROM public.reactions
    WHERE emoji NOT IN ('like', 'dislike');

    -- Deduplicate after mapping so unique constraint on (track_id, user_id, provider, emoji) holds cleanly
    DELETE FROM public.reactions a
    USING public.reactions b
    WHERE a.ctid > b.ctid
      AND a.track_id = b.track_id
      AND a.user_id = b.user_id
      AND coalesce(a.provider, 'google') = coalesce(b.provider, 'google')
      AND a.emoji = b.emoji;

    ALTER TABLE public.reactions
      ADD CONSTRAINT reactions_emoji_check CHECK (emoji IN ('like', 'dislike'));
  END IF;
END $$;

-- ============================================================================
-- 2. Comment Likes Table (Feed Comments)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.comment_likes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  comment_id uuid NOT NULL REFERENCES public.comments(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  provider text NOT NULL CHECK (provider IN ('discord', 'google')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (comment_id, user_id, provider)
);

CREATE INDEX IF NOT EXISTS idx_comment_likes_comment_id
  ON public.comment_likes (comment_id);

ALTER TABLE public.comment_likes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can view comment likes" ON public.comment_likes;
CREATE POLICY "Anyone can view comment likes" ON public.comment_likes
  FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Non-blocked users can like comments" ON public.comment_likes;
CREATE POLICY "Non-blocked users can like comments" ON public.comment_likes
  FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND (NOT public.is_caller_blocked() OR public.is_caller_owner())
  );

DROP POLICY IF EXISTS "Users or owner can unlike comments" ON public.comment_likes;
CREATE POLICY "Users or owner can unlike comments" ON public.comment_likes
  FOR DELETE
  USING (auth.uid() = user_id OR public.is_caller_owner());

-- ============================================================================
-- 3. Verify Vault Fake Report Review Window & Counter-Report
-- ============================================================================
ALTER TABLE public.trade_rooms
  ADD COLUMN IF NOT EXISTS disputed_by_id uuid,
  ADD COLUMN IF NOT EXISTS disputed_by_provider text,
  ADD COLUMN IF NOT EXISTS dispute_reason text,
  ADD COLUMN IF NOT EXISTS disputed_at timestamptz,
  ADD COLUMN IF NOT EXISTS counter_disputed_by_id uuid,
  ADD COLUMN IF NOT EXISTS counter_disputed_by_provider text,
  ADD COLUMN IF NOT EXISTS counter_dispute_reason text,
  ADD COLUMN IF NOT EXISTS counter_disputed_at timestamptz;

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

  -- Explicit cancellation / End Trade: wipe vault tracks & lock room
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

  -- STEP 1 -> STEP 2: Mutual like on Step 1 -> Full-Track Vault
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

  -- STEP 3 -> STEP 4: Verify Vault with Fake Report Dispute Review Window
  IF OLD.stage = 'verify' THEN
    -- Freeze uploaded full track URLs & durations during verification
    NEW.owner_full_track_url := OLD.owner_full_track_url;
    NEW.requester_full_track_url := OLD.requester_full_track_url;
    NEW.owner_vault_duration_seconds := OLD.owner_vault_duration_seconds;
    NEW.requester_vault_duration_seconds := OLD.requester_vault_duration_seconds;

    -- Only Owner can clear an existing dispute
    IF OLD.disputed_by_id IS NOT NULL AND NEW.disputed_by_id IS NULL AND NOT public.is_caller_owner() THEN
      NEW.disputed_by_id := OLD.disputed_by_id;
      NEW.disputed_by_provider := OLD.disputed_by_provider;
      NEW.dispute_reason := OLD.dispute_reason;
      NEW.disputed_at := OLD.disputed_at;
    END IF;

    -- While a fake report dispute is active, keep room in 'verify' and block download unlock
    IF NEW.disputed_by_id IS NOT NULL THEN
      NEW.owner_verify_confirm := false;
      NEW.requester_verify_confirm := false;
      NEW.stage := 'verify';
      NEW.status := 'active';
      RETURN NEW;
    END IF;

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

-- Participant Fake Report & Counter-Report RPC (keeps room in 'verify' so reported partner sees banner + can counter-report)
CREATE OR REPLACE FUNCTION public.report_trade_fake(
  p_room_id uuid,
  p_provider text,
  p_reason text
)
RETURNS public.trade_rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_room public.trade_rooms;
  v_uid uuid := auth.uid();
  v_clean_reason text := left(trim(coalesce(p_reason, '')), 500);
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  IF char_length(v_clean_reason) < 3 THEN
    RAISE EXCEPTION 'Provide a clear reason (at least 3 characters).' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_room
  FROM public.trade_rooms
  WHERE id = p_room_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Trade room not found.' USING ERRCODE = 'P0002';
  END IF;

  IF NOT (
    (v_room.owner_id = v_uid AND v_room.owner_provider = p_provider) OR
    (v_room.requester_id = v_uid AND v_room.requester_provider = p_provider)
  ) THEN
    RAISE EXCEPTION 'Only trade participants can report this trade.' USING ERRCODE = '42501';
  END IF;

  IF v_room.status <> 'active' OR v_room.stage <> 'verify' THEN
    RAISE EXCEPTION 'Fake reports are only available while Verify Vault is active.' USING ERRCODE = 'P0001';
  END IF;

  IF v_room.disputed_by_id IS NULL THEN
    UPDATE public.trade_rooms
    SET disputed_by_id = v_uid,
        disputed_by_provider = p_provider,
        dispute_reason = v_clean_reason,
        disputed_at = now(),
        verify_reported_by = v_uid,
        verify_report_reason = v_clean_reason,
        owner_verify_confirm = false,
        requester_verify_confirm = false
    WHERE id = p_room_id
    RETURNING * INTO v_room;
    RETURN v_room;
  END IF;

  IF (v_room.disputed_by_id <> v_uid OR v_room.disputed_by_provider <> p_provider)
     AND v_room.counter_disputed_by_id IS NULL THEN
    UPDATE public.trade_rooms
    SET counter_disputed_by_id = v_uid,
        counter_disputed_by_provider = p_provider,
        counter_dispute_reason = v_clean_reason,
        counter_disputed_at = now(),
        owner_verify_confirm = false,
        requester_verify_confirm = false
    WHERE id = p_room_id
    RETURNING * INTO v_room;
    RETURN v_room;
  END IF;

  RAISE EXCEPTION 'You have already filed a report for this Verify Vault.' USING ERRCODE = 'P0001';
END;
$$;

REVOKE ALL ON FUNCTION public.report_trade_fake(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.report_trade_fake(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.report_trade_fake(uuid, text, text) TO service_role;

-- Owner Dispute Resolution RPC
CREATE OR REPLACE FUNCTION public.owner_resolve_trade_dispute(
  p_room_id uuid,
  p_action text
)
RETURNS public.trade_rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_room public.trade_rooms;
BEGIN
  IF NOT public.is_caller_owner() THEN
    RAISE EXCEPTION 'Access denied: Owner privileges required.' USING ERRCODE = '42501';
  END IF;

  IF p_action NOT IN ('cancel_refund', 'clear_dispute') THEN
    RAISE EXCEPTION 'Invalid dispute action.' USING ERRCODE = '22023';
  END IF;

  IF p_action = 'cancel_refund' THEN
    UPDATE public.trade_rooms
    SET status = 'cancelled',
        stage = 'cancelled',
        owner_verify_confirm = false,
        requester_verify_confirm = false
    WHERE id = p_room_id
    RETURNING * INTO v_room;
  ELSE
    UPDATE public.trade_rooms
    SET disputed_by_id = NULL,
        disputed_by_provider = NULL,
        dispute_reason = NULL,
        disputed_at = NULL,
        counter_disputed_by_id = NULL,
        counter_disputed_by_provider = NULL,
        counter_dispute_reason = NULL,
        counter_disputed_at = NULL,
        verify_reported_by = NULL,
        verify_report_reason = NULL,
        owner_verify_confirm = false,
        requester_verify_confirm = false
    WHERE id = p_room_id
    RETURNING * INTO v_room;
  END IF;

  RETURN v_room;
END;
$$;

REVOKE ALL ON FUNCTION public.owner_resolve_trade_dispute(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.owner_resolve_trade_dispute(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.owner_resolve_trade_dispute(uuid, text) TO service_role;

-- Expand notifications_type_check safely for trade_fake_report, comment_like, announcement
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications
  ADD CONSTRAINT notifications_type_check CHECK (
    type IN (
      'reaction',
      'comment',
      'reply',
      'comment_like',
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
      'trade_fake_report',
      'site_request',
      'announcement',
      'dm'
    )
  );

-- ============================================================================
-- 4. Site-Wide Live Announcements
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.site_announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message text NOT NULL CHECK (char_length(trim(message)) BETWEEN 2 AND 320),
  tone text NOT NULL DEFAULT 'gold' CHECK (tone IN ('gold', 'cyan', 'rose', 'emerald')),
  created_by_id uuid NOT NULL,
  created_by_provider text NOT NULL CHECK (created_by_provider IN ('discord', 'google')),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_site_announcements_active_created
  ON public.site_announcements (is_active, created_at DESC);

ALTER TABLE public.site_announcements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read announcements" ON public.site_announcements;
CREATE POLICY "Anyone can read announcements" ON public.site_announcements
  FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Owner can manage announcements" ON public.site_announcements;
CREATE POLICY "Owner can manage announcements" ON public.site_announcements
  FOR ALL
  USING (public.is_caller_owner())
  WITH CHECK (public.is_caller_owner());

CREATE OR REPLACE FUNCTION public.owner_publish_announcement(
  p_message text,
  p_tone text DEFAULT 'gold',
  p_provider text DEFAULT 'google'
)
RETURNS public.site_announcements
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_clean text := left(trim(coalesce(p_message, '')), 320);
  v_tone text := CASE WHEN p_tone IN ('gold', 'cyan', 'rose', 'emerald') THEN p_tone ELSE 'gold' END;
  v_prov text := CASE WHEN p_provider IN ('discord', 'google') THEN p_provider ELSE 'google' END;
  v_row public.site_announcements;
BEGIN
  IF NOT public.is_caller_owner() THEN
    RAISE EXCEPTION 'Access denied: Owner privileges required.' USING ERRCODE = '42501';
  END IF;

  IF char_length(v_clean) < 2 THEN
    RAISE EXCEPTION 'Announcement must be at least 2 characters.' USING ERRCODE = '22023';
  END IF;

  UPDATE public.site_announcements
  SET is_active = false
  WHERE is_active = true;

  INSERT INTO public.site_announcements (message, tone, created_by_id, created_by_provider, is_active)
  VALUES (v_clean, v_tone, auth.uid(), v_prov, true)
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION public.owner_clear_announcements()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  IF NOT public.is_caller_owner() THEN
    RAISE EXCEPTION 'Access denied: Owner privileges required.' USING ERRCODE = '42501';
  END IF;

  UPDATE public.site_announcements
  SET is_active = false
  WHERE is_active = true;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.owner_publish_announcement(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.owner_publish_announcement(text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.owner_publish_announcement(text, text, text) TO service_role;

REVOKE ALL ON FUNCTION public.owner_clear_announcements() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.owner_clear_announcements() TO authenticated;
GRANT EXECUTE ON FUNCTION public.owner_clear_announcements() TO service_role;

-- ============================================================================
-- 5. Moderation Logs, Custom Duration Moderation RPC, Delete Account Comment & Manual Lobby Reset
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.moderation_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid NOT NULL,
  target_id uuid NOT NULL,
  target_provider text NOT NULL,
  target_username text,
  action text NOT NULL CHECK (action IN ('timeout', 'temp_ban', 'clear', 'delete_account')),
  duration_seconds bigint,
  until_at timestamptz,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_moderation_logs_created_at
  ON public.moderation_logs (created_at DESC);

ALTER TABLE public.moderation_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Owner can view moderation logs" ON public.moderation_logs;
CREATE POLICY "Owner can view moderation logs" ON public.moderation_logs
  FOR SELECT
  USING (public.is_caller_owner());

DROP POLICY IF EXISTS "Owner can insert moderation logs" ON public.moderation_logs;
CREATE POLICY "Owner can insert moderation logs" ON public.moderation_logs
  FOR INSERT
  WITH CHECK (public.is_caller_owner());

CREATE OR REPLACE FUNCTION public.owner_moderate_user(
  p_target_id uuid,
  p_target_provider text,
  p_mode text,
  p_duration_seconds bigint DEFAULT NULL,
  p_reason text DEFAULT NULL
)
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_target public.profiles;
  v_until timestamptz := NULL;
  v_clean_reason text := NULLIF(left(trim(coalesce(p_reason, '')), 400), '');
BEGIN
  IF NOT public.is_caller_owner() THEN
    RAISE EXCEPTION 'Access denied: Owner privileges required.' USING ERRCODE = '42501';
  END IF;

  IF p_mode NOT IN ('timeout', 'temp_ban', 'clear') THEN
    RAISE EXCEPTION 'Invalid moderation mode.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_target
  FROM public.profiles
  WHERE id = p_target_id
    AND provider = p_target_provider
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target account not found.' USING ERRCODE = 'P0002';
  END IF;

  IF v_target.is_owner = true OR v_target.id = auth.uid() THEN
    RAISE EXCEPTION 'Cannot moderate the owner account.' USING ERRCODE = '42501';
  END IF;

  IF p_mode = 'clear' THEN
    UPDATE public.profiles
    SET timeout_until = NULL,
        timeout_reason = NULL,
        banned_until = NULL,
        is_banned_permanently = false,
        ban_reason = NULL
    WHERE id = p_target_id
      AND provider = p_target_provider;

    INSERT INTO public.moderation_logs (actor_id, target_id, target_provider, target_username, action, reason)
    VALUES (auth.uid(), p_target_id, p_target_provider, v_target.username, 'clear', v_clean_reason);

    RETURN NULL;
  END IF;

  IF p_duration_seconds IS NULL OR p_duration_seconds < 10 OR p_duration_seconds > 315360000 THEN
    RAISE EXCEPTION 'Duration must be between 10 seconds and 10 years.' USING ERRCODE = '22023';
  END IF;

  v_until := now() + make_interval(secs => p_duration_seconds::double precision);

  IF p_mode = 'timeout' THEN
    UPDATE public.profiles
    SET timeout_until = v_until,
        timeout_reason = v_clean_reason
    WHERE id = p_target_id
      AND provider = p_target_provider;
  ELSE
    UPDATE public.profiles
    SET banned_until = v_until,
        is_banned_permanently = false,
        ban_reason = v_clean_reason
    WHERE id = p_target_id
      AND provider = p_target_provider;
  END IF;

  INSERT INTO public.moderation_logs (
    actor_id, target_id, target_provider, target_username, action, duration_seconds, until_at, reason
  )
  VALUES (
    auth.uid(), p_target_id, p_target_provider, v_target.username, p_mode, p_duration_seconds, v_until, v_clean_reason
  );

  RETURN v_until;
END;
$$;

CREATE OR REPLACE FUNCTION public.owner_delete_account_with_reason(
  p_target_id uuid,
  p_target_provider text,
  p_comment text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_target public.profiles;
  v_clean_comment text := NULLIF(left(trim(coalesce(p_comment, '')), 500), '');
BEGIN
  IF NOT public.is_caller_owner() THEN
    RAISE EXCEPTION 'Access denied: Owner privileges required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_target
  FROM public.profiles
  WHERE id = p_target_id
    AND provider = p_target_provider
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target account not found.' USING ERRCODE = 'P0002';
  END IF;

  IF v_target.is_owner = true OR v_target.id = auth.uid() THEN
    RAISE EXCEPTION 'Cannot delete the owner account.' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.moderation_logs (
    actor_id, target_id, target_provider, target_username, action, reason
  )
  VALUES (
    auth.uid(), p_target_id, p_target_provider, v_target.username, 'delete_account', v_clean_comment
  );

  DELETE FROM public.comment_likes WHERE user_id = p_target_id AND provider = p_target_provider;
  DELETE FROM public.reactions WHERE user_id = p_target_id AND provider = p_target_provider;
  DELETE FROM public.comments WHERE user_id = p_target_id AND provider = p_target_provider;
  DELETE FROM public.tracks WHERE user_id = p_target_id AND provider = p_target_provider;
  DELETE FROM public.crew_memberships WHERE user_id = p_target_id AND provider = p_target_provider;
  DELETE FROM public.trade_offers
  WHERE (sender_id = p_target_id AND sender_provider = p_target_provider)
     OR (recipient_id = p_target_id AND recipient_provider = p_target_provider);
  DELETE FROM public.shoutbox_messages WHERE user_id = p_target_id AND provider = p_target_provider;
  DELETE FROM public.trade_bounties WHERE user_id = p_target_id AND provider = p_target_provider;
  DELETE FROM public.profiles WHERE id = p_target_id AND provider = p_target_provider AND is_owner = false;

  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.owner_reset_lobby_chat()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_deleted integer := 0;
BEGIN
  IF NOT public.is_caller_owner() THEN
    RAISE EXCEPTION 'Access denied: Owner privileges required.' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.shoutbox_messages;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  RETURN v_deleted;
END;
$$;

REVOKE ALL ON FUNCTION public.owner_moderate_user(uuid, text, text, bigint, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.owner_moderate_user(uuid, text, text, bigint, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.owner_moderate_user(uuid, text, text, bigint, text) TO service_role;

REVOKE ALL ON FUNCTION public.owner_delete_account_with_reason(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.owner_delete_account_with_reason(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.owner_delete_account_with_reason(uuid, text, text) TO service_role;

REVOKE ALL ON FUNCTION public.owner_reset_lobby_chat() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.owner_reset_lobby_chat() TO authenticated;
GRANT EXECUTE ON FUNCTION public.owner_reset_lobby_chat() TO service_role;

-- ============================================================================
-- 6. Realtime Publication Updates
-- ============================================================================
ALTER TABLE public.comment_likes REPLICA IDENTITY FULL;
ALTER TABLE public.site_announcements REPLICA IDENTITY FULL;

DO $$
DECLARE
  v_table text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH v_table IN ARRAY ARRAY['comment_likes', 'site_announcements']
    LOOP
      BEGIN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_table);
      EXCEPTION WHEN duplicate_object THEN
        NULL;
      END;
    END LOOP;
  END IF;
END $$;
