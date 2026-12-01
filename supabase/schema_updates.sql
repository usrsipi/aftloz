-- Idempotent Schema Migration for AFTLOZ
-- Run in your Supabase SQL Editor.

-- 1. Profile columns (banner, 5 social links, and provider identity isolation)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS provider text NOT NULL DEFAULT 'google',
  ADD COLUMN IF NOT EXISTS banner_url text,
  ADD COLUMN IF NOT EXISTS youtube_url text,
  ADD COLUMN IF NOT EXISTS tiktok_url text,
  ADD COLUMN IF NOT EXISTS discord_handle text,
  ADD COLUMN IF NOT EXISTS instagram_url text,
  ADD COLUMN IF NOT EXISTS roblox_url text,
  ADD COLUMN IF NOT EXISTS auth_provider text,
  ADD COLUMN IF NOT EXISTS provider_user_id text;

-- Sync existing provider column from auth_provider if previously populated
UPDATE public.profiles
SET provider = auth_provider
WHERE auth_provider IN ('discord', 'google')
  AND provider <> auth_provider;

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_provider_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_provider_check CHECK (provider IN ('discord', 'google'));

-- Handle format & case-insensitive uniqueness across all providers
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS username_format;
ALTER TABLE public.profiles
  ADD CONSTRAINT username_format CHECK (username ~ '^[a-zA-Z0-9_.-]{3,20}$');

CREATE UNIQUE INDEX IF NOT EXISTS profiles_username_lower_idx
  ON public.profiles (lower(username))
  WHERE username IS NOT NULL;

-- 2. Tag tracks, reactions, and comments with provider
ALTER TABLE public.tracks
  ADD COLUMN IF NOT EXISTS media_type text NOT NULL DEFAULT 'audio',
  ADD COLUMN IF NOT EXISTS provider text NOT NULL DEFAULT 'google';

ALTER TABLE public.reactions
  ADD COLUMN IF NOT EXISTS provider text NOT NULL DEFAULT 'google';

ALTER TABLE public.comments
  ADD COLUMN IF NOT EXISTS parent_id uuid REFERENCES public.comments(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS provider text NOT NULL DEFAULT 'google';

-- Backfill tracks, reactions, and comments provider from matching profile if available
UPDATE public.tracks t
SET provider = p.provider
FROM public.profiles p
WHERE t.user_id = p.id
  AND t.provider <> p.provider;

UPDATE public.reactions r
SET provider = p.provider
FROM public.profiles p
WHERE r.user_id = p.id
  AND r.provider <> p.provider;

UPDATE public.comments c
SET provider = p.provider
FROM public.profiles p
WHERE c.user_id = p.id
  AND c.provider <> p.provider;

-- 3. Safely migrate profiles PK to composite (id, provider) and update FKs
DO $$
DECLARE
  fk_record RECORD;
  pk_cols text[];
BEGIN
  SELECT array_agg(a.attname ORDER BY array_position(i.indkey, a.attnum))
  INTO pk_cols
  FROM pg_index i
  JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
  WHERE i.indrelid = 'public.profiles'::regclass
    AND i.indisprimary;

  IF pk_cols IS DISTINCT FROM ARRAY['id', 'provider'] THEN
    FOR fk_record IN
      SELECT conname, conrelid::regclass AS table_name
      FROM pg_constraint
      WHERE confrelid = 'public.profiles'::regclass
        AND contype = 'f'
    LOOP
      EXECUTE format('ALTER TABLE %s DROP CONSTRAINT IF EXISTS %I', fk_record.table_name, fk_record.conname);
    END LOOP;

    ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_pkey;
    ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_id_key;
    ALTER TABLE public.profiles ADD CONSTRAINT profiles_pkey PRIMARY KEY (id, provider);
  END IF;
END $$;

-- Ensure composite foreign keys exist on tracks, reactions, and comments
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tracks_user_provider_fkey'
      AND conrelid = 'public.tracks'::regclass
  ) THEN
    ALTER TABLE public.tracks
      ADD CONSTRAINT tracks_user_provider_fkey
      FOREIGN KEY (user_id, provider)
      REFERENCES public.profiles(id, provider)
      ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'reactions_user_provider_fkey'
      AND conrelid = 'public.reactions'::regclass
  ) THEN
    ALTER TABLE public.reactions
      ADD CONSTRAINT reactions_user_provider_fkey
      FOREIGN KEY (user_id, provider)
      REFERENCES public.profiles(id, provider)
      ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'comments_user_provider_fkey'
      AND conrelid = 'public.comments'::regclass
  ) THEN
    ALTER TABLE public.comments
      ADD CONSTRAINT comments_user_provider_fkey
      FOREIGN KEY (user_id, provider)
      REFERENCES public.profiles(id, provider)
      ON DELETE CASCADE;
  END IF;
END $$;

-- Allow separate Discord & Google profiles for the same auth.uid() to react independently
DO $$
DECLARE
  uniq_rec RECORD;
BEGIN
  FOR uniq_rec IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.reactions'::regclass
      AND contype = 'u'
      AND conname <> 'reactions_track_user_provider_emoji_key'
  LOOP
    EXECUTE format('ALTER TABLE public.reactions DROP CONSTRAINT IF EXISTS %I', uniq_rec.conname);
  END LOOP;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'reactions_track_user_provider_emoji_key'
      AND conrelid = 'public.reactions'::regclass
  ) THEN
    ALTER TABLE public.reactions
      ADD CONSTRAINT reactions_track_user_provider_emoji_key
      UNIQUE (track_id, user_id, provider, emoji);
  END IF;
END $$;

-- Allow users to delete their own profile (for Danger Zone account deletion)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'profiles'
      AND policyname = 'Users can delete own profile'
  ) THEN
    CREATE POLICY "Users can delete own profile"
      ON public.profiles
      FOR DELETE
      USING (auth.uid() = id);
  END IF;
END $$;

-- 4. Server-side upload cooldown:
-- Trigger 2-minute pause ONLY if user uploaded 3 tracks within a 5-minute rolling window.
CREATE OR REPLACE FUNCTION public.enforce_track_upload_cooldown()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  latest_post timestamptz;
  third_latest_post timestamptz;
BEGIN
  SELECT created_at INTO latest_post
  FROM public.tracks
  WHERE user_id = NEW.user_id
    AND provider = NEW.provider
  ORDER BY created_at DESC
  LIMIT 1;

  SELECT created_at INTO third_latest_post
  FROM public.tracks
  WHERE user_id = NEW.user_id
    AND provider = NEW.provider
  ORDER BY created_at DESC
  OFFSET 2
  LIMIT 1;

  IF latest_post IS NOT NULL
     AND third_latest_post IS NOT NULL
     AND (latest_post - third_latest_post) <= interval '5 minutes'
     AND (now() - latest_post) < interval '2 minutes' THEN
    RAISE EXCEPTION 'Cooldown active: posted 3 times in 5 minutes — wait 2 minutes.'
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
