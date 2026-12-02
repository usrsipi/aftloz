-- AFTLOZ Incremental Migration 004:
-- 1. Profile Crew badge linkage (crew_id) + Ban / Timeout moderation columns
-- 2. Security helpers: public.is_caller_owner(), public.is_caller_banned()
-- 3. Owner moderation RLS policies on profiles + restrictive non-banned policies
-- 4. public.crew_memberships (Join / Leave Community Crew)
-- 5. public.trade_offers (Real audio-swap Trade offers + accept/decline unlock)
-- 6. public.site_requests (Suggest / Request Site Change -> Owner Hub)
-- 7. Expanded notifications_type_check + Realtime publication updates
-- Run safely in Supabase SQL Editor after migrations 002 and 003.

-- 1. Profiles: crew_id + moderation columns
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS crew_id uuid REFERENCES public.crew_requests(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS banned_until timestamptz,
  ADD COLUMN IF NOT EXISTS is_banned_permanently boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS ban_reason text;

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_ban_reason_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_ban_reason_check
  CHECK (ban_reason IS NULL OR char_length(ban_reason) <= 400);

CREATE INDEX IF NOT EXISTS profiles_crew_id_idx
  ON public.profiles (crew_id);

-- 2. Security helper functions (SECURITY DEFINER to avoid recursive RLS lookups)
CREATE OR REPLACE FUNCTION public.is_caller_owner()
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
      AND is_owner = true
  );
$$;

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
      AND (
        is_banned_permanently = true
        OR (banned_until IS NOT NULL AND banned_until > now())
      )
  );
$$;

-- 3. Owner moderation RLS on profiles & owned content
DROP POLICY IF EXISTS "Owners can moderate any profile" ON public.profiles;
CREATE POLICY "Owners can moderate any profile" ON public.profiles
  FOR UPDATE
  USING (public.is_caller_owner())
  WITH CHECK (public.is_caller_owner());

DROP POLICY IF EXISTS "Owners can delete non-owner profiles" ON public.profiles;
CREATE POLICY "Owners can delete non-owner profiles" ON public.profiles
  FOR DELETE
  USING (public.is_caller_owner() AND is_owner = false);

DROP POLICY IF EXISTS "Owners can delete any reaction" ON public.reactions;
CREATE POLICY "Owners can delete any reaction" ON public.reactions
  FOR DELETE
  USING (public.is_caller_owner());

DROP POLICY IF EXISTS "Owners can delete any comment" ON public.comments;
CREATE POLICY "Owners can delete any comment" ON public.comments
  FOR DELETE
  USING (public.is_caller_owner());

-- Restrict banned accounts from writing new content or editing content
DROP POLICY IF EXISTS "Block banned users inserting tracks" ON public.tracks;
CREATE POLICY "Block banned users inserting tracks" ON public.tracks
  AS RESTRICTIVE FOR INSERT
  WITH CHECK (NOT public.is_caller_banned() OR public.is_caller_owner());

DROP POLICY IF EXISTS "Block banned users updating tracks" ON public.tracks;
CREATE POLICY "Block banned users updating tracks" ON public.tracks
  AS RESTRICTIVE FOR UPDATE
  WITH CHECK (NOT public.is_caller_banned() OR public.is_caller_owner());

DROP POLICY IF EXISTS "Block banned users inserting reactions" ON public.reactions;
CREATE POLICY "Block banned users inserting reactions" ON public.reactions
  AS RESTRICTIVE FOR INSERT
  WITH CHECK (NOT public.is_caller_banned() OR public.is_caller_owner());

DROP POLICY IF EXISTS "Block banned users inserting comments" ON public.comments;
CREATE POLICY "Block banned users inserting comments" ON public.comments
  AS RESTRICTIVE FOR INSERT
  WITH CHECK (NOT public.is_caller_banned() OR public.is_caller_owner());

DROP POLICY IF EXISTS "Block banned users inserting dms" ON public.direct_messages;
CREATE POLICY "Block banned users inserting dms" ON public.direct_messages
  AS RESTRICTIVE FOR INSERT
  WITH CHECK (NOT public.is_caller_banned() OR public.is_caller_owner());

DROP POLICY IF EXISTS "Block banned users inserting friendships" ON public.friendships;
CREATE POLICY "Block banned users inserting friendships" ON public.friendships
  AS RESTRICTIVE FOR INSERT
  WITH CHECK (NOT public.is_caller_banned() OR public.is_caller_owner());

DROP POLICY IF EXISTS "Block banned users inserting crew requests" ON public.crew_requests;
CREATE POLICY "Block banned users inserting crew requests" ON public.crew_requests
  AS RESTRICTIVE FOR INSERT
  WITH CHECK (NOT public.is_caller_banned() OR public.is_caller_owner());

DROP POLICY IF EXISTS "Block banned users inserting genre requests" ON public.genre_requests;
CREATE POLICY "Block banned users inserting genre requests" ON public.genre_requests
  AS RESTRICTIVE FOR INSERT
  WITH CHECK (NOT public.is_caller_banned() OR public.is_caller_owner());

DROP POLICY IF EXISTS "Block banned users inserting genre suggestions" ON public.genre_suggestions;
CREATE POLICY "Block banned users inserting genre suggestions" ON public.genre_suggestions
  AS RESTRICTIVE FOR INSERT
  WITH CHECK (NOT public.is_caller_banned() OR public.is_caller_owner());

-- 4. Community Crew Memberships (1 joined crew per profile identity)
CREATE TABLE IF NOT EXISTS public.crew_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  crew_id uuid NOT NULL REFERENCES public.crew_requests(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  provider text NOT NULL CHECK (provider IN ('discord', 'google')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT crew_memberships_user_fkey
    FOREIGN KEY (user_id, provider)
    REFERENCES public.profiles(id, provider) ON DELETE CASCADE,
  CONSTRAINT crew_memberships_unique_member
    UNIQUE (user_id, provider)
);

CREATE INDEX IF NOT EXISTS crew_memberships_crew_idx
  ON public.crew_memberships (crew_id, created_at DESC);

ALTER TABLE public.crew_memberships ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can view crew memberships" ON public.crew_memberships;
CREATE POLICY "Anyone can view crew memberships" ON public.crew_memberships
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "Non-banned users can join a crew" ON public.crew_memberships;
CREATE POLICY "Non-banned users can join a crew" ON public.crew_memberships
  FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND (NOT public.is_caller_banned() OR public.is_caller_owner())
  );

DROP POLICY IF EXISTS "Non-banned users can switch crew" ON public.crew_memberships;
CREATE POLICY "Non-banned users can switch crew" ON public.crew_memberships
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND (NOT public.is_caller_banned() OR public.is_caller_owner())
  );

DROP POLICY IF EXISTS "Members or owners can leave crew" ON public.crew_memberships;
CREATE POLICY "Members or owners can leave crew" ON public.crew_memberships
  FOR DELETE
  USING (auth.uid() = user_id OR public.is_caller_owner());

-- 5. Audio Trade Offers
CREATE TABLE IF NOT EXISTS public.trade_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid NOT NULL,
  sender_provider text NOT NULL CHECK (sender_provider IN ('discord', 'google')),
  recipient_id uuid NOT NULL,
  recipient_provider text NOT NULL CHECK (recipient_provider IN ('discord', 'google')),
  target_track_id uuid NOT NULL REFERENCES public.tracks(id) ON DELETE CASCADE,
  offered_track_id uuid REFERENCES public.tracks(id) ON DELETE SET NULL,
  offered_audio_url text NOT NULL,
  offered_title text NOT NULL CHECK (char_length(trim(offered_title)) BETWEEN 1 AND 120),
  message text CHECK (message IS NULL OR char_length(message) <= 400),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT trade_offers_sender_fkey
    FOREIGN KEY (sender_id, sender_provider)
    REFERENCES public.profiles(id, provider) ON DELETE CASCADE,
  CONSTRAINT trade_offers_recipient_fkey
    FOREIGN KEY (recipient_id, recipient_provider)
    REFERENCES public.profiles(id, provider) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS trade_offers_recipient_idx
  ON public.trade_offers (recipient_id, recipient_provider, created_at DESC);

CREATE INDEX IF NOT EXISTS trade_offers_sender_idx
  ON public.trade_offers (sender_id, sender_provider, created_at DESC);

CREATE INDEX IF NOT EXISTS trade_offers_target_track_idx
  ON public.trade_offers (target_track_id);

ALTER TABLE public.trade_offers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Participants or owner can view trade offers" ON public.trade_offers;
CREATE POLICY "Participants or owner can view trade offers" ON public.trade_offers
  FOR SELECT
  USING (
    auth.uid() = sender_id
    OR auth.uid() = recipient_id
    OR public.is_caller_owner()
  );

DROP POLICY IF EXISTS "Non-banned users can send trade offers" ON public.trade_offers;
CREATE POLICY "Non-banned users can send trade offers" ON public.trade_offers
  FOR INSERT
  WITH CHECK (
    auth.uid() = sender_id
    AND (NOT public.is_caller_banned() OR public.is_caller_owner())
  );

DROP POLICY IF EXISTS "Recipient can respond to trade offer" ON public.trade_offers;
CREATE POLICY "Recipient can respond to trade offer" ON public.trade_offers
  FOR UPDATE
  USING (auth.uid() = recipient_id OR public.is_caller_owner())
  WITH CHECK (
    (auth.uid() = recipient_id AND (NOT public.is_caller_banned() OR public.is_caller_owner()))
    OR public.is_caller_owner()
  );

DROP POLICY IF EXISTS "Participants or owner can delete trade offer" ON public.trade_offers;
CREATE POLICY "Participants or owner can delete trade offer" ON public.trade_offers
  FOR DELETE
  USING (
    auth.uid() = sender_id
    OR auth.uid() = recipient_id
    OR public.is_caller_owner()
  );

-- 6. Site Feedback / Change Requests
CREATE TABLE IF NOT EXISTS public.site_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  provider text NOT NULL CHECK (provider IN ('discord', 'google')),
  category text NOT NULL CHECK (category IN ('edit', 'change', 'remove', 'idea')),
  description text NOT NULL CHECK (char_length(trim(description)) BETWEEN 5 AND 800),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'reviewed', 'resolved')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT site_requests_user_fkey
    FOREIGN KEY (user_id, provider)
    REFERENCES public.profiles(id, provider) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS site_requests_status_idx
  ON public.site_requests (status, created_at DESC);

ALTER TABLE public.site_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Submitter or owner can view site requests" ON public.site_requests;
CREATE POLICY "Submitter or owner can view site requests" ON public.site_requests
  FOR SELECT
  USING (auth.uid() = user_id OR public.is_caller_owner());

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
  USING (public.is_caller_owner())
  WITH CHECK (public.is_caller_owner());

DROP POLICY IF EXISTS "Owners can delete site requests" ON public.site_requests;
CREATE POLICY "Owners can delete site requests" ON public.site_requests
  FOR DELETE
  USING (public.is_caller_owner() OR auth.uid() = user_id);

-- 7. Expand notification types for trades & site requests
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
      'site_request',
      'dm'
    )
  );

-- 8. Realtime publication updates
ALTER TABLE public.crew_memberships REPLICA IDENTITY FULL;
ALTER TABLE public.trade_offers REPLICA IDENTITY FULL;
ALTER TABLE public.site_requests REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.crew_memberships;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.trade_offers;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.site_requests;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;
