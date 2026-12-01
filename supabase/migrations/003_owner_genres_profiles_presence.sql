-- AFTLOZ Incremental Migration 003:
-- Display name vs @handle (7-day handle cooldown), Discord accent color,
-- Track genres, Genre Requests, Crowd Genre Suggestions, Owner God-Mode RLS,
-- and Realtime publication updates.
-- Run safely in Supabase SQL Editor after supabase/schema_updates.sql and 002_home_crews_notifications.sql.

-- 1. Profiles: display_name, handle_changed_at, discord_accent_color
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS display_name text,
  ADD COLUMN IF NOT EXISTS handle_changed_at timestamptz,
  ADD COLUMN IF NOT EXISTS discord_accent_color text;

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_display_name_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_display_name_check
  CHECK (display_name IS NULL OR char_length(display_name) <= 40);

-- Enforce 7-day cooldown whenever @handle (username) changes (display_name changes have NO cooldown)
CREATE OR REPLACE FUNCTION public.enforce_profile_handle_cooldown()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.username IS NOT NULL AND NEW.handle_changed_at IS NULL THEN
      NEW.handle_changed_at := now();
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.username IS DISTINCT FROM OLD.username THEN
      IF OLD.username IS NOT NULL
         AND OLD.handle_changed_at IS NOT NULL
         AND now() < (OLD.handle_changed_at + interval '7 days') THEN
        RAISE EXCEPTION 'Handle can only be changed once every 7 days.'
          USING ERRCODE = 'P0001';
      END IF;
      NEW.handle_changed_at := now();
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_profile_handle_cooldown ON public.profiles;
CREATE TRIGGER trg_enforce_profile_handle_cooldown
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_profile_handle_cooldown();

-- 2. Tracks: genre column + Owner God-Mode RLS (is_owner = true can edit/delete any post)
ALTER TABLE public.tracks
  ADD COLUMN IF NOT EXISTS genre text NOT NULL DEFAULT 'Undetermined';

CREATE INDEX IF NOT EXISTS tracks_genre_idx
  ON public.tracks (genre, created_at DESC);

DROP POLICY IF EXISTS "Owners can update any track" ON public.tracks;
CREATE POLICY "Owners can update any track" ON public.tracks
  FOR UPDATE
  USING (
    auth.uid() = user_id
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_owner = true
    )
  )
  WITH CHECK (
    auth.uid() = user_id
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_owner = true
    )
  );

DROP POLICY IF EXISTS "Owners can delete any track" ON public.tracks;
CREATE POLICY "Owners can delete any track" ON public.tracks
  FOR DELETE
  USING (
    auth.uid() = user_id
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_owner = true
    )
  );

-- 3. Approved Genres table
CREATE TABLE IF NOT EXISTS public.genres (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 40),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS genres_name_lower_idx
  ON public.genres (lower(trim(name)));

INSERT INTO public.genres (name)
VALUES
  ('Deck'),
  ('Drownouts'),
  ('Lagu Acara'),
  ('Reggae'),
  ('Rap'),
  ('Futez'),
  ('Chill')
ON CONFLICT DO NOTHING;

ALTER TABLE public.genres ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can view approved genres" ON public.genres;
CREATE POLICY "Anyone can view approved genres" ON public.genres
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "Owners can manage approved genres" ON public.genres;
CREATE POLICY "Owners can manage approved genres" ON public.genres
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_owner = true
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_owner = true
    )
  );

-- 4. Genre Requests table (when uploader chooses "Other" -> Request a New Genre)
CREATE TABLE IF NOT EXISTS public.genre_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  track_id uuid REFERENCES public.tracks(id) ON DELETE SET NULL,
  requester_id uuid NOT NULL,
  requester_provider text NOT NULL CHECK (requester_provider IN ('discord', 'google')),
  requested_genre text NOT NULL CHECK (char_length(trim(requested_genre)) BETWEEN 2 AND 40),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT genre_requests_requester_fkey
    FOREIGN KEY (requester_id, requester_provider)
    REFERENCES public.profiles(id, provider) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS genre_requests_status_idx
  ON public.genre_requests (status, created_at DESC);

ALTER TABLE public.genre_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "View own or owner genre requests" ON public.genre_requests;
CREATE POLICY "View own or owner genre requests" ON public.genre_requests
  FOR SELECT USING (
    auth.uid() = requester_id
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_owner = true
    )
  );

DROP POLICY IF EXISTS "Users can submit genre requests" ON public.genre_requests;
CREATE POLICY "Users can submit genre requests" ON public.genre_requests
  FOR INSERT WITH CHECK (auth.uid() = requester_id);

DROP POLICY IF EXISTS "Owners can review genre requests" ON public.genre_requests;
CREATE POLICY "Owners can review genre requests" ON public.genre_requests
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_owner = true
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_owner = true
    )
  );

DROP POLICY IF EXISTS "Owners can delete genre requests" ON public.genre_requests;
CREATE POLICY "Owners can delete genre requests" ON public.genre_requests
  FOR DELETE USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_owner = true
    )
  );

-- 5. Crowd Genre Suggestions table (community suggestions on "Undetermined" posts)
CREATE TABLE IF NOT EXISTS public.genre_suggestions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  track_id uuid NOT NULL REFERENCES public.tracks(id) ON DELETE CASCADE,
  suggester_id uuid NOT NULL,
  suggester_provider text NOT NULL CHECK (suggester_provider IN ('discord', 'google')),
  suggested_genre text NOT NULL CHECK (char_length(trim(suggested_genre)) BETWEEN 2 AND 40),
  is_new_genre boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT genre_suggestions_suggester_fkey
    FOREIGN KEY (suggester_id, suggester_provider)
    REFERENCES public.profiles(id, provider) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS genre_suggestions_status_idx
  ON public.genre_suggestions (status, created_at DESC);

CREATE INDEX IF NOT EXISTS genre_suggestions_track_idx
  ON public.genre_suggestions (track_id, created_at DESC);

ALTER TABLE public.genre_suggestions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "View own track or owner genre suggestions" ON public.genre_suggestions;
CREATE POLICY "View own track or owner genre suggestions" ON public.genre_suggestions
  FOR SELECT USING (
    auth.uid() = suggester_id
    OR EXISTS (
      SELECT 1 FROM public.tracks t
      WHERE t.id = track_id AND t.user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_owner = true
    )
  );

DROP POLICY IF EXISTS "Users can submit genre suggestions" ON public.genre_suggestions;
CREATE POLICY "Users can submit genre suggestions" ON public.genre_suggestions
  FOR INSERT WITH CHECK (auth.uid() = suggester_id);

DROP POLICY IF EXISTS "Owners can review genre suggestions" ON public.genre_suggestions;
CREATE POLICY "Owners can review genre suggestions" ON public.genre_suggestions
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_owner = true
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_owner = true
    )
  );

DROP POLICY IF EXISTS "Owners can delete genre suggestions" ON public.genre_suggestions;
CREATE POLICY "Owners can delete genre suggestions" ON public.genre_suggestions
  FOR DELETE USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_owner = true
    )
  );

-- 6. Notifications expanded types for genre requests & suggestions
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
      'dm'
    )
  );

-- 7. Realtime publication updates
ALTER TABLE public.profiles REPLICA IDENTITY FULL;
ALTER TABLE public.genres REPLICA IDENTITY FULL;
ALTER TABLE public.genre_requests REPLICA IDENTITY FULL;
ALTER TABLE public.genre_suggestions REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.profiles;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.genres;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.genre_requests;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.genre_suggestions;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;
