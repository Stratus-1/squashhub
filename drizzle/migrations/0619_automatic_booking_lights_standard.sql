CREATE OR REPLACE FUNCTION public.apply_auto_lights_on_booking()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.club_id IS NULL OR COALESCE(NEW.lights_requested, false) THEN RETURN NEW; END IF;
  IF COALESCE(NEW.source, 'squashhub') = 'squashhub' AND COALESCE(NEW.booking_type, 'match') = 'match'
     AND NEW.event_id IS NULL AND COALESCE(NEW.status, 'active') = 'active'
     AND EXISTS (SELECT 1 FROM public.clubs c WHERE c.id = NEW.club_id AND c.lights_integration_enabled) THEN
    NEW.lights_requested := true;
    NEW.light_fee_split := COALESCE(NEW.light_fee_split, 'booker');
  END IF;
  RETURN NEW;
END $$;
COMMENT ON COLUMN public.clubs.lights_auto_with_booking IS 'DEPRECATED: new ordinary SquashHub bookings request lights whenever lights_integration_enabled is true. Retained for old clients; no longer controls automatic lighting.';