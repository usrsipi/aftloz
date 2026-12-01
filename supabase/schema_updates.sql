-- Schema enhancements for AFTLOZ
-- Run in your Supabase SQL Editor.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS banner_url text,
  ADD COLUMN IF NOT EXISTS youtube_url text,
  ADD COLUMN IF NOT EXISTS tiktok_url text,
  ADD COLUMN IF NOT EXISTS discord_handle text,
  ADD COLUMN IF NOT EXISTS auth_provider text,
  ADD COLUMN IF NOT EXISTS provider_user_id text;

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS username_format;
ALTER TABLE public.profiles ADD CONSTRAINT username_format CHECK (username ~ '^[a-zA-Z0-9_.-]{3,20}$');

-- Enforce case-insensitive unique usernames
CREATE UNIQUE INDEX IF NOT EXISTS profiles_username_lower_idx
  ON public.profiles (lower(username))
  WHERE username IS NOT NULL;

ALTER TABLE public.tracks
  ADD COLUMN IF NOT EXISTS media_type text NOT NULL DEFAULT 'audio';

ALTER TABLE public.comments
  ADD COLUMN IF NOT EXISTS parent_id uuid REFERENCES public.comments(id) ON DELETE CASCADE;

-- Optional server-side cooldown enforcement (matches UPLOAD_COOLDOWN_CONFIG: 5 min / 3 per hour)
CREATE OR REPLACE FUNCTION public.enforce_track_upload_cooldown()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  latest_post timestamptz;
  hourly_count integer;
BEGIN
  SELECT max(created_at) INTO latest_post
  FROM public.tracks
  WHERE user_id = NEW.user_id;

  IF latest_post IS NOT NULL AND (now() - latest_post) < interval '5 minutes' THEN
    RAISE EXCEPTION 'Cooldown active: please wait at least 5 minutes between drops.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT count(*) INTO hourly_count
  FROM public.tracks
  WHERE user_id = NEW.user_id
    AND created_at > (now() - interval '60 minutes');

  IF hourly_count >= 3 THEN
    RAISE EXCEPTION 'Hourly upload limit reached (3 drops per 60 minutes).'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_track_upload_cooldown ON public.tracks;
CREATE TRIGGER trg_enforce_track_upload_cooldown
  BEFORE INSERT ON public.tracks
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_track_upload_cooldown();
