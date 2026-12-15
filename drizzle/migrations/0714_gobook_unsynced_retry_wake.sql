CREATE OR REPLACE FUNCTION public.wake_gobook_unsynced_retry()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_secret text;
BEGIN
  IF NEW.gobook_sync_status = 'pending' AND (TG_OP = 'INSERT' OR OLD.gobook_sync_status IS DISTINCT FROM 'pending') THEN
    -- Waking the worker must never stop a booking from being saved; the hourly backstop catches a missed wake.
    BEGIN
      SELECT value INTO v_secret FROM public.app_settings WHERE key = 'gobook_retry_private_internal_secret';
      IF COALESCE(v_secret, '') <> '' THEN
        PERFORM net.http_post(
          url := 'https://bzbuppwzljadulwntjys.supabase.co/functions/v1/gobook-api',
          headers := jsonb_build_object('Content-Type', 'application/json', 'x-internal-secret', v_secret),
          body := jsonb_build_object('action', 'retry_unsynced'));
      END IF;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'gobook retry wake failed: %', SQLERRM;
    END;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.wake_gobook_unsynced_retry() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS zzzz_wake_gobook_unsynced_retry ON public.bookings;
CREATE TRIGGER zzzz_wake_gobook_unsynced_retry AFTER INSERT OR UPDATE OF gobook_sync_status ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.wake_gobook_unsynced_retry();