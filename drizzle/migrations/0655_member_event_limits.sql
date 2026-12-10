ALTER TABLE public.clubs
  ADD COLUMN IF NOT EXISTS max_member_event_occurrences integer NOT NULL DEFAULT 4;
ALTER TABLE public.clubs ALTER COLUMN max_member_events_per_month SET DEFAULT 1;
ALTER TABLE public.clubs
  ADD CONSTRAINT clubs_max_member_event_occurrences_chk
  CHECK (max_member_event_occurrences BETWEEN 1 AND 52);

COMMENT ON COLUMN public.clubs.max_member_event_occurrences IS
  'Most occurrences an ordinary member may give one event he creates (admins and event managers are not limited).';

-- Ordinary members creating events: the club''s limits are enforced here, not only on screen.
CREATE OR REPLACE FUNCTION public.guard_member_club_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_max_events integer;
  v_max_occ integer;
  v_count integer;
  v_occ integer;
BEGIN
  IF v_uid IS NULL THEN RETURN NEW; END IF;
  IF public.is_platform_admin(v_uid)
     OR public.is_club_admin_or_permitted(v_uid, NEW.club_id, 'events')
     OR public.is_club_admin_or_permitted(v_uid, NEW.club_id, 'bookings_unlimited')
     OR public.is_club_admin_or_permitted(v_uid, NEW.club_id, 'bookings_unlimited_non_peak') THEN
    RETURN NEW;
  END IF;

  SELECT c.max_member_events_per_month, c.max_member_event_occurrences
    INTO v_max_events, v_max_occ
    FROM public.clubs c WHERE c.id = NEW.club_id;
  v_max_events := COALESCE(v_max_events, 1);
  v_max_occ := COALESCE(v_max_occ, 4);
  v_occ := CASE WHEN COALESCE(NEW.recurrence, 'once') = 'once' THEN 1 ELSE COALESCE(NEW.num_instances, 1) END;

  IF TG_OP = 'INSERT' THEN
    IF v_max_events <= 0 THEN
      RAISE EXCEPTION 'Members are not allowed to create events at this club. Please contact an admin.';
    END IF;
    SELECT count(*) INTO v_count
      FROM public.club_events e
     WHERE e.club_id = NEW.club_id
       AND e.created_by = v_uid
       AND e.status <> 'cancelled'
       AND e.created_at >= (date_trunc('month', now() AT TIME ZONE 'Africa/Johannesburg') AT TIME ZONE 'Africa/Johannesburg');
    IF v_count >= v_max_events THEN
      RAISE EXCEPTION 'Monthly event limit reached (max % per month). Please ask an admin to create more.', v_max_events;
    END IF;
    IF v_occ > v_max_occ THEN
      RAISE EXCEPTION 'Members may repeat an event at most % times. Please ask an admin to create a longer series.', v_max_occ;
    END IF;
    IF NEW.light_fee_split = 'none' THEN
      RAISE EXCEPTION 'Only club management can have the club cover the light fees. Choose yourself or split among attendees.';
    END IF;
    NEW.is_club_booking := false;
  ELSE
    IF (NEW.num_instances IS DISTINCT FROM OLD.num_instances OR NEW.recurrence IS DISTINCT FROM OLD.recurrence)
       AND v_occ > v_max_occ THEN
      RAISE EXCEPTION 'Members may repeat an event at most % times. Please ask an admin to create a longer series.', v_max_occ;
    END IF;
    IF NEW.light_fee_split = 'none' AND OLD.light_fee_split IS DISTINCT FROM 'none' THEN
      RAISE EXCEPTION 'Only club management can have the club cover the light fees. Choose yourself or split among attendees.';
    END IF;
    IF NEW.is_club_booking AND NOT COALESCE(OLD.is_club_booking, false) THEN
      NEW.is_club_booking := false;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_member_club_event() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_member_club_event ON public.club_events;
CREATE TRIGGER trg_guard_member_club_event
  BEFORE INSERT OR UPDATE ON public.club_events
  FOR EACH ROW EXECUTE FUNCTION public.guard_member_club_event();