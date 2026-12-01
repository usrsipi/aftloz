-- Optional schema enhancements for AFTLOZ V1.1
-- Run in your Supabase SQL Editor if these columns are not yet present.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS banner_url text;

ALTER TABLE public.tracks
  ADD COLUMN IF NOT EXISTS media_type text NOT NULL DEFAULT 'audio';

ALTER TABLE public.comments
  ADD COLUMN IF NOT EXISTS parent_id uuid REFERENCES public.comments(id) ON DELETE CASCADE;
