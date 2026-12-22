-- Compare booking windows as minutes from midnight. PostgreSQL time arithmetic
-- wraps at midnight, so a 23:00 + 60 minute slot must not make every earlier
-- slot appear to exceed the club's final slot.
DO $$
DECLARE
  v_ready text;
  v_ready_new text;
  v_availability text;
  v_availability_new text;
  v_ready_anchor text := $anchor$IF p_start_time < COALESCE(v_club.booking_open_time, time '05:00') OR v_end_time > COALESCE(v_club.booking_last_slot_time, time '22:00') + (v_slot_minutes::text || ' minutes')::interval THEN$anchor$;
  v_availability_anchor text := $anchor$WHEN slot.t < v_open OR slot.t > v_last OR slot.t + make_interval(mins => v_step) > v_last + make_interval(mins => v_step) THEN false$anchor$;
BEGIN
  SELECT pg_catalog.pg_get_functiondef('public.mobile_booking_assert_ready(text,uuid,uuid,integer,date,time,integer,uuid,uuid,text)'::regprocedure)
    INTO v_ready;
  v_ready_new := replace(
    v_ready,
    v_ready_anchor,
    $replacement$IF p_start_time < COALESCE(v_club.booking_open_time, time '05:00')
    OR (extract(epoch FROM p_start_time)::integer / 60 + p_duration_minutes)
      > (extract(epoch FROM COALESCE(v_club.booking_last_slot_time, time '22:00'))::integer / 60 + v_slot_minutes) THEN$replacement$
  );
  IF v_ready_new = v_ready THEN
    RAISE EXCEPTION 'mobile_booking_assert_ready booking-hours anchor not found';
  END IF;
  IF position(v_ready_anchor IN v_ready) = 0 OR position(v_ready_anchor IN v_ready_new) > 0 THEN
    RAISE EXCEPTION 'mobile_booking_assert_ready booking-hours replacement failed';
  END IF;
  EXECUTE v_ready_new;

  SELECT pg_catalog.pg_get_functiondef('public.mobile_booking_availability(text,uuid,uuid,date)'::regprocedure)
    INTO v_availability;
  v_availability_new := replace(
    v_availability,
    v_availability_anchor,
    $replacement$WHEN slot.t < v_open OR slot.t > v_last THEN false$replacement$
  );
  IF v_availability_new = v_availability THEN
    RAISE EXCEPTION 'mobile_booking_availability booking-hours anchor not found';
  END IF;
  IF position(v_availability_anchor IN v_availability) = 0 OR position(v_availability_anchor IN v_availability_new) > 0 THEN
    RAISE EXCEPTION 'mobile_booking_availability booking-hours replacement failed';
  END IF;
  EXECUTE v_availability_new;
END $$;
