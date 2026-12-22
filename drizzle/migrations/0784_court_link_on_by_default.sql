ALTER TABLE public.clubs ALTER COLUMN court_qr_booking_enabled SET DEFAULT true;

-- A club gets its court display link by itself with its first own court; never recreated once the club has had one.
CREATE OR REPLACE FUNCTION public._court_display_default_link()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF COALESCE(NEW.active, true) AND NOT COALESCE(NEW.is_external, false)
     AND NOT EXISTS (SELECT 1 FROM public.court_display_tokens t WHERE t.club_id = NEW.club_id) THEN
    INSERT INTO public.court_display_tokens (club_id) VALUES (NEW.club_id);
  END IF;
  RETURN NEW;
END $function$;

REVOKE ALL ON FUNCTION public._court_display_default_link() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS court_display_default_link ON public.courts;
CREATE TRIGGER court_display_default_link
  AFTER INSERT ON public.courts
  FOR EACH ROW EXECUTE FUNCTION public._court_display_default_link();