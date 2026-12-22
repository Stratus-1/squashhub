-- Runs the change of 0773_mobile_booking_hours_minute_math (GitHub PR #11) on databases where the
-- migrator skipped that entry because later-dated migrations were already recorded. The replacement
-- text is identical to 0773. Where 0773 itself already ran (a fresh replay), nothing is changed.
DO $$
DECLARE
  v_ready text;
  v_availability text;
  v_ready_anchor text := $anchor$IF p_start_time < COALESCE(v_club.booking_open_time, time '05:00') OR v_end_time > COALESCE(v_club.booking_last_slot_time, time '22:00') + (v_slot_minutes::text || ' minutes')::interval THEN$anchor$;
  v_ready_fixed text := $replacement$IF p_start_time < COALESCE(v_club.booking_open_time, time '05:00')
    OR (extract(epoch FROM p_start_time)::integer / 60 + p_duration_minutes)
      > (extract(epoch FROM COALESCE(v_club.booking_last_slot_time, time '22:00'))::integer / 60 + v_slot_minutes) THEN$replacement$;
  v_availability_anchor text := $anchor$WHEN slot.t < v_open OR slot.t > v_last OR slot.t + make_interval(mins => v_step) > v_last + make_interval(mins => v_step) THEN false$anchor$;
  v_availability_fixed text := $replacement$WHEN slot.t < v_open OR slot.t > v_last THEN false$replacement$;
BEGIN
  SELECT pg_catalog.pg_get_functiondef('public.mobile_booking_assert_ready(text,uuid,uuid,integer,date,time,integer,uuid,uuid,text)'::regprocedure)
    INTO v_ready;
  IF position(v_ready_anchor IN v_ready) > 0 THEN
    EXECUTE replace(v_ready, v_ready_anchor, v_ready_fixed);
  ELSIF position(v_ready_fixed IN v_ready) = 0 THEN
    RAISE EXCEPTION 'mobile_booking_assert_ready booking-hours anchor not found';
  END IF;

  SELECT pg_catalog.pg_get_functiondef('public.mobile_booking_availability(text,uuid,uuid,date)'::regprocedure)
    INTO v_availability;
  IF position(v_availability_anchor IN v_availability) > 0 THEN
    EXECUTE replace(v_availability, v_availability_anchor, v_availability_fixed);
  ELSIF position(v_availability_fixed IN v_availability) = 0 THEN
    RAISE EXCEPTION 'mobile_booking_availability booking-hours anchor not found';
  END IF;

  -- Fail closed unless both live functions now carry the minute arithmetic and no wrapped expression.
  IF position(v_ready_anchor IN pg_catalog.pg_get_functiondef('public.mobile_booking_assert_ready(text,uuid,uuid,integer,date,time,integer,uuid,uuid,text)'::regprocedure)) > 0
     OR position(v_availability_anchor IN pg_catalog.pg_get_functiondef('public.mobile_booking_availability(text,uuid,uuid,date)'::regprocedure)) > 0 THEN
    RAISE EXCEPTION 'booking-hours replacement failed';
  END IF;
END $$;