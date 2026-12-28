-- After "End game" a player can play again straight away. An ended game keeps the minutes that were played, so a booking
-- for the time that is on now overlapped it, and the rule against playing twice at once refused it.
-- A game that is over no longer counts against a booking that still has time to run. The court's own rule is not touched.
-- Each function keeps the definition it has now; only this condition is added. Running it again changes nothing.
-- A rule that is not installed on this database is left out: the live database has only guard_player_double_booking.
DO $$
DECLARE
  f text; def text; fn regprocedure;
  own constant text := 'b.id <> NEW.id';
  playable constant text := own || E'\n    AND NOT (b.date + b.end_time <= (now() AT TIME ZONE ''Africa/Johannesburg'') AND NEW.date + NEW.end_time > (now() AT TIME ZONE ''Africa/Johannesburg''))';
BEGIN
  FOREACH f IN ARRAY ARRAY['guard_player_double_booking', 'prevent_booking_participant_overlaps'] LOOP
    fn := to_regprocedure(format('public.%I()', f));
    CONTINUE WHEN fn IS NULL;
    def := pg_get_functiondef(fn);
    CONTINUE WHEN position('b.date + b.end_time <= (now()' IN def) > 0;
    IF array_length(string_to_array(def, own), 1) IS DISTINCT FROM 2 THEN RAISE EXCEPTION 'Expected one overlap check in %', f; END IF;
    EXECUTE replace(def, own, playable);
  END LOOP;
END $$;
