-- 011_daily_shoutbox_reset.sql
-- Automatic 24-hour daily reset for Lobby Chat (public.shoutbox_messages).
-- Messages belong to the current UTC 24-hour day (00:00:00 UTC -> 23:59:59 UTC).
-- Stale messages from previous days are purged both via RPC on load/rollover
-- and automatically via a BEFORE INSERT trigger on the first message of a new day.

CREATE OR REPLACE FUNCTION public.get_daily_shoutbox_window_start()
RETURNS timestamptz
LANGUAGE sql
STABLE
AS $$
  SELECT date_trunc('day', now() AT TIME ZONE 'utc') AT TIME ZONE 'utc';
$$;

CREATE OR REPLACE FUNCTION public.purge_stale_shoutbox_messages()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  deleted_count integer := 0;
BEGIN
  DELETE FROM public.shoutbox_messages
  WHERE created_at < public.get_daily_shoutbox_window_start();

  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$;

REVOKE ALL ON FUNCTION public.purge_stale_shoutbox_messages() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.purge_stale_shoutbox_messages() TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.cleanup_stale_shoutbox_on_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.shoutbox_messages
  WHERE created_at < public.get_daily_shoutbox_window_start();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_cleanup_stale_shoutbox_on_insert ON public.shoutbox_messages;
CREATE TRIGGER trg_cleanup_stale_shoutbox_on_insert
  BEFORE INSERT ON public.shoutbox_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.cleanup_stale_shoutbox_on_insert();
