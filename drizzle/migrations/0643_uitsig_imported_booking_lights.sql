ALTER TABLE public.clubs
  ADD COLUMN IF NOT EXISTS lights_auto_for_imports boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.clubs.lights_auto_for_imports IS 'When true and Shelly lighting is integrated, new ordinary imported bookings request automatic lights. Direct SquashHub bookings are controlled separately by lights_integration_enabled.';

CREATE OR REPLACE FUNCTION public.apply_auto_lights_on_booking()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.club_id IS NULL OR COALESCE(NEW.lights_requested, false) THEN RETURN NEW; END IF;
  IF COALESCE(NEW.booking_type, 'match') = 'match'
     AND NEW.event_id IS NULL AND COALESCE(NEW.status, 'active') = 'active'
     AND EXISTS (
       SELECT 1 FROM public.clubs c
       WHERE c.id = NEW.club_id
         AND c.lights_integration_enabled
         AND (
           COALESCE(NEW.source, 'squashhub') = 'squashhub'
           OR c.lights_auto_for_imports
         )
     ) THEN
    NEW.lights_requested := true;
    NEW.light_fee_split := COALESCE(NEW.light_fee_split, 'booker');
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE TRIGGER trg_bookings_shelly_schedule_upd
AFTER UPDATE ON public.bookings
FOR EACH ROW
WHEN (
  OLD.date IS DISTINCT FROM NEW.date
  OR OLD.start_time IS DISTINCT FROM NEW.start_time
  OR OLD.end_time IS DISTINCT FROM NEW.end_time
  OR OLD.court_id IS DISTINCT FROM NEW.court_id
  OR OLD.status IS DISTINCT FROM NEW.status
  OR OLD.lights_requested IS DISTINCT FROM NEW.lights_requested
)
EXECUTE FUNCTION public.notify_court_lights_schedule();

UPDATE public.clubs
SET lights_auto_for_imports = true
WHERE id = 'd8397b8a-60d3-4c4b-afee-25dab218bf19';