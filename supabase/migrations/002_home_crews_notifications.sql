-- AFTLOZ Incremental Migration 002:
-- Optional crew location, Crew Edit Requests workflow, Owner notification highlight, and expanded notification types.
-- Run this safely in Supabase SQL Editor after supabase/schema_updates.sql.

-- 1. Make crew_location optional in crew_requests
ALTER TABLE public.crew_requests
  ALTER COLUMN crew_location DROP NOT NULL;

ALTER TABLE public.crew_requests
  ALTER COLUMN crew_location SET DEFAULT '';

DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.crew_requests'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%crew_location%'
  LOOP
    EXECUTE format('ALTER TABLE public.crew_requests DROP CONSTRAINT IF EXISTS %I', r.conname);
  END LOOP;
END $$;

ALTER TABLE public.crew_requests
  ADD CONSTRAINT crew_requests_crew_location_check
  CHECK (crew_location IS NULL OR char_length(crew_location) <= 80);

-- 2. Crew Edit Requests table & RLS
CREATE TABLE IF NOT EXISTS public.crew_edit_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  crew_id uuid NOT NULL REFERENCES public.crew_requests(id) ON DELETE CASCADE,
  crew_name text NOT NULL CHECK (char_length(crew_name) BETWEEN 2 AND 80),
  requester_id uuid NOT NULL,
  requester_provider text NOT NULL CHECK (requester_provider IN ('discord', 'google')),
  edit_field text NOT NULL CHECK (edit_field IN ('crew_name', 'crew_logo', 'crew_type', 'crew_location', 'description', 'other')),
  proposed_value text NOT NULL DEFAULT '' CHECK (char_length(proposed_value) <= 500),
  proposed_logo_url text,
  proposed_logo_public_id text,
  reason_note text NOT NULL CHECK (char_length(reason_note) BETWEEN 3 AND 500),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT crew_edit_requests_requester_fkey
    FOREIGN KEY (requester_id, requester_provider)
    REFERENCES public.profiles(id, provider) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS crew_edit_requests_status_idx
  ON public.crew_edit_requests (status, created_at DESC);

CREATE INDEX IF NOT EXISTS crew_edit_requests_crew_idx
  ON public.crew_edit_requests (crew_id, created_at DESC);

ALTER TABLE public.crew_edit_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "View own or owner crew edit requests" ON public.crew_edit_requests;
CREATE POLICY "View own or owner crew edit requests" ON public.crew_edit_requests
  FOR SELECT USING (
    auth.uid() = requester_id
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_owner = true
    )
  );

DROP POLICY IF EXISTS "Users can submit crew edit requests" ON public.crew_edit_requests;
CREATE POLICY "Users can submit crew edit requests" ON public.crew_edit_requests
  FOR INSERT WITH CHECK (auth.uid() = requester_id);

DROP POLICY IF EXISTS "Owners can review crew edit requests" ON public.crew_edit_requests;
CREATE POLICY "Owners can review crew edit requests" ON public.crew_edit_requests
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

DROP POLICY IF EXISTS "Owners can delete crew edit requests" ON public.crew_edit_requests;
CREATE POLICY "Owners can delete crew edit requests" ON public.crew_edit_requests
  FOR DELETE USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_owner = true
    )
  );

-- 3. Notifications upgrades: is_owner_actor flag & expanded type check
ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS is_owner_actor boolean NOT NULL DEFAULT false;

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
      'dm'
    )
  );

-- 4. Realtime support for crew_edit_requests and notifications
ALTER TABLE public.notifications REPLICA IDENTITY FULL;
ALTER TABLE public.crew_edit_requests REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.crew_edit_requests;
    EXCEPTION
      WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;
