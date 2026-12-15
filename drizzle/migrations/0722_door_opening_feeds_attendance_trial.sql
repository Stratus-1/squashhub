-- Door openings also feed the attendance-only trial (observation), not only courts with the arrival check on.
-- Arrival-checked courts keep their rule unchanged (30 minutes before start until the end).
-- Attendance-only bookings accept a door opening from 60 minutes before start; an arrival row there only
-- removes the game from the review list and never drives lights, bookings or penalties.
CREATE OR REPLACE FUNCTION public.arrival_from_door_event()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE b public.bookings; v_now timestamp := (now() AT TIME ZONE 'Africa/Johannesburg'); v_checked boolean; v_counts boolean;
BEGIN
  IF NEW.club_member_id IS NULL OR NEW.club_id IS NULL THEN RETURN NEW; END IF;
  IF NOT (NEW.event_type IN ('shelly_pulse', 'shelly_ble_fallback')
          OR (NEW.event_type = 'device_command' AND NEW.raw->>'category' = 'access')) THEN RETURN NEW; END IF;
  BEGIN
    FOR b IN
      SELECT bk.* FROM public.bookings bk
       WHERE bk.club_id = NEW.club_id AND bk.date = v_now::date AND bk.status = 'active'
         AND (bk.club_member_id = NEW.club_member_id OR bk.opponent_member_id = NEW.club_member_id)
         AND v_now >= (bk.date + bk.start_time) - interval '60 minutes' AND v_now < (bk.date + bk.end_time)
    LOOP
      v_checked := public._booking_arrival_checked(b);
      IF v_checked THEN
        v_counts := v_now >= (b.date + b.start_time) - interval '30 minutes';
      ELSE
        v_counts := public._booking_observation_enabled(b);
      END IF;
      IF v_counts AND NOT EXISTS (SELECT 1 FROM public.booking_arrivals a WHERE a.booking_id = b.id) THEN
        INSERT INTO public.booking_arrivals(club_id, booking_id, club_member_id, source)
        VALUES (b.club_id, b.id, NEW.club_member_id, 'door');
      END IF;
    END LOOP;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'arrival_from_door_event: %', SQLERRM;
  END;
  RETURN NEW;
END $function$;