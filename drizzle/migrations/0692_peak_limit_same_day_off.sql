-- Optional club switch: the peak-hour booking limit does not apply to
-- bookings for today (Johannesburg); the total daily limit still applies.
ALTER TABLE public.clubs ADD COLUMN IF NOT EXISTS peak_limit_off_same_day boolean NOT NULL DEFAULT false;

DO $mig$
DECLARE
  v_def text; v_new text;
  v_today text := $t$(now() AT TIME ZONE 'Africa/Johannesburg')::date$t$;
BEGIN
  -- 1. Web / all writers: booking trigger.
  v_def := pg_get_functiondef('public.enforce_peak_booking_cap()'::regprocedure);
  v_new := replace(v_def,
    'IF NOT (NEW.start_time < v_peak_end AND NEW.end_time > v_peak_start) THEN RETURN NEW; END IF;',
    'IF NOT (NEW.start_time < v_peak_end AND NEW.end_time > v_peak_start) THEN RETURN NEW; END IF;
  IF COALESCE(v_club.peak_limit_off_same_day, false) AND NEW.date = ' || v_today || ' THEN RETURN NEW; END IF;');
  IF v_new = v_def THEN RAISE EXCEPTION 'enforce_peak_booking_cap anchor not found'; END IF;
  EXECUTE v_new;

  -- 2. Player app: booking check.
  SELECT pg_get_functiondef(p.oid) INTO STRICT v_def FROM pg_proc p
   WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'mobile_booking_assert_ready';
  v_new := replace(v_def,
    'IF v_club.max_peak_bookings_per_day IS NOT NULL AND v_peak_slot THEN',
    'IF v_club.max_peak_bookings_per_day IS NOT NULL AND v_peak_slot AND NOT (COALESCE(v_club.peak_limit_off_same_day, false) AND p_date = ' || v_today || ') THEN');
  IF v_new = v_def THEN RAISE EXCEPTION 'mobile_booking_assert_ready anchor not found'; END IF;
  EXECUTE v_new;

  -- 3. Player app: slot availability.
  SELECT pg_get_functiondef(p.oid) INTO STRICT v_def FROM pg_proc p
   WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'mobile_booking_availability';
  v_new := replace(v_def,
    'g.peak_slot AND v_club.max_peak_bookings_per_day IS NOT NULL AND g.peak_count >= v_club.max_peak_bookings_per_day',
    'g.peak_slot AND v_club.max_peak_bookings_per_day IS NOT NULL AND NOT (COALESCE(v_club.peak_limit_off_same_day, false) AND p_date = ' || v_today || ') AND g.peak_count >= v_club.max_peak_bookings_per_day');
  IF v_new = v_def THEN RAISE EXCEPTION 'mobile_booking_availability anchor not found'; END IF;
  v_new := replace(v_new,
    $a$'maxPeakBookingsPerDay',v_club.max_peak_bookings_per_day,$a$,
    $a$'maxPeakBookingsPerDay',v_club.max_peak_bookings_per_day,'peakLimitOffSameDay',COALESCE(v_club.peak_limit_off_same_day, false),$a$);
  EXECUTE v_new;

  -- 4. Player app: club settings handoff (additive key).
  SELECT pg_get_functiondef(p.oid) INTO STRICT v_def FROM pg_proc p
   WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'mobile_player_club_context';
  v_new := replace(v_def,
    $a$'max_peak_bookings_per_day',v_club.max_peak_bookings_per_day,$a$,
    $a$'max_peak_bookings_per_day',v_club.max_peak_bookings_per_day,'peak_limit_off_same_day',COALESCE(v_club.peak_limit_off_same_day, false),$a$);
  IF v_new = v_def THEN RAISE EXCEPTION 'mobile_player_club_context anchor not found'; END IF;
  EXECUTE v_new;
END
$mig$;
