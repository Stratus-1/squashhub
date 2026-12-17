DO $$
DECLARE v_def text; v_new text;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_def FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'mobile_booking_availability';
  v_new := replace(v_def,
    $a$(p_date=v_now AND slot.t + make_interval(mins => v_step) <= (now() AT TIME ZONE 'Africa/Johannesburg')::time::interval)$a$,
    $a$(p_date=v_now AND slot.t::interval + make_interval(mins => v_step) <= (now() AT TIME ZONE 'Africa/Johannesburg')::time::interval)$a$);
  IF v_new = v_def THEN RAISE EXCEPTION 'mobile_booking_availability: comparison not found'; END IF;
  EXECUTE v_new;
END $$;