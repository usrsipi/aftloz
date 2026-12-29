-- ============================================================================
-- AFTLOZ Complete From-Scratch PostgreSQL / Supabase Schema
-- Run this single file in the Supabase SQL Editor on a fresh database.
-- Idempotent where safe; creates all tables, indexes, triggers, RLS, RPCs,
-- realtime publications, and storage buckets in one clean execution.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. CORE TABLES
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider text NOT NULL DEFAULT 'google' CHECK (provider IN ('discord', 'google')),
  username text,
  display_name text,
  handle_changed_at timestamptz,
  discord_accent_color text,
  avatar_url text,
  banner_url text,
  banner_position_y integer DEFAULT 50,
  is_owner boolean NOT NULL DEFAULT false,
  is_vip boolean NOT NULL DEFAULT false,
  successful_trades_count integer NOT NULL DEFAULT 0,
  crew_id uuid,
  banned_until timestamptz,
  is_banned_permanently boolean NOT NULL DEFAULT false,
  ban_reason text,
  timeout_until timestamptz,
  timeout_reason text,
  streak_days integer NOT NULL DEFAULT 0,
  last_active_date date,
  country_code text,
  bio text,
  youtube_url text,
  tiktok_url text,
  discord_handle text,
  instagram_url text,
  roblox_url text,
  auth_provider text,
  provider_user_id text,
  og_site_shared_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id, provider)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_username_lower
  ON public.profiles (LOWER(username))
  WHERE username IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.crew_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  requester_provider text NOT NULL DEFAULT 'google' CHECK (requester_provider IN ('discord', 'google')),
  crew_name text NOT NULL,
  crew_tag text,
  crew_location text DEFAULT '',
  crew_type text NOT NULL DEFAULT 'both' CHECK (crew_type IN ('bass', 'siren', 'both')),
  description text NOT NULL DEFAULT '',
  logo_url text,
  logo_public_id text,
  proof_video_url text,
  proof_video_public_id text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.table_constraints
    WHERE constraint_schema = 'public'
      AND table_name = 'profiles'
      AND constraint_name = 'profiles_crew_id_fkey'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_crew_id_fkey
      FOREIGN KEY (crew_id) REFERENCES public.crew_requests(id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.crew_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  crew_id uuid NOT NULL REFERENCES public.crew_requests(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider text NOT NULL DEFAULT 'google' CHECK (provider IN ('discord', 'google')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, provider)
);

CREATE TABLE IF NOT EXISTS public.crew_edit_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  crew_id uuid NOT NULL REFERENCES public.crew_requests(id) ON DELETE CASCADE,
  crew_name text NOT NULL,
  requester_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  requester_provider text NOT NULL DEFAULT 'google' CHECK (requester_provider IN ('discord', 'google')),
  edit_field text NOT NULL CHECK (edit_field IN ('crew_name', 'crew_logo', 'crew_type', 'crew_location', 'description', 'other')),
  proposed_value text NOT NULL DEFAULT '',
  proposed_logo_url text,
  proposed_logo_public_id text,
  reason_note text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.genres (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_genres_name_lower
  ON public.genres (LOWER(name));

INSERT INTO public.genres (name)
VALUES
  ('Deck'),
  ('Drownouts'),
  ('Lagu Acara'),
  ('Reggae'),
  ('Rap'),
  ('Futez'),
  ('Chill'),
  ('Undetermined')
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS public.tracks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  provider text NOT NULL DEFAULT 'google' CHECK (provider IN ('discord', 'google')),
  title text NOT NULL,
  description text,
  genre text NOT NULL DEFAULT 'Undetermined',
  audio_url text NOT NULL,
  cloudinary_public_id text NOT NULL DEFAULT '',
  duration_seconds numeric(10, 2),
  file_size_bytes bigint,
  media_type text NOT NULL DEFAULT 'audio' CHECK (media_type IN ('audio', 'video', 'youtube', 'spotify', 'tiktok')),
  waveform_peaks jsonb,
  cover_url text,
  cover_theme text,
  plays_count bigint NOT NULL DEFAULT 0,
  is_hidden boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tracks_profile_fkey
    FOREIGN KEY (user_id, provider) REFERENCES public.profiles(id, provider) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_tracks_created_at ON public.tracks (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tracks_user ON public.tracks (user_id, provider);

CREATE TABLE IF NOT EXISTS public.genre_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  track_id uuid REFERENCES public.tracks(id) ON DELETE CASCADE,
  requester_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  requester_provider text NOT NULL DEFAULT 'google' CHECK (requester_provider IN ('discord', 'google')),
  requested_genre text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.genre_suggestions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  track_id uuid NOT NULL REFERENCES public.tracks(id) ON DELETE CASCADE,
  suggester_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  suggester_provider text NOT NULL DEFAULT 'google' CHECK (suggester_provider IN ('discord', 'google')),
  suggested_genre text NOT NULL,
  is_new_genre boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.reactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  track_id uuid NOT NULL REFERENCES public.tracks(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider text NOT NULL DEFAULT 'google' CHECK (provider IN ('discord', 'google')),
  emoji text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (track_id, user_id, provider, emoji)
);

CREATE INDEX IF NOT EXISTS idx_reactions_track_id ON public.reactions (track_id);

CREATE TABLE IF NOT EXISTS public.comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  track_id uuid NOT NULL REFERENCES public.tracks(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  provider text NOT NULL DEFAULT 'google' CHECK (provider IN ('discord', 'google')),
  parent_id uuid REFERENCES public.comments(id) ON DELETE CASCADE,
  body text NOT NULL DEFAULT '',
  media_url text,
  media_type text CHECK (media_type IS NULL OR media_type IN ('gif', 'sticker')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT comments_profile_fkey
    FOREIGN KEY (user_id, provider) REFERENCES public.profiles(id, provider) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_comments_track_id ON public.comments (track_id, created_at);

CREATE TABLE IF NOT EXISTS public.comment_likes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  comment_id uuid NOT NULL REFERENCES public.comments(id) ON DELETE CASCADE,
  track_id uuid NOT NULL REFERENCES public.tracks(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider text NOT NULL DEFAULT 'google' CHECK (provider IN ('discord', 'google')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (comment_id, user_id, provider)
);

CREATE INDEX IF NOT EXISTS idx_comment_likes_comment_id ON public.comment_likes (comment_id);
CREATE INDEX IF NOT EXISTS idx_comment_likes_track_id ON public.comment_likes (track_id);

CREATE TABLE IF NOT EXISTS public.friendships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  requester_provider text NOT NULL DEFAULT 'google' CHECK (requester_provider IN ('discord', 'google')),
  addressee_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  addressee_provider text NOT NULL DEFAULT 'google' CHECK (addressee_provider IN ('discord', 'google')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_friendships_users ON public.friendships (requester_id, addressee_id);

CREATE TABLE IF NOT EXISTS public.direct_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sender_provider text NOT NULL DEFAULT 'google' CHECK (sender_provider IN ('discord', 'google')),
  recipient_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recipient_provider text NOT NULL DEFAULT 'google' CHECK (recipient_provider IN ('discord', 'google')),
  body text NOT NULL DEFAULT '',
  media_url text,
  media_type text CHECK (media_type IS NULL OR media_type IN ('gif', 'sticker')),
  is_read boolean NOT NULL DEFAULT false,
  deleted_by_sender boolean NOT NULL DEFAULT false,
  deleted_by_recipient boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_dm_pair ON public.direct_messages (sender_id, recipient_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recipient_provider text NOT NULL DEFAULT 'google' CHECK (recipient_provider IN ('discord', 'google')),
  actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  actor_provider text NOT NULL DEFAULT 'google' CHECK (actor_provider IN ('discord', 'google')),
  type text NOT NULL,
  track_id uuid REFERENCES public.tracks(id) ON DELETE CASCADE,
  comment_id uuid REFERENCES public.comments(id) ON DELETE CASCADE,
  friendship_id uuid REFERENCES public.friendships(id) ON DELETE CASCADE,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_read boolean NOT NULL DEFAULT false,
  is_owner_actor boolean NOT NULL DEFAULT false,
  dedup_key text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient
  ON public.notifications (recipient_id, recipient_provider, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_unread_dedup
  ON public.notifications (recipient_id, recipient_provider, dedup_key)
  WHERE is_read = false AND dedup_key IS NOT NULL;

-- Silently skip duplicate unread dedup_key inserts so PostgREST never returns HTTP 409 Conflict
CREATE OR REPLACE FUNCTION public.skip_duplicate_unread_notification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.is_read = false AND NEW.dedup_key IS NOT NULL THEN
    IF EXISTS (
      SELECT 1
      FROM public.notifications n
      WHERE n.recipient_id = NEW.recipient_id
        AND n.recipient_provider = NEW.recipient_provider
        AND n.dedup_key = NEW.dedup_key
        AND n.is_read = false
    ) THEN
      RETURN NULL;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_skip_duplicate_unread_notification ON public.notifications;
CREATE TRIGGER trg_skip_duplicate_unread_notification
  BEFORE INSERT ON public.notifications
  FOR EACH ROW
  EXECUTE FUNCTION public.skip_duplicate_unread_notification();

CREATE TABLE IF NOT EXISTS public.trade_bounties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider text NOT NULL DEFAULT 'google' CHECK (provider IN ('discord', 'google')),
  looking_for text NOT NULL,
  looking_for_media_url text,
  looking_for_media_type text CHECK (looking_for_media_type IS NULL OR looking_for_media_type IN ('audio', 'video')),
  offering_summary text NOT NULL,
  offering_track_id uuid REFERENCES public.tracks(id) ON DELETE SET NULL,
  offering_media_url text,
  offering_media_type text CHECK (offering_media_type IS NULL OR offering_media_type IN ('audio', 'video')),
  offering_title text,
  genre text NOT NULL DEFAULT 'Undetermined',
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'fulfilled')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.trade_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sender_provider text NOT NULL DEFAULT 'google' CHECK (sender_provider IN ('discord', 'google')),
  recipient_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recipient_provider text NOT NULL DEFAULT 'google' CHECK (recipient_provider IN ('discord', 'google')),
  target_track_id uuid REFERENCES public.tracks(id) ON DELETE CASCADE,
  target_bounty_id uuid REFERENCES public.trade_bounties(id) ON DELETE CASCADE,
  offered_track_id uuid REFERENCES public.tracks(id) ON DELETE SET NULL,
  offered_audio_url text,
  offered_title text NOT NULL,
  offered_media_type text DEFAULT NULL CHECK (offered_media_type IS NULL OR offered_media_type IN ('audio', 'video', 'youtube', 'youtube_music', 'spotify', 'tiktok', 'link')),
  duration_seconds numeric(10, 2),
  message text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.trade_offers
  DROP CONSTRAINT IF EXISTS trade_offers_target_present_check;

ALTER TABLE public.trade_offers
  ALTER COLUMN offered_media_type DROP NOT NULL,
  ALTER COLUMN offered_media_type DROP DEFAULT;

ALTER TABLE public.trade_offers
  DROP CONSTRAINT IF EXISTS trade_offers_offered_media_type_check;

ALTER TABLE public.trade_offers
  ADD CONSTRAINT trade_offers_offered_media_type_check
  CHECK (offered_media_type IS NULL OR offered_media_type IN ('audio', 'video', 'youtube', 'youtube_music', 'spotify', 'tiktok', 'link'));

CREATE INDEX IF NOT EXISTS idx_trade_offers_users
  ON public.trade_offers (sender_id, recipient_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.trade_rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trade_offer_id uuid REFERENCES public.trade_offers(id) ON DELETE SET NULL,
  target_track_id uuid REFERENCES public.tracks(id) ON DELETE SET NULL,
  target_bounty_id uuid REFERENCES public.trade_bounties(id) ON DELETE SET NULL,
  requester_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  requester_provider text NOT NULL DEFAULT 'google' CHECK (requester_provider IN ('discord', 'google')),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  owner_provider text NOT NULL DEFAULT 'google' CHECK (owner_provider IN ('discord', 'google')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'cancelled')),
  stage text NOT NULL DEFAULT 'sampling' CHECK (stage IN ('sampling', 'vault', 'verify', 'revealed', 'cancelled')),
  attempts_used integer NOT NULL DEFAULT 0,
  accepted_offer_id uuid,
  requester_lock_in boolean NOT NULL DEFAULT false,
  owner_lock_in boolean NOT NULL DEFAULT false,
  requester_cancel boolean NOT NULL DEFAULT false,
  owner_cancel boolean NOT NULL DEFAULT false,
  owner_full_track_url text,
  owner_full_title text,
  owner_full_media_type text CHECK (owner_full_media_type IS NULL OR owner_full_media_type IN ('audio', 'video', 'youtube', 'youtube_music', 'spotify', 'tiktok', 'link')),
  requester_full_track_url text,
  requester_full_title text,
  requester_full_media_type text CHECK (requester_full_media_type IS NULL OR requester_full_media_type IN ('audio', 'video', 'youtube', 'youtube_music', 'spotify', 'tiktok', 'link')),
  is_free_offer boolean NOT NULL DEFAULT false,
  deleted_by_owner boolean NOT NULL DEFAULT false,
  deleted_by_requester boolean NOT NULL DEFAULT false,
  owner_sample_duration_seconds numeric(10, 2),
  requester_sample_duration_seconds numeric(10, 2),
  owner_vault_duration_seconds numeric(10, 2),
  requester_vault_duration_seconds numeric(10, 2),
  owner_verify_confirm boolean NOT NULL DEFAULT false,
  requester_verify_confirm boolean NOT NULL DEFAULT false,
  verify_report_reason text,
  verify_reported_by uuid,
  disputed_by_id uuid,
  disputed_by_provider text CHECK (disputed_by_provider IS NULL OR disputed_by_provider IN ('discord', 'google')),
  dispute_reason text,
  disputed_at timestamptz,
  counter_disputed_by_id uuid,
  counter_disputed_by_provider text CHECK (counter_disputed_by_provider IS NULL OR counter_disputed_by_provider IN ('discord', 'google')),
  counter_dispute_reason text,
  counter_disputed_at timestamptz,
  dispute_cleared_at timestamptz,
  room_name text,
  owner_last_seen_at timestamptz,
  requester_last_seen_at timestamptz,
  completed_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_trade_rooms_users ON public.trade_rooms (requester_id, owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_trade_rooms_offer ON public.trade_rooms (trade_offer_id);

CREATE TABLE IF NOT EXISTS public.trade_room_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.trade_rooms(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sender_provider text NOT NULL DEFAULT 'google' CHECK (sender_provider IN ('discord', 'google')),
  attempt_number integer NOT NULL DEFAULT 1,
  title text NOT NULL,
  media_url text NOT NULL,
  cloudinary_public_id text,
  media_type text NOT NULL DEFAULT 'audio' CHECK (media_type IN ('audio', 'video', 'youtube', 'youtube_music', 'tiktok', 'link')),
  duration_seconds numeric(10, 2),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_trade_room_offers_room ON public.trade_room_offers (room_id, attempt_number);

CREATE TABLE IF NOT EXISTS public.trade_room_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.trade_rooms(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sender_provider text NOT NULL DEFAULT 'google' CHECK (sender_provider IN ('discord', 'google')),
  body text NOT NULL DEFAULT '',
  media_url text,
  media_type text CHECK (media_type IS NULL OR media_type IN ('gif', 'sticker')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_trade_room_messages_room ON public.trade_room_messages (room_id, created_at);

CREATE TABLE IF NOT EXISTS public.media_vault (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  owner_provider text NOT NULL DEFAULT 'google' CHECK (owner_provider IN ('discord', 'google')),
  entity_type text NOT NULL CHECK (entity_type IN ('track', 'trade_offer', 'trade_room_offer', 'bounty_offering')),
  entity_id uuid NOT NULL,
  full_media_url text NOT NULL,
  cloudinary_public_id text,
  media_type text NOT NULL DEFAULT 'audio' CHECK (media_type IN ('audio', 'video')),
  duration_seconds numeric(10, 2),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (entity_type, entity_id)
);

CREATE TABLE IF NOT EXISTS public.site_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider text NOT NULL DEFAULT 'google' CHECK (provider IN ('discord', 'google')),
  category text NOT NULL CHECK (category IN ('idea', 'bug', 'edit', 'change', 'remove')),
  description text NOT NULL,
  media_url text,
  media_type text CHECK (media_type IS NULL OR media_type IN ('image', 'video')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'reviewed', 'resolved')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.site_settings (
  id text PRIMARY KEY DEFAULT 'global',
  trade_room_ttl_minutes integer NOT NULL DEFAULT 15,
  kofi_goal jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.site_settings (id, trade_room_ttl_minutes)
VALUES ('global', 15)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.site_announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message text NOT NULL,
  tone text NOT NULL DEFAULT 'gold' CHECK (tone IN ('gold', 'cyan', 'rose', 'emerald')),
  created_by_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_by_provider text NOT NULL DEFAULT 'google' CHECK (created_by_provider IN ('discord', 'google')),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.shoutbox_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider text NOT NULL DEFAULT 'google' CHECK (provider IN ('discord', 'google')),
  body text NOT NULL DEFAULT '',
  media_url text,
  media_type text CHECK (media_type IS NULL OR media_type IN ('gif', 'sticker')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_shoutbox_created_at ON public.shoutbox_messages (created_at DESC);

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

-- ----------------------------------------------------------------------------
-- 2. HELPER FUNCTIONS FOR RLS & OWNER CHECKS
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.is_current_user_owner()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT COALESCE(
    EXISTS (
      SELECT 1
      FROM auth.users u
      WHERE u.id = auth.uid()
        AND LOWER(COALESCE(u.email, '')) = 'aftlozofficial@gmail.com'
    )
    OR EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.is_owner = true
    ),
    false
  );
$$;

CREATE OR REPLACE FUNCTION public.is_user_banned(check_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = check_user_id
        AND p.is_owner = false
        AND (
          p.is_banned_permanently = true
          OR (p.banned_until IS NOT NULL AND p.banned_until > now())
        )
    ),
    false
  );
$$;

-- ----------------------------------------------------------------------------
-- 3. PROFILE INTEGRITY TRIGGERS (OWNER + COOLDOWN — ZERO SABOTAGE)
-- ----------------------------------------------------------------------------

DROP TRIGGER IF EXISTS trg_protect_profile_is_owner ON public.profiles;
DROP FUNCTION IF EXISTS public.protect_profile_is_owner();

CREATE OR REPLACE FUNCTION public.enforce_permanent_owner_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_email text;
BEGIN
  SELECT email INTO v_email FROM auth.users WHERE id = NEW.id;

  IF LOWER(COALESCE(v_email, '')) = 'aftlozofficial@gmail.com' THEN
    NEW.is_owner := true;
    NEW.is_vip := true;
    NEW.banned_until := NULL;
    NEW.is_banned_permanently := false;
    NEW.ban_reason := NULL;
    NEW.timeout_until := NULL;
    NEW.timeout_reason := NULL;
  ELSE
    IF TG_OP = 'INSERT' THEN
      NEW.is_owner := false;
      NEW.is_vip := false;
    ELSIF current_setting('role', true) = 'authenticated' AND NOT public.is_current_user_owner() THEN
      NEW.is_owner := COALESCE(OLD.is_owner, false);
      NEW.is_vip := COALESCE(OLD.is_vip, false);
      NEW.banned_until := OLD.banned_until;
      NEW.is_banned_permanently := OLD.is_banned_permanently;
      NEW.ban_reason := OLD.ban_reason;
      NEW.timeout_until := OLD.timeout_until;
      NEW.timeout_reason := OLD.timeout_reason;
      NEW.successful_trades_count := OLD.successful_trades_count;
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

DROP TRIGGER IF EXISTS trg_enforce_handle_cooldown ON public.profiles;
CREATE TRIGGER trg_enforce_handle_cooldown
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_handle_cooldown();

-- ----------------------------------------------------------------------------
-- 4. TRADE ESCROW & AUTO-ATTACH TRIGGERS
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.handle_trade_room_before_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ttl integer := 15;
  v_sample_dur numeric(10, 2);
BEGIN
  SELECT COALESCE(trade_room_ttl_minutes, 15)
  INTO v_ttl
  FROM public.site_settings
  WHERE id = 'global';

  IF NEW.expires_at IS NULL THEN
    NEW.expires_at := now() + make_interval(mins => GREATEST(5, COALESCE(v_ttl, 15)));
  END IF;

  IF NEW.owner_sample_duration_seconds IS NULL AND NEW.target_track_id IS NOT NULL THEN
    SELECT duration_seconds INTO v_sample_dur
    FROM public.tracks
    WHERE id = NEW.target_track_id;
    NEW.owner_sample_duration_seconds := v_sample_dur;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_trade_room_before_insert ON public.trade_rooms;
CREATE TRIGGER trg_trade_room_before_insert
  BEFORE INSERT ON public.trade_rooms
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_trade_room_before_insert();

CREATE OR REPLACE FUNCTION public.auto_attach_trade_offer_to_room()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_offer record;
  v_new_room_offer_id uuid;
BEGIN
  IF NEW.trade_offer_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT id, sender_id, sender_provider, offered_title, offered_audio_url, offered_media_type, duration_seconds
  INTO v_offer
  FROM public.trade_offers
  WHERE id = NEW.trade_offer_id;

  IF v_offer.id IS NOT NULL
     AND v_offer.offered_audio_url IS NOT NULL
     AND btrim(v_offer.offered_audio_url) <> ''
     AND NOT EXISTS (
       SELECT 1 FROM public.trade_room_offers WHERE room_id = NEW.id
     ) THEN
    INSERT INTO public.trade_room_offers (
      room_id,
      sender_id,
      sender_provider,
      attempt_number,
      title,
      media_url,
      media_type,
      duration_seconds,
      status
    )
    VALUES (
      NEW.id,
      v_offer.sender_id,
      v_offer.sender_provider,
      1,
      COALESCE(NULLIF(btrim(v_offer.offered_title), ''), 'Initial Offer'),
      v_offer.offered_audio_url,
      COALESCE(v_offer.offered_media_type, 'audio'),
      v_offer.duration_seconds,
      'pending'
    )
    RETURNING id INTO v_new_room_offer_id;

    IF v_new_room_offer_id IS NOT NULL THEN
      INSERT INTO public.media_vault (
        owner_id,
        owner_provider,
        entity_type,
        entity_id,
        full_media_url,
        cloudinary_public_id,
        media_type,
        duration_seconds
      )
      SELECT
        owner_id,
        owner_provider,
        'trade_room_offer',
        v_new_room_offer_id,
        full_media_url,
        cloudinary_public_id,
        media_type,
        duration_seconds
      FROM public.media_vault
      WHERE entity_type = 'trade_offer' AND entity_id = NEW.trade_offer_id
      ON CONFLICT (entity_type, entity_id) DO NOTHING;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_auto_attach_trade_offer_to_room ON public.trade_rooms;
CREATE TRIGGER trg_auto_attach_trade_offer_to_room
  AFTER INSERT ON public.trade_rooms
  FOR EACH ROW
  EXECUTE FUNCTION public.auto_attach_trade_offer_to_room();

CREATE OR REPLACE FUNCTION public.handle_trade_room_offer_before_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_attempts integer;
BEGIN
  SELECT attempts_used INTO v_attempts
  FROM public.trade_rooms
  WHERE id = NEW.room_id
  FOR UPDATE;

  IF COALESCE(v_attempts, 0) >= 10 THEN
    RAISE EXCEPTION 'Maximum 10 demo attempts reached for this trade.' USING ERRCODE = 'P0001';
  END IF;

  NEW.attempt_number := COALESCE(v_attempts, 0) + 1;

  UPDATE public.trade_rooms
  SET attempts_used = NEW.attempt_number
  WHERE id = NEW.room_id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_trade_room_offer_before_insert ON public.trade_room_offers;
CREATE TRIGGER trg_trade_room_offer_before_insert
  BEFORE INSERT ON public.trade_room_offers
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_trade_room_offer_before_insert();

CREATE OR REPLACE FUNCTION public.handle_trade_room_offer_after_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'accepted' THEN
    UPDATE public.trade_room_offers
    SET status = 'rejected'
    WHERE room_id = NEW.room_id
      AND id <> NEW.id
      AND status = 'pending';

    UPDATE public.trade_rooms
    SET accepted_offer_id = NEW.id,
        requester_sample_duration_seconds = COALESCE(NEW.duration_seconds, requester_sample_duration_seconds),
        requester_lock_in = false,
        owner_lock_in = false
    WHERE id = NEW.room_id
      AND status = 'active'
      AND (accepted_offer_id IS DISTINCT FROM NEW.id);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_trade_room_offer_after_write ON public.trade_room_offers;
CREATE TRIGGER trg_trade_room_offer_after_write
  AFTER INSERT OR UPDATE ON public.trade_room_offers
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_trade_room_offer_after_write();

CREATE OR REPLACE FUNCTION public.handle_trade_room_before_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'cancelled' OR NEW.stage = 'cancelled' OR (NEW.requester_cancel = true AND NEW.owner_cancel = true) THEN
    NEW.status := 'cancelled';
    NEW.stage := 'cancelled';
    NEW.requester_lock_in := false;
    NEW.owner_lock_in := false;
    RETURN NEW;
  END IF;

  IF NEW.status = 'active' OR NEW.status = 'completed' THEN
    -- Free gift / free offer bypass: Owner can unlock their full track anytime with zero accepted offer required
    IF (COALESCE(NEW.is_free_gift, false) = true OR COALESCE(NEW.is_free_offer, false) = true)
       AND COALESCE(btrim(NEW.owner_full_track_url), '') <> '' THEN
      NEW.owner_lock_in := true;
      NEW.requester_lock_in := true;
      NEW.owner_verify_confirm := true;
      NEW.requester_verify_confirm := true;
      NEW.stage := 'revealed';
      NEW.status := 'completed';
      NEW.completed_at := COALESCE(NEW.completed_at, now());
      RETURN NEW;
    END IF;
  END IF;

  IF NEW.status = 'active' THEN
    IF NEW.stage = 'sampling'
       AND NEW.accepted_offer_id IS NOT NULL
       AND NEW.requester_lock_in = true
       AND NEW.owner_lock_in = true THEN
      NEW.stage := 'vault';
      NEW.expires_at := NULL;
    END IF;

    IF NEW.stage = 'vault'
       AND COALESCE(btrim(NEW.owner_full_track_url), '') <> ''
       AND COALESCE(btrim(NEW.requester_full_track_url), '') <> '' THEN
      NEW.stage := 'verify';
    END IF;

    IF NEW.stage = 'verify'
       AND NEW.owner_verify_confirm = true
       AND NEW.requester_verify_confirm = true
       AND NEW.disputed_by_id IS NULL
       AND NEW.verify_reported_by IS NULL THEN
      NEW.stage := 'revealed';
      NEW.status := 'completed';
      NEW.completed_at := COALESCE(NEW.completed_at, now());
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_trade_room_before_update ON public.trade_rooms;
CREATE TRIGGER trg_trade_room_before_update
  BEFORE UPDATE ON public.trade_rooms
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_trade_room_before_update();

CREATE OR REPLACE FUNCTION public.handle_trade_room_after_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF OLD.status IS DISTINCT FROM 'completed' AND NEW.status = 'completed' THEN
    UPDATE public.profiles
    SET successful_trades_count = COALESCE(successful_trades_count, 0) + 1
    WHERE (id = NEW.owner_id AND provider = NEW.owner_provider)
       OR (id = NEW.requester_id AND provider = NEW.requester_provider);

    IF NEW.target_bounty_id IS NOT NULL THEN
      UPDATE public.trade_bounties
      SET status = 'fulfilled'
      WHERE id = NEW.target_bounty_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_trade_room_after_update ON public.trade_rooms;
CREATE TRIGGER trg_trade_room_after_update
  AFTER UPDATE ON public.trade_rooms
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_trade_room_after_update();

-- ----------------------------------------------------------------------------
-- 5. RPC FUNCTIONS (ALL SIGNATURE NAMES ALIGNED WITH FRONTEND SERVICES)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.sync_owner_role()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_email text;
  v_is_owner boolean := false;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN false;
  END IF;

  SELECT email INTO v_email FROM auth.users WHERE id = auth.uid();
  v_is_owner := LOWER(COALESCE(v_email, '')) = 'aftlozofficial@gmail.com';

  IF v_is_owner THEN
    UPDATE public.profiles
    SET is_owner = true,
        is_vip = true,
        banned_until = NULL,
        is_banned_permanently = false,
        ban_reason = NULL,
        timeout_until = NULL,
        timeout_reason = NULL
    WHERE id = auth.uid();
  END IF;

  RETURN v_is_owner;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_daily_streak(p_provider text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_today date := (now() AT TIME ZONE 'UTC')::date;
  v_last date;
  v_streak integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN 0;
  END IF;

  SELECT last_active_date, COALESCE(streak_days, 0)
  INTO v_last, v_streak
  FROM public.profiles
  WHERE id = auth.uid() AND provider = p_provider
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  IF v_last = v_today THEN
    RETURN v_streak;
  ELSIF v_last = (v_today - 1) THEN
    v_streak := GREATEST(1, v_streak + 1);
  ELSE
    v_streak := 1;
  END IF;

  UPDATE public.profiles
  SET streak_days = v_streak,
      last_active_date = v_today
  WHERE id = auth.uid() AND provider = p_provider;

  RETURN v_streak;
END;
$$;

CREATE OR REPLACE FUNCTION public.check_crew_name_status(input_name text)
RETURNS TABLE (has_pending boolean, has_approved boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    EXISTS (
      SELECT 1 FROM public.crew_requests
      WHERE LOWER(btrim(crew_name)) = LOWER(btrim(input_name)) AND status = 'pending'
    ) AS has_pending,
    EXISTS (
      SELECT 1 FROM public.crew_requests
      WHERE LOWER(btrim(crew_name)) = LOWER(btrim(input_name)) AND status = 'approved'
    ) AS has_approved;
$$;

DROP FUNCTION IF EXISTS public.owner_add_genre(text);

CREATE OR REPLACE FUNCTION public.owner_add_genre(target_name text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean text := btrim(target_name);
BEGIN
  IF NOT public.is_current_user_owner() THEN
    RAISE EXCEPTION 'Only the site owner can add genres.';
  END IF;
  IF char_length(v_clean) < 2 OR char_length(v_clean) > 40 THEN
    RAISE EXCEPTION 'Genre name must be between 2 and 40 characters.';
  END IF;
  INSERT INTO public.genres (name)
  VALUES (v_clean)
  ON CONFLICT DO NOTHING;
END;
$$;

CREATE OR REPLACE FUNCTION public.owner_delete_genre(target_name text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean text := btrim(target_name);
BEGIN
  IF NOT public.is_current_user_owner() THEN
    RAISE EXCEPTION 'Only the site owner can remove genres.';
  END IF;
  IF LOWER(v_clean) = 'undetermined' OR v_clean = '' THEN
    RETURN;
  END IF;
  UPDATE public.tracks
  SET genre = 'Undetermined'
  WHERE LOWER(genre) = LOWER(v_clean);

  DELETE FROM public.genres
  WHERE LOWER(name) = LOWER(v_clean);
END;
$$;

CREATE OR REPLACE FUNCTION public.owner_update_site_request_status(
  target_id uuid,
  new_status text
)
RETURNS SETOF public.site_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_current_user_owner() THEN
    RAISE EXCEPTION 'Only the site owner can update site requests.';
  END IF;
  IF new_status NOT IN ('pending', 'reviewed', 'resolved') THEN
    RAISE EXCEPTION 'Invalid status value.';
  END IF;

  RETURN QUERY
  UPDATE public.site_requests
  SET status = new_status
  WHERE id = target_id
  RETURNING *;
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_dm_conversation(
  p_partner_id uuid,
  p_partner_provider text,
  p_my_provider text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  UPDATE public.direct_messages
  SET deleted_by_sender = true
  WHERE sender_id = auth.uid()
    AND sender_provider = p_my_provider
    AND recipient_id = p_partner_id
    AND recipient_provider = p_partner_provider;

  UPDATE public.direct_messages
  SET deleted_by_recipient = true,
      is_read = true
  WHERE recipient_id = auth.uid()
    AND recipient_provider = p_my_provider
    AND sender_id = p_partner_id
    AND sender_provider = p_partner_provider;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_profile_achievement_stats(
  p_user_id uuid,
  p_provider text
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_trades integer := 0;
  v_demos integer := 0;
  v_rx_received integer := 0;
  v_rx_given integer := 0;
  v_has_crew boolean := false;
  v_has_socials boolean := false;
  v_has_founder boolean := false;
BEGIN
  SELECT
    COALESCE(successful_trades_count, 0),
    (crew_id IS NOT NULL),
    (
      COALESCE(btrim(youtube_url), '') <> '' OR
      COALESCE(btrim(tiktok_url), '') <> '' OR
      COALESCE(btrim(discord_handle), '') <> '' OR
      COALESCE(btrim(instagram_url), '') <> '' OR
      COALESCE(btrim(roblox_url), '') <> ''
    )
  INTO v_trades, v_has_crew, v_has_socials
  FROM public.profiles
  WHERE id = p_user_id AND provider = p_provider;

  SELECT COUNT(*) INTO v_demos
  FROM public.tracks
  WHERE user_id = p_user_id AND provider = p_provider AND is_hidden = false;

  SELECT COUNT(*) INTO v_rx_received
  FROM public.reactions r
  JOIN public.tracks t ON t.id = r.track_id
  WHERE t.user_id = p_user_id
    AND t.provider = p_provider
    AND r.emoji IN ('like', '🔥', '💯', '🎧', '⚡');

  SELECT COUNT(*) INTO v_rx_given
  FROM public.reactions r
  WHERE r.user_id = p_user_id
    AND r.provider = p_provider;

  SELECT EXISTS (
    SELECT 1
    FROM public.reactions r
    JOIN public.tracks t ON t.id = r.track_id
    JOIN public.profiles op ON op.id = r.user_id AND op.provider = r.provider
    WHERE t.user_id = p_user_id
      AND t.provider = p_provider
      AND op.is_owner = true
      AND r.emoji IN ('like', '🔥', '💯', '🎧', '⚡')
  ) INTO v_has_founder;

  RETURN jsonb_build_object(
    'successful_trades_count', COALESCE(v_trades, 0),
    'demos_count', COALESCE(v_demos, 0),
    'reactions_received_count', COALESCE(v_rx_received, 0),
    'reactions_given_count', COALESCE(v_rx_given, 0),
    'has_crew', COALESCE(v_has_crew, false),
    'has_social_links', COALESCE(v_has_socials, false),
    'has_founder_cosign', COALESCE(v_has_founder, false)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.purge_stale_shoutbox_messages()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_today_start timestamptz := date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
  v_count integer := 0;
BEGIN
  DELETE FROM public.shoutbox_messages
  WHERE created_at < v_today_start;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

CREATE OR REPLACE FUNCTION public.owner_reset_lobby_chat()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_current_user_owner() THEN
    RAISE EXCEPTION 'Only the site owner can reset Lobby Chat.';
  END IF;
  DELETE FROM public.shoutbox_messages;
END;
$$;

CREATE OR REPLACE FUNCTION public.purge_expired_trade_rooms()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count integer := 0;
BEGIN
  UPDATE public.trade_rooms
  SET status = 'cancelled',
      stage = 'cancelled',
      requester_lock_in = false,
      owner_lock_in = false
  WHERE status = 'active'
    AND stage = 'sampling'
    AND disputed_by_id IS NULL
    AND verify_reported_by IS NULL
    AND expires_at IS NOT NULL
    AND expires_at < now();
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

CREATE OR REPLACE FUNCTION public.copy_trade_offer_vault_to_room_offer(
  p_trade_offer_id uuid,
  p_room_offer_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.media_vault (
    owner_id,
    owner_provider,
    entity_type,
    entity_id,
    full_media_url,
    cloudinary_public_id,
    media_type,
    duration_seconds
  )
  SELECT
    owner_id,
    owner_provider,
    'trade_room_offer',
    p_room_offer_id,
    full_media_url,
    cloudinary_public_id,
    media_type,
    duration_seconds
  FROM public.media_vault
  WHERE entity_type = 'trade_offer'
    AND entity_id = p_trade_offer_id
  ON CONFLICT (entity_type, entity_id) DO NOTHING;
END;
$$;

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
  v_clean_reason text := LEFT(btrim(COALESCE(p_reason, '')), 500);
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_room FROM public.trade_rooms WHERE id = p_room_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Trade room not found.';
  END IF;

  IF NOT (
    (v_room.owner_id = auth.uid() AND v_room.owner_provider = p_provider) OR
    (v_room.requester_id = auth.uid() AND v_room.requester_provider = p_provider)
  ) THEN
    RAISE EXCEPTION 'Only trade participants can report a trade.';
  END IF;

  IF char_length(v_clean_reason) < 3 THEN
    v_clean_reason := 'Flagged as mismatched or fake during Verify Vault.';
  END IF;

  IF v_room.disputed_by_id IS NULL THEN
    UPDATE public.trade_rooms
    SET disputed_by_id = auth.uid(),
        disputed_by_provider = p_provider,
        dispute_reason = v_clean_reason,
        disputed_at = now(),
        verify_reported_by = auth.uid(),
        verify_report_reason = v_clean_reason,
        owner_verify_confirm = false,
        requester_verify_confirm = false
    WHERE id = p_room_id
    RETURNING * INTO v_room;
  ELSE
    UPDATE public.trade_rooms
    SET counter_disputed_by_id = auth.uid(),
        counter_disputed_by_provider = p_provider,
        counter_dispute_reason = v_clean_reason,
        counter_disputed_at = now(),
        owner_verify_confirm = false,
        requester_verify_confirm = false
    WHERE id = p_room_id
    RETURNING * INTO v_room;
  END IF;

  RETURN v_room;
END;
$$;

CREATE OR REPLACE FUNCTION public.owner_resolve_trade_dispute(
  p_room_id uuid,
  p_action text
)
RETURNS public.trade_rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_room public.trade_rooms;
BEGIN
  IF NOT public.is_current_user_owner() THEN
    RAISE EXCEPTION 'Only the site owner can resolve trade disputes.';
  END IF;

  IF p_action NOT IN ('cancel_refund', 'clear_dispute', 'flag_scammer') THEN
    RAISE EXCEPTION 'Invalid dispute resolution action.';
  END IF;

  IF p_action IN ('cancel_refund', 'flag_scammer') THEN
    UPDATE public.trade_rooms
    SET status = 'cancelled',
        stage = 'cancelled',
        owner_verify_confirm = false,
        requester_verify_confirm = false,
        requester_lock_in = false,
        owner_lock_in = false,
        requester_cancel = true,
        owner_cancel = true
    WHERE id = p_room_id
    RETURNING * INTO v_room;
  ELSE
    UPDATE public.trade_rooms
    SET disputed_by_id = NULL,
        disputed_by_provider = NULL,
        dispute_reason = NULL,
        disputed_at = NULL,
        verify_reported_by = NULL,
        verify_report_reason = NULL,
        counter_disputed_by_id = NULL,
        counter_disputed_by_provider = NULL,
        counter_dispute_reason = NULL,
        counter_disputed_at = NULL,
        owner_verify_confirm = false,
        requester_verify_confirm = false,
        dispute_cleared_at = now()
    WHERE id = p_room_id
    RETURNING * INTO v_room;
  END IF;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Trade room not found.';
  END IF;

  RETURN v_room;
END;
$$;

CREATE OR REPLACE FUNCTION public.owner_moderate_user(
  p_target_id uuid,
  p_target_provider text,
  p_mode text,
  p_duration_seconds integer,
  p_reason text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_until timestamptz := now() + make_interval(secs => GREATEST(10, LEAST(315360000, COALESCE(p_duration_seconds, 600))));
  v_target_owner boolean := false;
BEGIN
  IF NOT public.is_current_user_owner() THEN
    RAISE EXCEPTION 'Only the site owner can moderate users.';
  END IF;

  SELECT is_owner INTO v_target_owner
  FROM public.profiles
  WHERE id = p_target_id AND provider = p_target_provider;

  IF COALESCE(v_target_owner, false) THEN
    RAISE EXCEPTION 'Owner profile cannot be moderated.';
  END IF;

  IF p_mode = 'timeout' THEN
    UPDATE public.profiles
    SET timeout_until = v_until,
        timeout_reason = LEFT(NULLIF(btrim(COALESCE(p_reason, '')), ''), 400)
    WHERE id = p_target_id AND provider = p_target_provider;
  ELSIF p_mode = 'temp_ban' THEN
    UPDATE public.profiles
    SET banned_until = v_until,
        is_banned_permanently = false,
        ban_reason = LEFT(NULLIF(btrim(COALESCE(p_reason, '')), ''), 400)
    WHERE id = p_target_id AND provider = p_target_provider;
  ELSIF p_mode = 'perm_ban' THEN
    UPDATE public.profiles
    SET banned_until = now() + interval '100 years',
        is_banned_permanently = true,
        ban_reason = LEFT(NULLIF(btrim(COALESCE(p_reason, '')), ''), 400)
    WHERE id = p_target_id AND provider = p_target_provider;
  ELSE
    RAISE EXCEPTION 'Invalid moderation mode.';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.owner_delete_account_with_reason(
  p_target_id uuid,
  p_target_provider text,
  p_comment text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_target_owner boolean := false;
BEGIN
  IF NOT public.is_current_user_owner() THEN
    RAISE EXCEPTION 'Only the site owner can delete member accounts.';
  END IF;

  SELECT is_owner INTO v_target_owner
  FROM public.profiles
  WHERE id = p_target_id AND provider = p_target_provider;

  IF COALESCE(v_target_owner, false) THEN
    RAISE EXCEPTION 'Cannot delete the site owner profile.';
  END IF;

  DELETE FROM public.reactions WHERE user_id = p_target_id AND provider = p_target_provider;
  DELETE FROM public.comment_likes WHERE user_id = p_target_id AND provider = p_target_provider;
  DELETE FROM public.comments WHERE user_id = p_target_id AND provider = p_target_provider;
  DELETE FROM public.tracks WHERE user_id = p_target_id AND provider = p_target_provider;
  DELETE FROM public.crew_memberships WHERE user_id = p_target_id AND provider = p_target_provider;
  DELETE FROM public.trade_offers
  WHERE (sender_id = p_target_id AND sender_provider = p_target_provider)
     OR (recipient_id = p_target_id AND recipient_provider = p_target_provider);
  DELETE FROM public.trade_bounties WHERE user_id = p_target_id AND provider = p_target_provider;
  DELETE FROM public.shoutbox_messages WHERE user_id = p_target_id AND provider = p_target_provider;
  DELETE FROM public.profiles WHERE id = p_target_id AND provider = p_target_provider AND is_owner = false;
END;
$$;

CREATE OR REPLACE FUNCTION public.owner_publish_announcement(
  p_message text,
  p_tone text,
  p_provider text
)
RETURNS public.site_announcements
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean text := LEFT(btrim(COALESCE(p_message, '')), 320);
  v_tone text := CASE WHEN p_tone IN ('gold', 'cyan', 'rose', 'emerald') THEN p_tone ELSE 'gold' END;
  v_created public.site_announcements;
BEGIN
  IF NOT public.is_current_user_owner() THEN
    RAISE EXCEPTION 'Only the site owner can publish site announcements.';
  END IF;
  IF char_length(v_clean) < 2 THEN
    RAISE EXCEPTION 'Announcement message must be at least 2 characters.';
  END IF;

  UPDATE public.site_announcements SET is_active = false WHERE is_active = true;

  INSERT INTO public.site_announcements (
    message,
    tone,
    created_by_id,
    created_by_provider,
    is_active
  )
  VALUES (
    v_clean,
    v_tone,
    auth.uid(),
    COALESCE(NULLIF(p_provider, ''), 'google'),
    true
  )
  RETURNING * INTO v_created;

  RETURN v_created;
END;
$$;

CREATE OR REPLACE FUNCTION public.owner_clear_announcements()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_current_user_owner() THEN
    RAISE EXCEPTION 'Only the site owner can clear announcements.';
  END IF;
  UPDATE public.site_announcements SET is_active = false WHERE is_active = true;
END;
$$;

-- ----------------------------------------------------------------------------
-- 6. ROW LEVEL SECURITY POLICIES
-- ----------------------------------------------------------------------------

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crew_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crew_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crew_edit_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.genres ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.genre_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.genre_suggestions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tracks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comment_likes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.friendships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.direct_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trade_bounties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trade_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trade_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trade_room_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trade_room_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media_vault ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shoutbox_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.siren_battle_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.siren_battle_votes ENABLE ROW LEVEL SECURITY;

-- PROFILES
DROP POLICY IF EXISTS "profiles_select_all" ON public.profiles;
CREATE POLICY "profiles_select_all" ON public.profiles FOR SELECT USING (true);

DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
CREATE POLICY "profiles_insert_own" ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_update_own_or_owner" ON public.profiles;
CREATE POLICY "profiles_update_own_or_owner" ON public.profiles
  FOR UPDATE TO authenticated
  USING (auth.uid() = id OR public.is_current_user_owner())
  WITH CHECK (auth.uid() = id OR public.is_current_user_owner());

DROP POLICY IF EXISTS "profiles_delete_own_or_owner" ON public.profiles;
CREATE POLICY "profiles_delete_own_or_owner" ON public.profiles
  FOR DELETE TO authenticated
  USING (auth.uid() = id OR (public.is_current_user_owner() AND is_owner = false));

-- CREW REQUESTS
DROP POLICY IF EXISTS "crew_requests_select_all" ON public.crew_requests;
CREATE POLICY "crew_requests_select_all" ON public.crew_requests FOR SELECT USING (true);

DROP POLICY IF EXISTS "crew_requests_insert_auth" ON public.crew_requests;
CREATE POLICY "crew_requests_insert_auth" ON public.crew_requests
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = requester_id);

DROP POLICY IF EXISTS "crew_requests_owner_update" ON public.crew_requests;
CREATE POLICY "crew_requests_owner_update" ON public.crew_requests
  FOR UPDATE TO authenticated
  USING (public.is_current_user_owner());

DROP POLICY IF EXISTS "crew_requests_owner_delete" ON public.crew_requests;
CREATE POLICY "crew_requests_owner_delete" ON public.crew_requests
  FOR DELETE TO authenticated
  USING (public.is_current_user_owner() OR auth.uid() = requester_id);

-- CREW MEMBERSHIPS
DROP POLICY IF EXISTS "crew_memberships_select_all" ON public.crew_memberships;
CREATE POLICY "crew_memberships_select_all" ON public.crew_memberships FOR SELECT USING (true);

DROP POLICY IF EXISTS "crew_memberships_write_own" ON public.crew_memberships;
CREATE POLICY "crew_memberships_write_own" ON public.crew_memberships
  FOR ALL TO authenticated
  USING (auth.uid() = user_id OR public.is_current_user_owner())
  WITH CHECK (auth.uid() = user_id OR public.is_current_user_owner());

-- CREW EDIT REQUESTS
DROP POLICY IF EXISTS "crew_edit_select_all" ON public.crew_edit_requests;
CREATE POLICY "crew_edit_select_all" ON public.crew_edit_requests FOR SELECT USING (true);

DROP POLICY IF EXISTS "crew_edit_insert_auth" ON public.crew_edit_requests;
CREATE POLICY "crew_edit_insert_auth" ON public.crew_edit_requests
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = requester_id);

DROP POLICY IF EXISTS "crew_edit_owner_update" ON public.crew_edit_requests;
CREATE POLICY "crew_edit_owner_update" ON public.crew_edit_requests
  FOR UPDATE TO authenticated
  USING (public.is_current_user_owner());

DROP POLICY IF EXISTS "crew_edit_owner_delete" ON public.crew_edit_requests;
CREATE POLICY "crew_edit_owner_delete" ON public.crew_edit_requests
  FOR DELETE TO authenticated
  USING (public.is_current_user_owner() OR auth.uid() = requester_id);

-- GENRES (strict owner management, public read)
DROP POLICY IF EXISTS "genres_select_all" ON public.genres;
CREATE POLICY "genres_select_all" ON public.genres FOR SELECT USING (true);

DROP POLICY IF EXISTS "genres_owner_insert" ON public.genres;
CREATE POLICY "genres_owner_insert" ON public.genres
  FOR INSERT TO authenticated
  WITH CHECK (public.is_current_user_owner());

DROP POLICY IF EXISTS "genres_owner_update" ON public.genres;
CREATE POLICY "genres_owner_update" ON public.genres
  FOR UPDATE TO authenticated
  USING (public.is_current_user_owner())
  WITH CHECK (public.is_current_user_owner());

DROP POLICY IF EXISTS "genres_owner_delete" ON public.genres;
CREATE POLICY "genres_owner_delete" ON public.genres
  FOR DELETE TO authenticated
  USING (public.is_current_user_owner());

-- GENRE REQUESTS & SUGGESTIONS
DROP POLICY IF EXISTS "genre_requests_select_all" ON public.genre_requests;
CREATE POLICY "genre_requests_select_all" ON public.genre_requests FOR SELECT USING (true);

DROP POLICY IF EXISTS "genre_requests_insert_own" ON public.genre_requests;
CREATE POLICY "genre_requests_insert_own" ON public.genre_requests
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = requester_id);

DROP POLICY IF EXISTS "genre_requests_owner_update" ON public.genre_requests;
CREATE POLICY "genre_requests_owner_update" ON public.genre_requests
  FOR UPDATE TO authenticated
  USING (public.is_current_user_owner());

DROP POLICY IF EXISTS "genre_requests_owner_delete" ON public.genre_requests;
CREATE POLICY "genre_requests_owner_delete" ON public.genre_requests
  FOR DELETE TO authenticated
  USING (public.is_current_user_owner() OR auth.uid() = requester_id);

DROP POLICY IF EXISTS "genre_suggestions_select_all" ON public.genre_suggestions;
CREATE POLICY "genre_suggestions_select_all" ON public.genre_suggestions FOR SELECT USING (true);

DROP POLICY IF EXISTS "genre_suggestions_insert_own" ON public.genre_suggestions;
CREATE POLICY "genre_suggestions_insert_own" ON public.genre_suggestions
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = suggester_id);

DROP POLICY IF EXISTS "genre_suggestions_owner_update" ON public.genre_suggestions;
CREATE POLICY "genre_suggestions_owner_update" ON public.genre_suggestions
  FOR UPDATE TO authenticated
  USING (public.is_current_user_owner());

DROP POLICY IF EXISTS "genre_suggestions_owner_delete" ON public.genre_suggestions;
CREATE POLICY "genre_suggestions_owner_delete" ON public.genre_suggestions
  FOR DELETE TO authenticated
  USING (public.is_current_user_owner() OR auth.uid() = suggester_id);

-- TRACKS
DROP POLICY IF EXISTS "tracks_select_public" ON public.tracks;
CREATE POLICY "tracks_select_public" ON public.tracks FOR SELECT USING (is_hidden = false OR auth.uid() = user_id OR public.is_current_user_owner());

DROP POLICY IF EXISTS "tracks_insert_own" ON public.tracks;
CREATE POLICY "tracks_insert_own" ON public.tracks
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id AND NOT public.is_user_banned(auth.uid()));

DROP POLICY IF EXISTS "tracks_update_own_or_owner" ON public.tracks;
CREATE POLICY "tracks_update_own_or_owner" ON public.tracks
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id OR public.is_current_user_owner());

DROP POLICY IF EXISTS "tracks_delete_own_or_owner" ON public.tracks;
CREATE POLICY "tracks_delete_own_or_owner" ON public.tracks
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id OR public.is_current_user_owner());

-- REACTIONS
DROP POLICY IF EXISTS "reactions_select_all" ON public.reactions;
CREATE POLICY "reactions_select_all" ON public.reactions FOR SELECT USING (true);

DROP POLICY IF EXISTS "reactions_insert_own" ON public.reactions;
CREATE POLICY "reactions_insert_own" ON public.reactions
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "reactions_delete_own" ON public.reactions;
CREATE POLICY "reactions_delete_own" ON public.reactions
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id OR public.is_current_user_owner());

-- COMMENTS
DROP POLICY IF EXISTS "comments_select_all" ON public.comments;
CREATE POLICY "comments_select_all" ON public.comments FOR SELECT USING (true);

DROP POLICY IF EXISTS "comments_insert_own" ON public.comments;
CREATE POLICY "comments_insert_own" ON public.comments
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id AND NOT public.is_user_banned(auth.uid()));

DROP POLICY IF EXISTS "comments_delete_own_or_owner" ON public.comments;
CREATE POLICY "comments_delete_own_or_owner" ON public.comments
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id OR public.is_current_user_owner());

-- COMMENT LIKES
DROP POLICY IF EXISTS "comment_likes_select_all" ON public.comment_likes;
CREATE POLICY "comment_likes_select_all" ON public.comment_likes FOR SELECT USING (true);

DROP POLICY IF EXISTS "comment_likes_insert_own" ON public.comment_likes;
CREATE POLICY "comment_likes_insert_own" ON public.comment_likes
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "comment_likes_delete_own" ON public.comment_likes;
CREATE POLICY "comment_likes_delete_own" ON public.comment_likes
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id OR public.is_current_user_owner());

-- FRIENDSHIPS
DROP POLICY IF EXISTS "friendships_select_participants" ON public.friendships;
CREATE POLICY "friendships_select_participants" ON public.friendships
  FOR SELECT TO authenticated
  USING (auth.uid() = requester_id OR auth.uid() = addressee_id);

DROP POLICY IF EXISTS "friendships_insert_own" ON public.friendships;
CREATE POLICY "friendships_insert_own" ON public.friendships
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = requester_id);

DROP POLICY IF EXISTS "friendships_update_participants" ON public.friendships;
CREATE POLICY "friendships_update_participants" ON public.friendships
  FOR UPDATE TO authenticated
  USING (auth.uid() = requester_id OR auth.uid() = addressee_id);

DROP POLICY IF EXISTS "friendships_delete_participants" ON public.friendships;
CREATE POLICY "friendships_delete_participants" ON public.friendships
  FOR DELETE TO authenticated
  USING (auth.uid() = requester_id OR auth.uid() = addressee_id);

-- DIRECT MESSAGES
DROP POLICY IF EXISTS "dm_select_participants" ON public.direct_messages;
CREATE POLICY "dm_select_participants" ON public.direct_messages
  FOR SELECT TO authenticated
  USING (auth.uid() = sender_id OR auth.uid() = recipient_id);

DROP POLICY IF EXISTS "dm_insert_sender" ON public.direct_messages;
CREATE POLICY "dm_insert_sender" ON public.direct_messages
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = sender_id AND NOT public.is_user_banned(auth.uid()));

DROP POLICY IF EXISTS "dm_update_participants" ON public.direct_messages;
CREATE POLICY "dm_update_participants" ON public.direct_messages
  FOR UPDATE TO authenticated
  USING (auth.uid() = sender_id OR auth.uid() = recipient_id);

DROP POLICY IF EXISTS "dm_delete_sender" ON public.direct_messages;
CREATE POLICY "dm_delete_sender" ON public.direct_messages
  FOR DELETE TO authenticated
  USING (auth.uid() = sender_id);

-- NOTIFICATIONS
DROP POLICY IF EXISTS "notifications_select_recipient" ON public.notifications;
CREATE POLICY "notifications_select_recipient" ON public.notifications
  FOR SELECT TO authenticated
  USING (auth.uid() = recipient_id OR public.is_current_user_owner());

DROP POLICY IF EXISTS "notifications_insert_actor" ON public.notifications;
CREATE POLICY "notifications_insert_actor" ON public.notifications
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = actor_id);

DROP POLICY IF EXISTS "notifications_update_recipient" ON public.notifications;
CREATE POLICY "notifications_update_recipient" ON public.notifications
  FOR UPDATE TO authenticated
  USING (auth.uid() = recipient_id);

DROP POLICY IF EXISTS "notifications_delete_recipient" ON public.notifications;
CREATE POLICY "notifications_delete_recipient" ON public.notifications
  FOR DELETE TO authenticated
  USING (auth.uid() = recipient_id OR public.is_current_user_owner());

-- TRADE BOUNTIES
DROP POLICY IF EXISTS "trade_bounties_select_all" ON public.trade_bounties;
CREATE POLICY "trade_bounties_select_all" ON public.trade_bounties FOR SELECT USING (true);

DROP POLICY IF EXISTS "trade_bounties_insert_own" ON public.trade_bounties;
CREATE POLICY "trade_bounties_insert_own" ON public.trade_bounties
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id AND NOT public.is_user_banned(auth.uid()));

DROP POLICY IF EXISTS "trade_bounties_update_own_or_owner" ON public.trade_bounties;
CREATE POLICY "trade_bounties_update_own_or_owner" ON public.trade_bounties
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id OR public.is_current_user_owner());

DROP POLICY IF EXISTS "trade_bounties_delete_own_or_owner" ON public.trade_bounties;
CREATE POLICY "trade_bounties_delete_own_or_owner" ON public.trade_bounties
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id OR public.is_current_user_owner());

-- TRADE OFFERS
DROP POLICY IF EXISTS "trade_offers_select_participants" ON public.trade_offers;
CREATE POLICY "trade_offers_select_participants" ON public.trade_offers
  FOR SELECT TO authenticated
  USING (auth.uid() = sender_id OR auth.uid() = recipient_id OR public.is_current_user_owner());

DROP POLICY IF EXISTS "trade_offers_insert_sender" ON public.trade_offers;
CREATE POLICY "trade_offers_insert_sender" ON public.trade_offers
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = sender_id AND NOT public.is_user_banned(auth.uid()));

DROP POLICY IF EXISTS "trade_offers_update_participants" ON public.trade_offers;
CREATE POLICY "trade_offers_update_participants" ON public.trade_offers
  FOR UPDATE TO authenticated
  USING (auth.uid() = sender_id OR auth.uid() = recipient_id OR public.is_current_user_owner());

DROP POLICY IF EXISTS "trade_offers_delete_participants" ON public.trade_offers;
CREATE POLICY "trade_offers_delete_participants" ON public.trade_offers
  FOR DELETE TO authenticated
  USING (auth.uid() = sender_id OR auth.uid() = recipient_id OR public.is_current_user_owner());

-- TRADE ROOMS
DROP POLICY IF EXISTS "trade_rooms_select_all" ON public.trade_rooms;
CREATE POLICY "trade_rooms_select_all" ON public.trade_rooms
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "trade_rooms_insert_participants" ON public.trade_rooms;
CREATE POLICY "trade_rooms_insert_participants" ON public.trade_rooms
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = owner_id OR auth.uid() = requester_id);

DROP POLICY IF EXISTS "trade_rooms_update_participants" ON public.trade_rooms;
CREATE POLICY "trade_rooms_update_participants" ON public.trade_rooms
  FOR UPDATE TO authenticated
  USING (auth.uid() = owner_id OR auth.uid() = requester_id OR public.is_current_user_owner());

DROP POLICY IF EXISTS "trade_rooms_delete_owner" ON public.trade_rooms;
CREATE POLICY "trade_rooms_delete_owner" ON public.trade_rooms
  FOR DELETE TO authenticated
  USING (public.is_current_user_owner());

-- TRADE ROOM OFFERS
DROP POLICY IF EXISTS "trade_room_offers_select_all" ON public.trade_room_offers;
CREATE POLICY "trade_room_offers_select_all" ON public.trade_room_offers FOR SELECT USING (true);

DROP POLICY IF EXISTS "trade_room_offers_insert_participants" ON public.trade_room_offers;
CREATE POLICY "trade_room_offers_insert_participants" ON public.trade_room_offers
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = sender_id
    OR EXISTS (
      SELECT 1 FROM public.trade_rooms r
      WHERE r.id = room_id AND (r.owner_id = auth.uid() OR r.requester_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS "trade_room_offers_update_participants" ON public.trade_room_offers;
CREATE POLICY "trade_room_offers_update_participants" ON public.trade_room_offers
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.trade_rooms r
      WHERE r.id = room_id AND (r.owner_id = auth.uid() OR r.requester_id = auth.uid())
    )
    OR public.is_current_user_owner()
  );

-- TRADE ROOM MESSAGES
DROP POLICY IF EXISTS "trade_room_messages_select_participants" ON public.trade_room_messages;
CREATE POLICY "trade_room_messages_select_participants" ON public.trade_room_messages
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.trade_rooms r
      WHERE r.id = room_id AND (r.owner_id = auth.uid() OR r.requester_id = auth.uid())
    )
    OR public.is_current_user_owner()
  );

DROP POLICY IF EXISTS "trade_room_messages_insert_participants" ON public.trade_room_messages;
CREATE POLICY "trade_room_messages_insert_participants" ON public.trade_room_messages
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = sender_id
    AND EXISTS (
      SELECT 1 FROM public.trade_rooms r
      WHERE r.id = room_id AND (r.owner_id = auth.uid() OR r.requester_id = auth.uid())
    )
  );

-- MEDIA VAULT
DROP POLICY IF EXISTS "media_vault_select_own" ON public.media_vault;
CREATE POLICY "media_vault_select_own" ON public.media_vault
  FOR SELECT TO authenticated
  USING (auth.uid() = owner_id OR public.is_current_user_owner());

DROP POLICY IF EXISTS "media_vault_write_own" ON public.media_vault;
CREATE POLICY "media_vault_write_own" ON public.media_vault
  FOR ALL TO authenticated
  USING (auth.uid() = owner_id OR public.is_current_user_owner())
  WITH CHECK (auth.uid() = owner_id OR public.is_current_user_owner());

-- SITE REQUESTS
DROP POLICY IF EXISTS "site_requests_select_own_or_owner" ON public.site_requests;
CREATE POLICY "site_requests_select_own_or_owner" ON public.site_requests
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.is_current_user_owner());

DROP POLICY IF EXISTS "site_requests_insert_own" ON public.site_requests;
CREATE POLICY "site_requests_insert_own" ON public.site_requests
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "site_requests_owner_update" ON public.site_requests;
CREATE POLICY "site_requests_owner_update" ON public.site_requests
  FOR UPDATE TO authenticated
  USING (public.is_current_user_owner());

DROP POLICY IF EXISTS "site_requests_owner_delete" ON public.site_requests;
CREATE POLICY "site_requests_owner_delete" ON public.site_requests
  FOR DELETE TO authenticated
  USING (public.is_current_user_owner() OR auth.uid() = user_id);

-- SITE SETTINGS
DROP POLICY IF EXISTS "site_settings_select_all" ON public.site_settings;
CREATE POLICY "site_settings_select_all" ON public.site_settings FOR SELECT USING (true);

DROP POLICY IF EXISTS "site_settings_owner_write" ON public.site_settings;
CREATE POLICY "site_settings_owner_write" ON public.site_settings
  FOR ALL TO authenticated
  USING (public.is_current_user_owner())
  WITH CHECK (public.is_current_user_owner());

-- SITE ANNOUNCEMENTS
DROP POLICY IF EXISTS "site_announcements_select_all" ON public.site_announcements;
CREATE POLICY "site_announcements_select_all" ON public.site_announcements FOR SELECT USING (true);

DROP POLICY IF EXISTS "site_announcements_owner_write" ON public.site_announcements;
CREATE POLICY "site_announcements_owner_write" ON public.site_announcements
  FOR ALL TO authenticated
  USING (public.is_current_user_owner())
  WITH CHECK (public.is_current_user_owner());

-- SHOUTBOX MESSAGES
DROP POLICY IF EXISTS "shoutbox_select_all" ON public.shoutbox_messages;
CREATE POLICY "shoutbox_select_all" ON public.shoutbox_messages FOR SELECT USING (true);

DROP POLICY IF EXISTS "shoutbox_insert_own" ON public.shoutbox_messages;
CREATE POLICY "shoutbox_insert_own" ON public.shoutbox_messages
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id AND NOT public.is_user_banned(auth.uid()));

DROP POLICY IF EXISTS "shoutbox_delete_own_or_owner" ON public.shoutbox_messages;
CREATE POLICY "shoutbox_delete_own_or_owner" ON public.shoutbox_messages
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id OR public.is_current_user_owner());

-- SIREN BATTLE ROOMS & VOTES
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

-- ----------------------------------------------------------------------------
-- 7. STORAGE BUCKETS & POLICIES
-- ----------------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public)
VALUES ('aftloz-media', 'aftloz-media', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "aftloz_media_public_read" ON storage.objects;
CREATE POLICY "aftloz_media_public_read"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'aftloz-media');

DROP POLICY IF EXISTS "aftloz_media_auth_upload" ON storage.objects;
CREATE POLICY "aftloz_media_auth_upload"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'aftloz-media' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "aftloz_media_auth_delete" ON storage.objects;
CREATE POLICY "aftloz_media_auth_delete"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'aftloz-media' AND ((storage.foldername(name))[1] = auth.uid()::text OR public.is_current_user_owner()));

-- ----------------------------------------------------------------------------
-- 8. REALTIME PUBLICATION & REPLICA IDENTITY
-- ----------------------------------------------------------------------------

ALTER TABLE public.tracks REPLICA IDENTITY FULL;
ALTER TABLE public.reactions REPLICA IDENTITY FULL;
ALTER TABLE public.comments REPLICA IDENTITY FULL;
ALTER TABLE public.comment_likes REPLICA IDENTITY FULL;
ALTER TABLE public.notifications REPLICA IDENTITY FULL;
ALTER TABLE public.direct_messages REPLICA IDENTITY FULL;
ALTER TABLE public.trade_offers REPLICA IDENTITY FULL;
ALTER TABLE public.trade_rooms REPLICA IDENTITY FULL;
ALTER TABLE public.trade_room_offers REPLICA IDENTITY FULL;
ALTER TABLE public.trade_room_messages REPLICA IDENTITY FULL;
ALTER TABLE public.trade_bounties REPLICA IDENTITY FULL;
ALTER TABLE public.shoutbox_messages REPLICA IDENTITY FULL;
ALTER TABLE public.site_announcements REPLICA IDENTITY FULL;
ALTER TABLE public.crew_requests REPLICA IDENTITY FULL;
ALTER TABLE public.crew_memberships REPLICA IDENTITY FULL;
ALTER TABLE public.crew_edit_requests REPLICA IDENTITY FULL;
ALTER TABLE public.genres REPLICA IDENTITY FULL;
ALTER TABLE public.genre_requests REPLICA IDENTITY FULL;
ALTER TABLE public.genre_suggestions REPLICA IDENTITY FULL;
ALTER TABLE public.site_requests REPLICA IDENTITY FULL;
ALTER TABLE public.siren_battle_rooms REPLICA IDENTITY FULL;
ALTER TABLE public.siren_battle_votes REPLICA IDENTITY FULL;

DO $$
DECLARE
  v_table text;
  v_tables text[] := ARRAY[
    'tracks',
    'reactions',
    'comments',
    'comment_likes',
    'notifications',
    'direct_messages',
    'trade_offers',
    'trade_rooms',
    'trade_room_offers',
    'trade_room_messages',
    'trade_bounties',
    'shoutbox_messages',
    'site_announcements',
    'crew_requests',
    'crew_memberships',
    'crew_edit_requests',
    'genres',
    'genre_requests',
    'genre_suggestions',
    'site_requests',
    'siren_battle_rooms',
    'siren_battle_votes'
  ];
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

-- ----------------------------------------------------------------------------
-- 6. IDEMPOTENT V3 OVERHAUL COLUMNS & PLAY COUNTER RPC
-- ----------------------------------------------------------------------------

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS country_code text;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS og_site_shared_at timestamptz;

ALTER TABLE public.tracks
  ADD COLUMN IF NOT EXISTS plays_count bigint NOT NULL DEFAULT 0;

ALTER TABLE public.crew_requests
  ADD COLUMN IF NOT EXISTS crew_tag text;

ALTER TABLE public.trade_rooms
  ADD COLUMN IF NOT EXISTS dispute_cleared_at timestamptz,
  ADD COLUMN IF NOT EXISTS room_name text,
  ADD COLUMN IF NOT EXISTS owner_last_seen_at timestamptz,
  ADD COLUMN IF NOT EXISTS requester_last_seen_at timestamptz;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'trade_room_offers'
  ) THEN
    ALTER TABLE public.trade_room_offers
      DROP CONSTRAINT IF EXISTS trade_room_offers_media_type_check;
    ALTER TABLE public.trade_room_offers
      ADD CONSTRAINT trade_room_offers_media_type_check
      CHECK (media_type IN ('audio', 'video', 'youtube', 'youtube_music', 'tiktok', 'link'));
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.increment_track_plays(p_track_id uuid)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_plays bigint;
BEGIN
  UPDATE public.tracks
  SET plays_count = COALESCE(plays_count, 0) + 1
  WHERE id = p_track_id
    AND is_hidden = false
  RETURNING plays_count INTO v_plays;

  RETURN COALESCE(v_plays, 0);
END;
$$;

GRANT EXECUTE ON FUNCTION public.increment_track_plays(uuid) TO anon, authenticated;
