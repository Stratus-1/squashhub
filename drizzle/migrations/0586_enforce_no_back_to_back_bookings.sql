CREATE OR REPLACE FUNCTION public.enforce_no_back_to_back_booking()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_club public.clubs%ROWTYPE;
  v_peak_start time; v_peak_end time; v_peak boolean := false;
  v_actor uuid := auth.uid();
  v_ids uuid[];
  v_name text;
BEGIN
  IF NEW.status IS DISTINCT FROM 'active'
     OR COALESCE(NEW.source, 'squashhub') <> 'squashhub'
     OR NEW.external_id IS NOT NULL
     OR COALESCE(NEW.booking_type, 'match') IN ('ops', 'league')
     OR (NEW.guest_name IS NOT NULL AND (NEW.guest_name ~* '\mleague\M' OR NEW.guest_name ~* '\mround\s*\d')) THEN
    RETURN NEW;
  END IF;
  IF NEW.club_id IS NULL OR NEW.date IS NULL OR NEW.start_time IS NULL OR NEW.end_time IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = 'active'
     AND NEW.date = OLD.date AND NEW.start_time = OLD.start_time AND NEW.end_time = OLD.end_time
     AND NEW.club_member_id IS NOT DISTINCT FROM OLD.club_member_id
     AND NEW.opponent_member_id IS NOT DISTINCT FROM OLD.opponent_member_id THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_club FROM public.clubs WHERE id = NEW.club_id;
  IF NOT FOUND OR NOT COALESCE(v_club.block_back_to_back_bookings, false) THEN RETURN NEW; END IF;

  -- Same exemptions as the booking screen: admins / "unlimited bookings",
  -- and "unlimited off-peak" for slots outside peak hours.
  IF v_actor IS NOT NULL THEN
    IF COALESCE(public.is_club_admin_or_permitted(v_actor, NEW.club_id, 'bookings_unlimited'), false) THEN RETURN NEW; END IF;
    SELECT w.peak_start, w.peak_end INTO v_peak_start, v_peak_end FROM public.club_peak_window(v_club, NEW.date) w;
    v_peak := v_peak_start IS NOT NULL AND v_peak_end IS NOT NULL
              AND NEW.start_time < v_peak_end AND NEW.end_time > v_peak_start;
    IF NOT v_peak AND COALESCE(public.is_club_admin_or_permitted(v_actor, NEW.club_id, 'bookings_unlimited_non_peak'), false) THEN
      RETURN NEW;
    END IF;
  END IF;

  v_ids := array_remove(ARRAY[NEW.club_member_id, NEW.opponent_member_id], NULL);
  IF array_length(v_ids, 1) IS NULL THEN RETURN NEW; END IF;

  SELECT cm.name INTO v_name
  FROM public.bookings b
  JOIN public.club_members cm ON cm.id = ANY(v_ids) AND cm.id IN (b.club_member_id, b.opponent_member_id)
  WHERE b.id <> NEW.id AND b.club_id = NEW.club_id AND b.date = NEW.date
    AND b.status = 'active'
    AND COALESCE(b.source, 'squashhub') = 'squashhub'
    AND b.external_id IS NULL
    AND COALESCE(b.booking_type, 'match') NOT IN ('ops', 'league')
    AND (b.guest_name IS NULL OR (b.guest_name !~* '\mleague\M' AND b.guest_name !~* '\mround\s*\d'))
    AND (b.end_time = NEW.start_time OR b.start_time = NEW.end_time)
  LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'Back-to-back slots aren''t allowed — % already has a booking directly before or after this slot.', COALESCE(v_name, 'a player')
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_no_back_to_back_booking() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_enforce_no_back_to_back_booking ON public.bookings;
CREATE TRIGGER trg_enforce_no_back_to_back_booking
BEFORE INSERT OR UPDATE OF date, start_time, end_time, status, club_member_id, opponent_member_id
ON public.bookings
FOR EACH ROW EXECUTE FUNCTION public.enforce_no_back_to_back_booking();