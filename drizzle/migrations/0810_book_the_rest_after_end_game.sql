-- After "End game" the rest of that time can be booked, from the minute the game stopped.
-- 1. Clubs that don't allow two slots in a row counted that rest as a second slot, so the same players could not play on.
--    A booking that starts between two of the club's times is the rest of the same slot. The slot after it still counts.
-- 2. An old limit let bookings start only on the hour or half hour. Where it still exists, it no longer looks at the start.
-- The rule keeps the definition it has now; only this condition is added. Running it again changes nothing, and a rule or
-- limit that is not installed on this database is left out.
DO $$
DECLARE
  def text; fn regprocedure := to_regprocedure('public.enforce_no_back_to_back_booking()');
  own constant text := 'b.end_time = NEW.start_time OR';
  slot constant text := '(b.end_time = NEW.start_time AND mod(extract(epoch FROM NEW.start_time - COALESCE(v_club.booking_open_time, time ''05:00''))::integer / 60, COALESCE(v_club.booking_slot_minutes, 30)) = 0) OR';
BEGIN
  IF fn IS NOT NULL THEN
    def := pg_get_functiondef(fn);
    IF position(slot IN def) = 0 THEN
      IF array_length(string_to_array(def, own), 1) IS DISTINCT FROM 2 THEN RAISE EXCEPTION 'Expected one check on the slot before in enforce_no_back_to_back_booking'; END IF;
      EXECUTE replace(def, own, slot);
    END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.bookings'::regclass AND conname = 'bookings_time_boundaries') THEN
    ALTER TABLE public.bookings DROP CONSTRAINT bookings_time_boundaries;
    ALTER TABLE public.bookings ADD CONSTRAINT bookings_time_boundaries CHECK (end_time > start_time);
  END IF;
END $$;
