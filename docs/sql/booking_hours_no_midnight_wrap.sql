-- PROPOSED / UNAPPLIED. Not in the Drizzle journal: do not run against Cloud until authorised.
-- Later apply through lov_database migration with this file as source_path.
-- Only replace the two existing RPC bodies; preserve identity, grants, owner, configuration,
-- JSON payloads, membership rules, duration/grid, last-START convention and all other checks.
-- A single DO statement validates every anchor before either function is replaced.
DO $migration$
DECLARE
  signatures text[] := ARRAY[
    'public.mobile_booking_availability(text,uuid,uuid,date)',
    'public.mobile_booking_assert_ready(text,uuid,uuid,integer,date,time without time zone,integer,uuid,uuid,text)'
  ];
  definitions text[];
  anchors text[] := ARRAY[
    $a$slot.t + make_interval(mins => v_step) > v_last + make_interval(mins => v_step)$a$,
    $a$v_end_time > COALESCE(v_club.booking_last_slot_time, time '22:00') + (v_slot_minutes::text || ' minutes')::interval$a$,
    $a$v_end_time > p_start_time AND v_end_time <= (now() AT TIME ZONE 'Africa/Johannesburg')::time$a$
  ];
  replacements text[] := ARRAY[
    $a$slot.t::interval + make_interval(mins => v_step) > v_last::interval + make_interval(mins => v_step)$a$,
    $a$p_date + p_start_time + make_interval(mins => p_duration_minutes) > p_date + COALESCE(v_club.booking_last_slot_time, time '22:00') + make_interval(mins => v_slot_minutes)$a$,
    $a$p_date + p_start_time + make_interval(mins => p_duration_minutes) <= (now() AT TIME ZONE 'Africa/Johannesburg')$a$
  ];
  i integer; target integer; d text; fn regprocedure;
BEGIN
  FOR i IN 1..2 LOOP
    fn := to_regprocedure(signatures[i]);
    IF fn IS NULL THEN RAISE EXCEPTION 'Booking-hours correction: missing %', signatures[i]; END IF;
    definitions[i] := pg_get_functiondef(fn);
  END LOOP;
  FOR i IN 1..3 LOOP
    target := CASE WHEN i = 1 THEN 1 ELSE 2 END;
    d := definitions[target];
    IF (length(d) - length(replace(d, anchors[i], ''))) / length(anchors[i]) <> 1 THEN
      RAISE EXCEPTION 'Booking-hours correction: expected unique anchor % in % (already applied or source changed)', i, signatures[target];
    END IF;
    definitions[target] := replace(d, anchors[i], replacements[i]);
  END LOOP;
  EXECUTE definitions[1];
  EXECUTE definitions[2];
END
$migration$;
