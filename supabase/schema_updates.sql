-- Idempotent Schema Migration for AFTLOZ
-- Run in your Supabase SQL Editor.

-- 1. Profile columns (banner, crop offset, 5 social links, role-based VIP owner flag, and provider identity isolation)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS provider text NOT NULL DEFAULT 'google',
  ADD COLUMN IF NOT EXISTS banner_url text,
  ADD COLUMN IF NOT EXISTS banner_position_y numeric NOT NULL DEFAULT 50,
  ADD COLUMN IF NOT EXISTS is_owner boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS youtube_url text,
  ADD COLUMN IF NOT EXISTS tiktok_url text,
  ADD COLUMN IF NOT EXISTS discord_handle text,
  ADD COLUMN IF NOT EXISTS instagram_url text,
  ADD COLUMN IF NOT EXISTS roblox_url text,
  ADD COLUMN IF NOT EXISTS auth_provider text,
  ADD COLUMN IF NOT EXISTS provider_user_id text;

-- Ensure initial founder account(s) have is_owner = true in DB
UPDATE public.profiles
SET is_owner = true
WHERE lower(username) = 'usrsipi'
  AND is_owner = false;

-- Prevent non-owners from self-elevating is_owner via client updates
CREATE OR REPLACE FUNCTION public.protect_profile_is_owner()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.is_owner IS TRUE THEN
      -- Allow only if another profile row for this auth user is already an owner
      IF NOT EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = NEW.id AND p.is_owner = true
      ) THEN
        NEW.is_owner := false;
      END IF;
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.is_owner IS DISTINCT FROM OLD.is_owner THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = auth.uid() AND p.is_owner = true
      ) THEN
        NEW.is_owner := OLD.is_owner;
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_is_owner ON public.profiles;
CREATE TRIGGER trg_protect_profile_is_owner
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_is_owner();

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

-- 5. Friendships table & RLS
CREATE TABLE IF NOT EXISTS public.friendships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id uuid NOT NULL,
  requester_provider text NOT NULL CHECK (requester_provider IN ('discord', 'google')),
  addressee_id uuid NOT NULL,
  addressee_provider text NOT NULL CHECK (addressee_provider IN ('discord', 'google')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT friendships_requester_fkey FOREIGN KEY (requester_id, requester_provider) REFERENCES public.profiles(id, provider) ON DELETE CASCADE,
  CONSTRAINT friendships_addressee_fkey FOREIGN KEY (addressee_id, addressee_provider) REFERENCES public.profiles(id, provider) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS friendships_pair_unique_idx
  ON public.friendships (
    LEAST(requester_id::text || ':' || requester_provider, addressee_id::text || ':' || addressee_provider),
    GREATEST(requester_id::text || ':' || requester_provider, addressee_id::text || ':' || addressee_provider)
  );

ALTER TABLE public.friendships ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='friendships' AND policyname='Users can view own friendships') THEN
    CREATE POLICY "Users can view own friendships" ON public.friendships
      FOR SELECT USING (auth.uid() = requester_id OR auth.uid() = addressee_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='friendships' AND policyname='Users can send friend requests') THEN
    CREATE POLICY "Users can send friend requests" ON public.friendships
      FOR INSERT WITH CHECK (auth.uid() = requester_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='friendships' AND policyname='Users can update own friendships') THEN
    CREATE POLICY "Users can update own friendships" ON public.friendships
      FOR UPDATE USING (auth.uid() = requester_id OR auth.uid() = addressee_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='friendships' AND policyname='Users can delete own friendships') THEN
    CREATE POLICY "Users can delete own friendships" ON public.friendships
      FOR DELETE USING (auth.uid() = requester_id OR auth.uid() = addressee_id);
  END IF;
END $$;

-- 6. Direct Messages table & RLS
CREATE TABLE IF NOT EXISTS public.direct_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid NOT NULL,
  sender_provider text NOT NULL CHECK (sender_provider IN ('discord', 'google')),
  recipient_id uuid NOT NULL,
  recipient_provider text NOT NULL CHECK (recipient_provider IN ('discord', 'google')),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT dm_sender_fkey FOREIGN KEY (sender_id, sender_provider) REFERENCES public.profiles(id, provider) ON DELETE CASCADE,
  CONSTRAINT dm_recipient_fkey FOREIGN KEY (recipient_id, recipient_provider) REFERENCES public.profiles(id, provider) ON DELETE CASCADE
);

ALTER TABLE public.direct_messages
  ADD COLUMN IF NOT EXISTS deleted_by_sender boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS deleted_by_recipient boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS direct_messages_recipient_idx
  ON public.direct_messages (recipient_id, recipient_provider, is_read, created_at DESC);

CREATE INDEX IF NOT EXISTS direct_messages_sender_idx
  ON public.direct_messages (sender_id, sender_provider, created_at DESC);

ALTER TABLE public.direct_messages ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='direct_messages' AND policyname='Users can view own messages') THEN
    CREATE POLICY "Users can view own messages" ON public.direct_messages
      FOR SELECT USING (auth.uid() = sender_id OR auth.uid() = recipient_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='direct_messages' AND policyname='Users can send messages') THEN
    CREATE POLICY "Users can send messages" ON public.direct_messages
      FOR INSERT WITH CHECK (auth.uid() = sender_id);
  END IF;
  DROP POLICY IF EXISTS "Recipients can mark messages read" ON public.direct_messages;
  DROP POLICY IF EXISTS "Users can update own side of direct messages" ON public.direct_messages;
  CREATE POLICY "Users can update own side of direct messages" ON public.direct_messages
    FOR UPDATE USING (auth.uid() = sender_id OR auth.uid() = recipient_id)
    WITH CHECK (auth.uid() = sender_id OR auth.uid() = recipient_id);
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='direct_messages' AND policyname='Senders can delete own messages') THEN
    CREATE POLICY "Senders can delete own messages" ON public.direct_messages
      FOR DELETE USING (auth.uid() = sender_id);
  END IF;
END $$;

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
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  UPDATE public.direct_messages
  SET deleted_by_sender = true
  WHERE sender_id = v_uid
    AND sender_provider = p_my_provider
    AND recipient_id = p_partner_id
    AND recipient_provider = p_partner_provider
    AND deleted_by_sender = false;

  UPDATE public.direct_messages
  SET deleted_by_recipient = true,
      is_read = true
  WHERE recipient_id = v_uid
    AND recipient_provider = p_my_provider
    AND sender_id = p_partner_id
    AND sender_provider = p_partner_provider
    AND deleted_by_recipient = false;
END;
$$;

GRANT EXECUTE ON FUNCTION public.delete_dm_conversation(uuid, text, text) TO authenticated;

-- 7. Notifications table & RLS
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id uuid NOT NULL,
  recipient_provider text NOT NULL CHECK (recipient_provider IN ('discord', 'google')),
  actor_id uuid NOT NULL,
  actor_provider text NOT NULL CHECK (actor_provider IN ('discord', 'google')),
  type text NOT NULL,
  track_id uuid REFERENCES public.tracks(id) ON DELETE CASCADE,
  comment_id uuid REFERENCES public.comments(id) ON DELETE CASCADE,
  friendship_id uuid REFERENCES public.friendships(id) ON DELETE CASCADE,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT notifications_recipient_fkey FOREIGN KEY (recipient_id, recipient_provider) REFERENCES public.profiles(id, provider) ON DELETE CASCADE,
  CONSTRAINT notifications_actor_fkey FOREIGN KEY (actor_id, actor_provider) REFERENCES public.profiles(id, provider) ON DELETE CASCADE
);

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications
  ADD CONSTRAINT notifications_type_check CHECK (
    type IN (
      'reaction',
      'comment',
      'reply',
      'friend_request',
      'friend_accepted',
      'crew_request',
      'crew_approved',
      'crew_rejected',
      'dm'
    )
  );

CREATE INDEX IF NOT EXISTS notifications_recipient_idx
  ON public.notifications (recipient_id, recipient_provider, is_read, created_at DESC);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='notifications' AND policyname='Users can view own notifications') THEN
    CREATE POLICY "Users can view own notifications" ON public.notifications
      FOR SELECT USING (auth.uid() = recipient_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='notifications' AND policyname='Users can insert notifications as actor') THEN
    CREATE POLICY "Users can insert notifications as actor" ON public.notifications
      FOR INSERT WITH CHECK (auth.uid() = actor_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='notifications' AND policyname='Users can update own notifications') THEN
    CREATE POLICY "Users can update own notifications" ON public.notifications
      FOR UPDATE USING (auth.uid() = recipient_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='notifications' AND policyname='Users can delete own notifications') THEN
    CREATE POLICY "Users can delete own notifications" ON public.notifications
      FOR DELETE USING (auth.uid() = recipient_id);
  END IF;
END $$;

-- 8. Crew Requests table & RLS (with Crew Type, Logo, Proof Video, and Owner Management)
CREATE TABLE IF NOT EXISTS public.crew_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id uuid NOT NULL,
  requester_provider text NOT NULL CHECK (requester_provider IN ('discord', 'google')),
  crew_name text NOT NULL CHECK (char_length(crew_name) BETWEEN 2 AND 80),
  crew_location text NOT NULL CHECK (char_length(crew_location) BETWEEN 2 AND 80),
  crew_type text NOT NULL DEFAULT 'both' CHECK (crew_type IN ('bass', 'siren', 'both')),
  description text NOT NULL DEFAULT '',
  logo_url text,
  logo_public_id text,
  proof_video_url text,
  proof_video_public_id text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT crew_requests_requester_fkey FOREIGN KEY (requester_id, requester_provider) REFERENCES public.profiles(id, provider) ON DELETE CASCADE
);

ALTER TABLE public.crew_requests
  ADD COLUMN IF NOT EXISTS crew_type text NOT NULL DEFAULT 'both',
  ADD COLUMN IF NOT EXISTS logo_url text,
  ADD COLUMN IF NOT EXISTS logo_public_id text,
  ADD COLUMN IF NOT EXISTS proof_video_url text,
  ADD COLUMN IF NOT EXISTS proof_video_public_id text,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz;

ALTER TABLE public.crew_requests DROP CONSTRAINT IF EXISTS crew_requests_type_check;
ALTER TABLE public.crew_requests
  ADD CONSTRAINT crew_requests_type_check CHECK (crew_type IN ('bass', 'siren', 'both'));

ALTER TABLE public.crew_requests DROP CONSTRAINT IF EXISTS crew_requests_description_check;
ALTER TABLE public.crew_requests
  ADD CONSTRAINT crew_requests_description_check CHECK (char_length(description) <= 500);

ALTER TABLE public.crew_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own or creator crew requests" ON public.crew_requests;
DROP POLICY IF EXISTS "View own approved or owner crew requests" ON public.crew_requests;
CREATE POLICY "View own approved or owner crew requests" ON public.crew_requests
  FOR SELECT USING (
    status = 'approved'
    OR auth.uid() = requester_id
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_owner = true
    )
  );

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='crew_requests' AND policyname='Users can submit crew requests') THEN
    CREATE POLICY "Users can submit crew requests" ON public.crew_requests
      FOR INSERT WITH CHECK (auth.uid() = requester_id);
  END IF;
END $$;

DROP POLICY IF EXISTS "Owners can review crew requests" ON public.crew_requests;
CREATE POLICY "Owners can review crew requests" ON public.crew_requests
  FOR UPDATE USING (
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

DROP POLICY IF EXISTS "Owners can delete crew requests" ON public.crew_requests;
CREATE POLICY "Owners can delete crew requests" ON public.crew_requests
  FOR DELETE USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_owner = true
    )
  );

CREATE OR REPLACE FUNCTION public.check_crew_name_status(input_name text)
RETURNS TABLE(has_pending boolean, has_approved boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    EXISTS (
      SELECT 1 FROM public.crew_requests
      WHERE lower(trim(crew_name)) = lower(trim(input_name))
        AND status = 'pending'
    ) AS has_pending,
    EXISTS (
      SELECT 1 FROM public.crew_requests
      WHERE lower(trim(crew_name)) = lower(trim(input_name))
        AND status = 'approved'
    ) AS has_approved;
$$;

GRANT EXECUTE ON FUNCTION public.check_crew_name_status(text) TO anon, authenticated;

-- 9. Enable Replica Identity FULL & Realtime for Live Feed, DMs, Notifications, Friendships, and Crew Requests
ALTER TABLE public.tracks REPLICA IDENTITY FULL;
ALTER TABLE public.reactions REPLICA IDENTITY FULL;
ALTER TABLE public.comments REPLICA IDENTITY FULL;
ALTER TABLE public.direct_messages REPLICA IDENTITY FULL;
ALTER TABLE public.notifications REPLICA IDENTITY FULL;
ALTER TABLE public.crew_requests REPLICA IDENTITY FULL;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.tracks;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.reactions;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.comments;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.direct_messages;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.friendships;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.crew_requests;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
