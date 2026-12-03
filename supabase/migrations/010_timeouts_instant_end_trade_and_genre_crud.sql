-- Migration 010: Timeouts, Instant End Trade, Mystery Mode, Genre CRUD, Cover Themes & Community Features

-- ============================================================================
-- 1. Profile Columns (Timeouts + Daily Streaks) & Track Columns (Covers)
-- ============================================================================
ALTER TABLE IF EXISTS public.profiles
  ADD COLUMN IF NOT EXISTS timeout_until timestamptz,
  ADD COLUMN IF NOT EXISTS timeout_reason text,
  ADD COLUMN IF NOT EXISTS streak_days integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_active_date date;

-- Clear deprecated permanent ban flag for users whose timed ban has expired
UPDATE public.profiles
SET is_banned_permanently = false
WHERE is_banned_permanently = true
  AND banned_until IS NOT NULL;

ALTER TABLE IF EXISTS public.tracks
  ADD COLUMN IF NOT EXISTS cover_url text,
  ADD COLUMN IF NOT EXISTS cover_theme text;

ALTER TABLE IF EXISTS public.trade_offers
  ADD COLUMN IF NOT EXISTS is_mystery_trade boolean NOT NULL DEFAULT false;

ALTER TABLE IF EXISTS public.trade_rooms
  ADD COLUMN IF NOT EXISTS is_mystery_trade boolean NOT NULL DEFAULT false;

-- ============================================================================
-- 2. Moderation Helper Functions (Temp Ban + Timeout Mute) & RLS
-- ============================================================================
CREATE OR REPLACE FUNCTION public.is_caller_banned()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND is_owner = false
      AND banned_until IS NOT NULL
      AND banned_until > now()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_caller_timed_out()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND is_owner = false
      AND timeout_until IS NOT NULL
      AND timeout_until > now()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_caller_blocked()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_caller_banned() OR public.is_caller_timed_out();
$$;

REVOKE ALL ON FUNCTION public.is_caller_banned() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_caller_banned() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_caller_banned() TO service_role;

REVOKE ALL ON FUNCTION public.is_caller_timed_out() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_caller_timed_out() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_caller_timed_out() TO service_role;

REVOKE ALL ON FUNCTION public.is_caller_blocked() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_caller_blocked() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_caller_blocked() TO service_role;

-- Enforce block (banned OR timed out) on all write/interaction INSERTs
DROP POLICY IF EXISTS "Block banned users inserting tracks" ON public.tracks;
CREATE POLICY "Block banned users inserting tracks" ON public.tracks
  AS RESTRICTIVE FOR INSERT
  WITH CHECK (NOT public.is_caller_blocked() OR public.is_caller_owner());

DROP POLICY IF EXISTS "Block banned users updating tracks" ON public.tracks;
CREATE POLICY "Block banned users updating tracks" ON public.tracks
  AS RESTRICTIVE FOR UPDATE
  USING (NOT public.is_caller_banned() OR public.is_caller_owner())
  WITH CHECK (NOT public.is_caller_banned() OR public.is_caller_owner());

DROP POLICY IF EXISTS "Block banned users inserting reactions" ON public.reactions;
CREATE POLICY "Block banned users inserting reactions" ON public.reactions
  AS RESTRICTIVE FOR INSERT
  WITH CHECK (NOT public.is_caller_blocked() OR public.is_caller_owner());

DROP POLICY IF EXISTS "Block banned users inserting comments" ON public.comments;
CREATE POLICY "Block banned users inserting comments" ON public.comments
  AS RESTRICTIVE FOR INSERT
  WITH CHECK (NOT public.is_caller_blocked() OR public.is_caller_owner());

DROP POLICY IF EXISTS "Block banned users inserting dms" ON public.direct_messages;
CREATE POLICY "Block banned users inserting dms" ON public.direct_messages
  AS RESTRICTIVE FOR INSERT
  WITH CHECK (NOT public.is_caller_blocked() OR public.is_caller_owner());

DROP POLICY IF EXISTS "Block banned users inserting friendships" ON public.friendships;
CREATE POLICY "Block banned users inserting friendships" ON public.friendships
  AS RESTRICTIVE FOR INSERT
  WITH CHECK (NOT public.is_caller_blocked() OR public.is_caller_owner());

DROP POLICY IF EXISTS "Block banned users inserting crew requests" ON public.crew_requests;
CREATE POLICY "Block banned users inserting crew requests" ON public.crew_requests
  AS RESTRICTIVE FOR INSERT
  WITH CHECK (NOT public.is_caller_blocked() OR public.is_caller_owner());

DROP POLICY IF EXISTS "Block banned users inserting genre requests" ON public.genre_requests;
CREATE POLICY "Block banned users inserting genre requests" ON public.genre_requests
  AS RESTRICTIVE FOR INSERT
  WITH CHECK (NOT public.is_caller_blocked() OR public.is_caller_owner());

DROP POLICY IF EXISTS "Block banned users inserting genre suggestions" ON public.genre_suggestions;
CREATE POLICY "Block banned users inserting genre suggestions" ON public.genre_suggestions
  AS RESTRICTIVE FOR INSERT
  WITH CHECK (NOT public.is_caller_blocked() OR public.is_caller_owner());

DROP POLICY IF EXISTS "Block blocked users inserting trade offers" ON public.trade_offers;
CREATE POLICY "Block blocked users inserting trade offers" ON public.trade_offers
  AS RESTRICTIVE FOR INSERT
  WITH CHECK (NOT public.is_caller_blocked() OR public.is_caller_owner());

DROP POLICY IF EXISTS "Block blocked users inserting trade rooms" ON public.trade_rooms;
CREATE POLICY "Block blocked users inserting trade rooms" ON public.trade_rooms
  AS RESTRICTIVE FOR INSERT
  WITH CHECK (NOT public.is_caller_blocked() OR public.is_caller_owner());

DROP POLICY IF EXISTS "Block blocked users inserting room offers" ON public.trade_room_offers;
CREATE POLICY "Block blocked users inserting room offers" ON public.trade_room_offers
  AS RESTRICTIVE FOR INSERT
  WITH CHECK (NOT public.is_caller_blocked() OR public.is_caller_owner());

DROP POLICY IF EXISTS "Block blocked users inserting duel chat" ON public.trade_room_messages;
CREATE POLICY "Block blocked users inserting duel chat" ON public.trade_room_messages
  AS RESTRICTIVE FOR INSERT
  WITH CHECK (NOT public.is_caller_blocked() OR public.is_caller_owner());

DROP POLICY IF EXISTS "Block blocked users inserting site requests" ON public.site_requests;
CREATE POLICY "Block blocked users inserting site requests" ON public.site_requests
  AS RESTRICTIVE FOR INSERT
  WITH CHECK (NOT public.is_caller_blocked() OR public.is_caller_owner());

-- ============================================================================
-- 3. Instant 1-Click End Trade & Stage 3 Reveal Transition
-- ============================================================================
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

  -- Instant 1-click End Trade OR mutual cancel -> cancel immediately + 2-minute expiry
  IF NEW.status = 'cancelled'
     OR NEW.stage = 'cancelled'
     OR (NEW.requester_cancel = true AND NEW.owner_cancel = true) THEN
    NEW.status := 'cancelled';
    NEW.stage := 'cancelled';
    NEW.completed_at := COALESCE(OLD.completed_at, now());
    NEW.expires_at := now() + interval '2 minutes';
    RETURN NEW;
  END IF;

  -- Prevent reverting stage or demo lock-ins once vault has been entered
  IF OLD.stage IN ('vault', 'revealed') THEN
    NEW.stage := OLD.stage;
    NEW.requester_lock_in := true;
    NEW.owner_lock_in := true;
    NEW.accepted_offer_id := OLD.accepted_offer_id;
  END IF;

  -- Stage 1 -> Stage 2: Mutual "Like Demo" unlocks Full-Track Vault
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
-- 4. Owner Direct Genre CRUD RPCs
-- ============================================================================
CREATE OR REPLACE FUNCTION public.owner_add_genre(target_name text)
RETURNS public.genres
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_clean text := trim(coalesce(target_name, ''));
  v_row public.genres;
BEGIN
  IF NOT public.is_caller_owner() THEN
    RAISE EXCEPTION 'Access denied: Owner privileges required.' USING ERRCODE = '42501';
  END IF;

  IF char_length(v_clean) < 2 OR char_length(v_clean) > 40 THEN
    RAISE EXCEPTION 'Genre name must be between 2 and 40 characters.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_row
  FROM public.genres
  WHERE lower(name) = lower(v_clean)
  LIMIT 1;

  IF v_row.id IS NOT NULL THEN
    RETURN v_row;
  END IF;

  INSERT INTO public.genres (name)
  VALUES (v_clean)
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION public.owner_delete_genre(target_name text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_clean text := trim(coalesce(target_name, ''));
BEGIN
  IF NOT public.is_caller_owner() THEN
    RAISE EXCEPTION 'Access denied: Owner privileges required.' USING ERRCODE = '42501';
  END IF;

  IF v_clean = '' OR lower(v_clean) = 'undetermined' THEN
    RETURN false;
  END IF;

  UPDATE public.tracks
  SET genre = 'Undetermined'
  WHERE lower(coalesce(genre, '')) = lower(v_clean);

  DELETE FROM public.genres
  WHERE lower(name) = lower(v_clean);

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.owner_add_genre(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.owner_add_genre(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.owner_add_genre(text) TO service_role;

REVOKE ALL ON FUNCTION public.owner_delete_genre(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.owner_delete_genre(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.owner_delete_genre(text) TO service_role;

-- ============================================================================
-- 5. Daily Visit Streak RPC
-- ============================================================================
CREATE OR REPLACE FUNCTION public.record_daily_streak(p_provider text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_today date := (now() AT TIME ZONE 'utc')::date;
  v_last date;
  v_streak integer;
  v_next integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN 0;
  END IF;

  SELECT last_active_date, streak_days
  INTO v_last, v_streak
  FROM public.profiles
  WHERE id = auth.uid()
    AND provider = p_provider
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  IF v_last = v_today THEN
    RETURN GREATEST(1, coalesce(v_streak, 1));
  ELSIF v_last = v_today - 1 THEN
    v_next := GREATEST(1, coalesce(v_streak, 0)) + 1;
  ELSE
    v_next := 1;
  END IF;

  UPDATE public.profiles
  SET streak_days = v_next,
      last_active_date = v_today
  WHERE id = auth.uid()
    AND provider = p_provider;

  RETURN v_next;
END;
$$;

REVOKE ALL ON FUNCTION public.record_daily_streak(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_daily_streak(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_daily_streak(text) TO service_role;

-- ============================================================================
-- 6. Public Duel Spectating + Votes, Global Shoutbox, Bounty Board & Sound Clash
-- ============================================================================
DROP POLICY IF EXISTS "Anyone can spectate trade rooms" ON public.trade_rooms;
CREATE POLICY "Anyone can spectate trade rooms" ON public.trade_rooms
  FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Anyone can view duel stage offers" ON public.trade_room_offers;
CREATE POLICY "Anyone can view duel stage offers" ON public.trade_room_offers
  FOR SELECT
  USING (true);

CREATE TABLE IF NOT EXISTS public.trade_duel_votes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.trade_rooms(id) ON DELETE CASCADE,
  voter_id uuid NOT NULL,
  voter_provider text NOT NULL CHECK (voter_provider IN ('discord', 'google')),
  voted_side text NOT NULL CHECK (voted_side IN ('owner', 'requester')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (room_id, voter_id, voter_provider)
);

ALTER TABLE public.trade_duel_votes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read duel votes" ON public.trade_duel_votes;
CREATE POLICY "Anyone can read duel votes" ON public.trade_duel_votes
  FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Non-blocked users can vote on duels" ON public.trade_duel_votes;
CREATE POLICY "Non-blocked users can vote on duels" ON public.trade_duel_votes
  FOR INSERT
  WITH CHECK (
    auth.uid() = voter_id
    AND (NOT public.is_caller_blocked() OR public.is_caller_owner())
  );

DROP POLICY IF EXISTS "Voters can update or change duel vote" ON public.trade_duel_votes;
CREATE POLICY "Voters can update or change duel vote" ON public.trade_duel_votes
  FOR UPDATE
  USING (auth.uid() = voter_id)
  WITH CHECK (
    auth.uid() = voter_id
    AND (NOT public.is_caller_blocked() OR public.is_caller_owner())
  );

DROP POLICY IF EXISTS "Voters or owner can delete duel vote" ON public.trade_duel_votes;
CREATE POLICY "Voters or owner can delete duel vote" ON public.trade_duel_votes
  FOR DELETE
  USING (auth.uid() = voter_id OR public.is_caller_owner());

-- Global Lobby Shoutbox
CREATE TABLE IF NOT EXISTS public.shoutbox_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  provider text NOT NULL CHECK (provider IN ('discord', 'google')),
  body text NOT NULL CHECK (char_length(trim(body)) BETWEEN 1 AND 300),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_shoutbox_messages_created_at
  ON public.shoutbox_messages (created_at DESC);

ALTER TABLE public.shoutbox_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read shoutbox" ON public.shoutbox_messages;
CREATE POLICY "Anyone can read shoutbox" ON public.shoutbox_messages
  FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Non-blocked users can post shoutbox" ON public.shoutbox_messages;
CREATE POLICY "Non-blocked users can post shoutbox" ON public.shoutbox_messages
  FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND (NOT public.is_caller_blocked() OR public.is_caller_owner())
  );

DROP POLICY IF EXISTS "Sender or owner can delete shoutbox message" ON public.shoutbox_messages;
CREATE POLICY "Sender or owner can delete shoutbox message" ON public.shoutbox_messages
  FOR DELETE
  USING (auth.uid() = user_id OR public.is_caller_owner());

-- Trade "Want List" (Bounty Board)
CREATE TABLE IF NOT EXISTS public.trade_bounties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  provider text NOT NULL CHECK (provider IN ('discord', 'google')),
  looking_for text NOT NULL CHECK (char_length(trim(looking_for)) BETWEEN 2 AND 160),
  offering_summary text NOT NULL CHECK (char_length(trim(offering_summary)) BETWEEN 2 AND 160),
  offering_track_id uuid REFERENCES public.tracks(id) ON DELETE SET NULL,
  genre text NOT NULL DEFAULT 'Undetermined',
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'fulfilled')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_trade_bounties_created_at
  ON public.trade_bounties (created_at DESC);

ALTER TABLE public.trade_bounties ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read trade bounties" ON public.trade_bounties;
CREATE POLICY "Anyone can read trade bounties" ON public.trade_bounties
  FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Non-blocked users can post trade bounties" ON public.trade_bounties;
CREATE POLICY "Non-blocked users can post trade bounties" ON public.trade_bounties
  FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND (NOT public.is_caller_blocked() OR public.is_caller_owner())
  );

DROP POLICY IF EXISTS "Creator or owner can update trade bounties" ON public.trade_bounties;
CREATE POLICY "Creator or owner can update trade bounties" ON public.trade_bounties
  FOR UPDATE
  USING (auth.uid() = user_id OR public.is_caller_owner())
  WITH CHECK (auth.uid() = user_id OR public.is_caller_owner());

DROP POLICY IF EXISTS "Creator or owner can delete trade bounties" ON public.trade_bounties;
CREATE POLICY "Creator or owner can delete trade bounties" ON public.trade_bounties
  FOR DELETE
  USING (auth.uid() = user_id OR public.is_caller_owner());

-- Weekly Sound Clash ("Friday Clash")
CREATE TABLE IF NOT EXISTS public.clash_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  week_key text NOT NULL,
  track_id uuid NOT NULL REFERENCES public.tracks(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  provider text NOT NULL CHECK (provider IN ('discord', 'google')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (week_key, user_id, provider)
);

CREATE TABLE IF NOT EXISTS public.clash_votes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  week_key text NOT NULL,
  entry_id uuid NOT NULL REFERENCES public.clash_entries(id) ON DELETE CASCADE,
  voter_id uuid NOT NULL,
  voter_provider text NOT NULL CHECK (voter_provider IN ('discord', 'google')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (week_key, voter_id, voter_provider)
);

ALTER TABLE public.clash_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clash_votes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can view clash entries" ON public.clash_entries;
CREATE POLICY "Anyone can view clash entries" ON public.clash_entries
  FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Non-blocked users can submit clash entry" ON public.clash_entries;
CREATE POLICY "Non-blocked users can submit clash entry" ON public.clash_entries
  FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND (NOT public.is_caller_blocked() OR public.is_caller_owner())
  );

DROP POLICY IF EXISTS "Creator or owner can delete clash entry" ON public.clash_entries;
CREATE POLICY "Creator or owner can delete clash entry" ON public.clash_entries
  FOR DELETE
  USING (auth.uid() = user_id OR public.is_caller_owner());

DROP POLICY IF EXISTS "Anyone can view clash votes" ON public.clash_votes;
CREATE POLICY "Anyone can view clash votes" ON public.clash_votes
  FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Non-blocked users can vote in clash" ON public.clash_votes;
CREATE POLICY "Non-blocked users can vote in clash" ON public.clash_votes
  FOR INSERT
  WITH CHECK (
    auth.uid() = voter_id
    AND (NOT public.is_caller_blocked() OR public.is_caller_owner())
  );

DROP POLICY IF EXISTS "Voter or owner can remove clash vote" ON public.clash_votes;
CREATE POLICY "Voter or owner can remove clash vote" ON public.clash_votes
  FOR DELETE
  USING (auth.uid() = voter_id OR public.is_caller_owner());

-- ============================================================================
-- 7. Realtime Publication + REPLICA IDENTITY FULL
-- ============================================================================
ALTER TABLE public.trade_duel_votes REPLICA IDENTITY FULL;
ALTER TABLE public.shoutbox_messages REPLICA IDENTITY FULL;
ALTER TABLE public.trade_bounties REPLICA IDENTITY FULL;
ALTER TABLE public.clash_entries REPLICA IDENTITY FULL;
ALTER TABLE public.clash_votes REPLICA IDENTITY FULL;

DO $$
DECLARE
  v_table text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'trade_duel_votes',
    'shoutbox_messages',
    'trade_bounties',
    'clash_entries',
    'clash_votes'
  ]
  LOOP
    BEGIN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_table);
    EXCEPTION WHEN duplicate_object THEN
      NULL;
    END;
  END LOOP;
END $$;
