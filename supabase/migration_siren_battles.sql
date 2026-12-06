-- ============================================================================
-- AFTLOZ Safe Standalone Migration: Siren Battles + Owner Handle Bypass
-- Run directly in Supabase SQL Editor — ZERO data loss, completely idempotent.
-- ============================================================================

-- 1. Owner @handle cooldown bypass (keeps 7-day cooldown for regular members)
CREATE OR REPLACE FUNCTION public.enforce_handle_cooldown()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF OLD.username IS NOT NULL
     AND NEW.username IS DISTINCT FROM OLD.username
     AND LOWER(COALESCE(NEW.username, '')) <> LOWER(OLD.username) THEN
    IF OLD.handle_changed_at IS NOT NULL
       AND OLD.handle_changed_at + interval '7 days' > now()
       AND NOT COALESCE(NEW.is_owner, false)
       AND NOT COALESCE(OLD.is_owner, false)
       AND NOT public.is_current_user_owner() THEN
      RAISE EXCEPTION 'Your @handle can only be changed once every 7 days.' USING ERRCODE = 'P0001';
    END IF;
    NEW.handle_changed_at := now();
  ELSIF OLD.username IS NULL AND NEW.username IS NOT NULL AND NEW.handle_changed_at IS NULL THEN
    NEW.handle_changed_at := now();
  END IF;
  RETURN NEW;
END;
$$;

-- 2. Siren Battle Rooms table
CREATE TABLE IF NOT EXISTS public.siren_battle_rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_code text NOT NULL UNIQUE,
  title text NOT NULL DEFAULT 'Siren Battle Arena',
  host_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  host_provider text NOT NULL DEFAULT 'google' CHECK (host_provider IN ('discord', 'google')),
  host_name text,
  player_a_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  player_a_provider text CHECK (player_a_provider IS NULL OR player_a_provider IN ('discord', 'google')),
  player_a_name text,
  player_a_track_url text,
  player_a_track_title text,
  player_b_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  player_b_provider text CHECK (player_b_provider IS NULL OR player_b_provider IN ('discord', 'google')),
  player_b_name text,
  player_b_track_url text,
  player_b_track_title text,
  referee_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  referee_provider text CHECK (referee_provider IS NULL OR referee_provider IN ('discord', 'google')),
  referee_name text,
  require_referee boolean NOT NULL DEFAULT false,
  voting_enabled boolean NOT NULL DEFAULT true,
  allow_audience boolean NOT NULL DEFAULT true,
  structured_rounds boolean NOT NULL DEFAULT true,
  current_round text NOT NULL DEFAULT 'clearest' CHECK (current_round IN ('clearest', 'best_song', 'best_bass', 'drown_out', 'freestyle')),
  round_winners jsonb NOT NULL DEFAULT '{}'::jsonb,
  winner_side text CHECK (winner_side IS NULL OR winner_side IN ('A', 'B')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'live', 'finished')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_siren_battle_rooms_code ON public.siren_battle_rooms (room_code);
CREATE INDEX IF NOT EXISTS idx_siren_battle_rooms_updated ON public.siren_battle_rooms (updated_at DESC);

-- 3. Siren Battle Votes table
CREATE TABLE IF NOT EXISTS public.siren_battle_votes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.siren_battle_rooms(id) ON DELETE CASCADE,
  round_key text NOT NULL DEFAULT 'clearest',
  voter_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  voter_provider text NOT NULL DEFAULT 'google' CHECK (voter_provider IN ('discord', 'google')),
  side text NOT NULL CHECK (side IN ('A', 'B')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (room_id, round_key, voter_id, voter_provider)
);

CREATE INDEX IF NOT EXISTS idx_siren_battle_votes_room ON public.siren_battle_votes (room_id, round_key);

-- 4. Enable Row Level Security & Policies
ALTER TABLE public.siren_battle_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.siren_battle_votes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "siren_rooms_select_all" ON public.siren_battle_rooms;
CREATE POLICY "siren_rooms_select_all" ON public.siren_battle_rooms FOR SELECT USING (true);

DROP POLICY IF EXISTS "siren_rooms_insert_auth" ON public.siren_battle_rooms;
CREATE POLICY "siren_rooms_insert_auth" ON public.siren_battle_rooms
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = host_id AND NOT public.is_user_banned(auth.uid()));

DROP POLICY IF EXISTS "siren_rooms_update_auth" ON public.siren_battle_rooms;
CREATE POLICY "siren_rooms_update_auth" ON public.siren_battle_rooms
  FOR UPDATE TO authenticated
  USING (auth.uid() IS NOT NULL AND NOT public.is_user_banned(auth.uid()))
  WITH CHECK (auth.uid() IS NOT NULL AND NOT public.is_user_banned(auth.uid()));

DROP POLICY IF EXISTS "siren_rooms_delete_host_or_owner" ON public.siren_battle_rooms;
CREATE POLICY "siren_rooms_delete_host_or_owner" ON public.siren_battle_rooms
  FOR DELETE TO authenticated
  USING (auth.uid() = host_id OR public.is_current_user_owner());

DROP POLICY IF EXISTS "siren_votes_select_all" ON public.siren_battle_votes;
CREATE POLICY "siren_votes_select_all" ON public.siren_battle_votes FOR SELECT USING (true);

DROP POLICY IF EXISTS "siren_votes_insert_own" ON public.siren_battle_votes;
CREATE POLICY "siren_votes_insert_own" ON public.siren_battle_votes
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = voter_id AND NOT public.is_user_banned(auth.uid()));

DROP POLICY IF EXISTS "siren_votes_update_own" ON public.siren_battle_votes;
CREATE POLICY "siren_votes_update_own" ON public.siren_battle_votes
  FOR UPDATE TO authenticated
  USING (auth.uid() = voter_id)
  WITH CHECK (auth.uid() = voter_id);

DROP POLICY IF EXISTS "siren_votes_delete_own_or_owner" ON public.siren_battle_votes;
CREATE POLICY "siren_votes_delete_own_or_owner" ON public.siren_battle_votes
  FOR DELETE TO authenticated
  USING (auth.uid() = voter_id OR public.is_current_user_owner());

-- 5. Enable Realtime replication idempotently
ALTER TABLE public.siren_battle_rooms REPLICA IDENTITY FULL;
ALTER TABLE public.siren_battle_votes REPLICA IDENTITY FULL;

DO $$
DECLARE
  v_table text;
  v_tables text[] := ARRAY['siren_battle_rooms', 'siren_battle_votes'];
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH v_table IN ARRAY v_tables LOOP
      IF NOT EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = v_table
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_table);
      END IF;
    END LOOP;
  END IF;
END $$;
