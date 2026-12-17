-- A slot that has started but not ended stays bookable, as on the web grid (Bookings.tsx: past only once fully ended).
DO $$
DECLARE v_def text; v_new text;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_def FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'mobile_booking_assert_ready';
  v_new := replace(v_def,
    $a$AND p_start_time <= (now() AT TIME ZONE 'Africa/Johannesburg')::time THEN$a$,
    $a$AND v_end_time > p_start_time AND v_end_time <= (now() AT TIME ZONE 'Africa/Johannesburg')::time THEN$a$);
  IF v_new = v_def THEN RAISE EXCEPTION 'mobile_booking_assert_ready: past-time check not found'; END IF;
  EXECUTE v_new;

  SELECT pg_get_functiondef(p.oid) INTO v_def FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'mobile_booking_availability';
  v_new := replace(v_def,
    $a$(p_date=v_now AND slot.t <= (now() AT TIME ZONE 'Africa/Johannesburg')::time)$a$,
    $a$(p_date=v_now AND slot.t + make_interval(mins => v_step) <= (now() AT TIME ZONE 'Africa/Johannesburg')::time::interval)$a$);
  IF v_new = v_def THEN RAISE EXCEPTION 'mobile_booking_availability: past-time check not found'; END IF;
  EXECUTE v_new;
END $$;