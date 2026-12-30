CREATE OR REPLACE FUNCTION public.apply_auto_lights_on_booking()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
  IF NEW.club_id IS NULL OR COALESCE(NEW.lights_requested, false) THEN RETURN NEW; END IF;
  IF NEW.event_id IS NOT NULL THEN
    IF COALESCE(NEW.status, 'active') = 'active'
       AND EXISTS (SELECT 1 FROM public.clubs c JOIN public.club_events e ON e.club_id=c.id
         WHERE c.id=NEW.club_id AND c.lights_integration_enabled
           AND e.id=NEW.event_id AND e.status='active') THEN
      NEW.lights_requested := true;
    END IF;
    RETURN NEW;
  END IF;
  IF COALESCE(NEW.booking_type, 'match') = 'match'
     AND COALESCE(NEW.status, 'active') = 'active'
     AND EXISTS (SELECT 1 FROM public.clubs c WHERE c.id=NEW.club_id
       AND c.lights_integration_enabled
       AND (COALESCE(NEW.source, 'squashhub')='squashhub' OR c.lights_auto_for_imports)) THEN
    NEW.lights_requested := true;
    NEW.light_fee_split := COALESCE(NEW.light_fee_split, 'booker');
  END IF;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.enforce_event_automatic_lights()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
  IF EXISTS (SELECT 1 FROM public.clubs c WHERE c.id=NEW.club_id AND c.lights_integration_enabled) THEN
    NEW.lights_auto_on := true;
  END IF;
  RETURN NEW;
END $function$;
REVOKE ALL ON FUNCTION public.enforce_event_automatic_lights() FROM PUBLIC;
CREATE TRIGGER trg_event_automatic_lights BEFORE INSERT OR UPDATE OF lights_auto_on, club_id
ON public.club_events FOR EACH ROW EXECUTE FUNCTION public.enforce_event_automatic_lights();