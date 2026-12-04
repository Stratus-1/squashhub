-- Automatic court lights + arrival check (geofencing). Everything is OFF by default for every club and court.

ALTER TABLE public.clubs
  ADD COLUMN IF NOT EXISTS geo_latitude double precision,
  ADD COLUMN IF NOT EXISTS geo_longitude double precision,
  ADD COLUMN IF NOT EXISTS geo_radius_m integer NOT NULL DEFAULT 50,
  ADD COLUMN IF NOT EXISTS lights_auto_with_booking boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS arrival_grace_minutes integer NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS arrival_lights_off boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS arrival_release_slot boolean NOT NULL DEFAULT true;

ALTER TABLE public.courts
  ADD COLUMN IF NOT EXISTS arrival_check_enabled boolean NOT NULL DEFAULT false;

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS no_show_at timestamptz,
  ADD COLUMN IF NOT EXISTS no_show_grace_minutes integer,
  ADD COLUMN IF NOT EXISTS no_show_lights_off_at timestamptz,
  ADD COLUMN IF NOT EXISTS released_at timestamptz,
  ADD COLUMN IF NOT EXISTS released_reason text;

-- One club location: start from the existing door coordinates.
UPDATE public.clubs SET geo_latitude = door_latitude, geo_longitude = door_longitude
 WHERE door_latitude IS NOT NULL AND door_longitude IS NOT NULL AND geo_latitude IS NULL;

-- Keep the club location and the main-door coordinates identical, whichever is edited.
CREATE OR REPLACE FUNCTION public.sync_club_location()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF (NEW.geo_latitude IS DISTINCT FROM OLD.geo_latitude OR NEW.geo_longitude IS DISTINCT FROM OLD.geo_longitude)
     AND NEW.geo_latitude IS NOT NULL AND NEW.geo_longitude IS NOT NULL THEN
    NEW.door_latitude := NEW.geo_latitude;
    NEW.door_longitude := NEW.geo_longitude;
  ELSIF (NEW.door_latitude IS DISTINCT FROM OLD.door_latitude OR NEW.door_longitude IS DISTINCT FROM OLD.door_longitude)
     AND NEW.door_latitude IS NOT NULL AND NEW.door_longitude IS NOT NULL THEN
    NEW.geo_latitude := NEW.door_latitude;
    NEW.geo_longitude := NEW.door_longitude;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_sync_club_location ON public.clubs;
CREATE TRIGGER trg_sync_club_location
  BEFORE UPDATE OF geo_latitude, geo_longitude, door_latitude, door_longitude ON public.clubs
  FOR EACH ROW EXECUTE FUNCTION public.sync_club_location();

CREATE OR REPLACE FUNCTION public.set_club_location(_club_id uuid, _latitude double precision, _longitude double precision, _radius_m integer DEFAULT 50)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_club_admin(auth.uid(), _club_id) THEN RAISE EXCEPTION 'Only a club admin can set the club location'; END IF;
  IF _latitude IS NULL OR _longitude IS NULL OR _latitude < -90 OR _latitude > 90 OR _longitude < -180 OR _longitude > 180 THEN
    RAISE EXCEPTION 'Enter valid coordinates';
  END IF;
  IF _radius_m IS NULL OR _radius_m < 20 OR _radius_m > 500 THEN RAISE EXCEPTION 'The distance must be between 20 and 500 metres'; END IF;
  UPDATE public.clubs SET geo_latitude = _latitude, geo_longitude = _longitude, geo_radius_m = _radius_m WHERE id = _club_id;
  -- Every Shelly device of the club uses the same coordinates (their own on/off switches and distances stay as set).
  UPDATE public.club_devices SET geofence_latitude = _latitude, geofence_longitude = _longitude WHERE club_id = _club_id;
  RETURN jsonb_build_object('ok', true);
END $$;
REVOKE ALL ON FUNCTION public.set_club_location(uuid, double precision, double precision, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_club_location(uuid, double precision, double precision, integer) TO authenticated;

-- Who was seen at the club for a booking.
CREATE TABLE IF NOT EXISTS public.booking_arrivals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  club_member_id uuid REFERENCES public.club_members(id) ON DELETE SET NULL,
  user_id uuid,
  source text NOT NULL CHECK (source IN ('geofence','manual','door','admin')),
  distance_m integer,
  accuracy_m integer,
  recorded_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS booking_arrivals_booking_idx ON public.booking_arrivals (booking_id);
CREATE INDEX IF NOT EXISTS booking_arrivals_club_idx ON public.booking_arrivals (club_id, created_at DESC);
CREATE INDEX IF NOT EXISTS booking_arrivals_member_idx ON public.booking_arrivals (club_member_id);
GRANT SELECT ON public.booking_arrivals TO authenticated;
GRANT ALL ON public.booking_arrivals TO service_role;
ALTER TABLE public.booking_arrivals ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Club admins and the player can view arrivals" ON public.booking_arrivals
  FOR SELECT TO authenticated USING (
    public.is_club_admin(auth.uid(), club_id)
    OR user_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.club_members cm WHERE cm.id = booking_arrivals.club_member_id AND cm.user_id = auth.uid())
  );

CREATE OR REPLACE FUNCTION public._geo_distance_m(_lat1 double precision, _lng1 double precision, _lat2 double precision, _lng2 double precision)
RETURNS double precision LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT 2 * 6371000 * asin(LEAST(1, sqrt(
    power(sin(radians(_lat2 - _lat1) / 2), 2)
    + cos(radians(_lat1)) * cos(radians(_lat2)) * power(sin(radians(_lng2 - _lng1) / 2), 2))))
$$;

-- Does the arrival check apply to this booking? Only ordinary member bookings made in SquashHub,
-- on a ticked court, at a club with SquashHub lights and a saved location, with a player who can be detected.
CREATE OR REPLACE FUNCTION public._booking_arrival_checked(_b public.bookings)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(
    _b.status = 'active' AND _b.source = 'squashhub' AND _b.booking_type = 'match' AND _b.event_id IS NULL
    AND EXISTS (
      SELECT 1 FROM public.courts c JOIN public.clubs cl ON cl.id = c.club_id
       WHERE c.id = _b.court_id AND c.arrival_check_enabled AND cl.lights_integration_enabled
         AND cl.geo_latitude IS NOT NULL AND cl.geo_longitude IS NOT NULL)
    AND NOT EXISTS (SELECT 1 FROM public.club_champs_matches m WHERE m.booking_id = _b.id)
    AND EXISTS (
      SELECT 1 FROM public.club_members m
       WHERE m.id IN (_b.club_member_id, _b.opponent_member_id) AND m.user_id IS NOT NULL),
  false)
$$;
REVOKE ALL ON FUNCTION public._booking_arrival_checked(public.bookings) FROM PUBLIC, anon, authenticated;

-- A player checks in for their own booking (automatic from the phone, or "I'm here"). The distance is re-checked here.
CREATE OR REPLACE FUNCTION public.record_booking_arrival(_booking_id uuid, _latitude double precision, _longitude double precision, _accuracy_m double precision, _manual boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b public.bookings; cl public.clubs; v_member uuid; v_dist double precision; v_now timestamp; v_is_player boolean;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Please log in again'; END IF;
  SELECT * INTO b FROM public.bookings WHERE id = _booking_id;
  IF b.id IS NULL THEN RAISE EXCEPTION 'Booking not found'; END IF;
  SELECT m.id INTO v_member FROM public.club_members m
   WHERE m.user_id = auth.uid() AND m.id IN (b.club_member_id, b.opponent_member_id)
   ORDER BY (m.id = b.club_member_id) DESC LIMIT 1;
  v_is_player := v_member IS NOT NULL OR b.user_id = auth.uid() OR b.opponent_id = auth.uid();
  IF NOT v_is_player THEN RAISE EXCEPTION 'Only the players of this booking can check in'; END IF;
  IF EXISTS (SELECT 1 FROM public.booking_arrivals a WHERE a.booking_id = b.id) THEN
    RETURN jsonb_build_object('ok', true, 'already', true);
  END IF;
  IF NOT public._booking_arrival_checked(b) THEN RETURN jsonb_build_object('ok', false, 'reason', 'not_required'); END IF;
  v_now := (now() AT TIME ZONE 'Africa/Johannesburg');
  IF v_now < (b.date + b.start_time) - interval '30 minutes' OR v_now >= (b.date + b.end_time) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'outside_time');
  END IF;
  IF _latitude IS NULL OR _longitude IS NULL OR _latitude < -90 OR _latitude > 90 OR _longitude < -180 OR _longitude > 180 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'no_position');
  END IF;
  SELECT * INTO cl FROM public.clubs WHERE id = b.club_id;
  v_dist := public._geo_distance_m(_latitude, _longitude, cl.geo_latitude, cl.geo_longitude);
  IF _accuracy_m IS NULL OR _accuracy_m <= 0 OR _accuracy_m > GREATEST(100, cl.geo_radius_m) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'inaccurate', 'distance_m', round(v_dist));
  END IF;
  IF v_dist > cl.geo_radius_m + LEAST(_accuracy_m, cl.geo_radius_m * 0.5) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'too_far', 'distance_m', round(v_dist));
  END IF;
  INSERT INTO public.booking_arrivals(club_id, booking_id, club_member_id, user_id, source, distance_m, accuracy_m, recorded_by)
  VALUES (b.club_id, b.id, v_member, auth.uid(), CASE WHEN _manual THEN 'manual' ELSE 'geofence' END, round(v_dist)::int, round(_accuracy_m)::int, auth.uid());
  RETURN jsonb_build_object('ok', true);
END $$;
REVOKE ALL ON FUNCTION public.record_booking_arrival(uuid, double precision, double precision, double precision, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_booking_arrival(uuid, double precision, double precision, double precision, boolean) TO authenticated;

-- The signed-in player's bookings today that need an arrival.
CREATE OR REPLACE FUNCTION public.my_arrival_bookings()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_now timestamp := (now() AT TIME ZONE 'Africa/Johannesburg'); v_out jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RETURN '[]'::jsonb; END IF;
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'booking_id', b.id, 'club_id', b.club_id, 'court_name', c.name, 'date', b.date,
      'start_time', b.start_time, 'end_time', b.end_time,
      'grace_minutes', cl.arrival_grace_minutes,
      'latitude', cl.geo_latitude, 'longitude', cl.geo_longitude, 'radius_m', cl.geo_radius_m,
      'arrived', EXISTS (SELECT 1 FROM public.booking_arrivals a WHERE a.booking_id = b.id)
    ) ORDER BY b.start_time), '[]'::jsonb)
    INTO v_out
    FROM public.bookings b
    JOIN public.courts c ON c.id = b.court_id
    JOIN public.clubs cl ON cl.id = b.club_id
   WHERE b.date = v_now::date AND b.status = 'active' AND c.arrival_check_enabled
     AND v_now < (b.date + b.end_time)
     AND (b.user_id = auth.uid() OR b.opponent_id = auth.uid()
          OR EXISTS (SELECT 1 FROM public.club_members m WHERE m.user_id = auth.uid() AND m.id IN (b.club_member_id, b.opponent_member_id)))
     AND public._booking_arrival_checked(b);
  RETURN v_out;
END $$;
REVOKE ALL ON FUNCTION public.my_arrival_bookings() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_arrival_bookings() TO authenticated;

-- An admin marks a booking as arrived.
CREATE OR REPLACE FUNCTION public.admin_mark_booking_arrived(_booking_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b public.bookings;
BEGIN
  SELECT * INTO b FROM public.bookings WHERE id = _booking_id;
  IF b.id IS NULL THEN RAISE EXCEPTION 'Booking not found'; END IF;
  IF auth.uid() IS NULL OR NOT public.is_club_admin(auth.uid(), b.club_id) THEN RAISE EXCEPTION 'Not authorised'; END IF;
  IF b.status <> 'active' THEN RAISE EXCEPTION 'This booking is no longer active'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.booking_arrivals a WHERE a.booking_id = b.id) THEN
    INSERT INTO public.booking_arrivals(club_id, booking_id, club_member_id, user_id, source, recorded_by)
    VALUES (b.club_id, b.id, b.club_member_id, b.user_id, 'admin', auth.uid());
  END IF;
  RETURN jsonb_build_object('ok', true);
END $$;
REVOKE ALL ON FUNCTION public.admin_mark_booking_arrived(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_mark_booking_arrived(uuid) TO authenticated;

-- Opening the club door through SquashHub counts as arriving. Never blocks the door log.
CREATE OR REPLACE FUNCTION public.arrival_from_door_event()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b public.bookings; v_now timestamp := (now() AT TIME ZONE 'Africa/Johannesburg');
BEGIN
  IF NEW.club_member_id IS NULL OR NEW.club_id IS NULL THEN RETURN NEW; END IF;
  IF NOT (NEW.event_type IN ('shelly_pulse', 'shelly_ble_fallback')
          OR (NEW.event_type = 'device_command' AND NEW.raw->>'category' = 'access')) THEN RETURN NEW; END IF;
  BEGIN
    FOR b IN
      SELECT bk.* FROM public.bookings bk
       WHERE bk.club_id = NEW.club_id AND bk.date = v_now::date AND bk.status = 'active'
         AND (bk.club_member_id = NEW.club_member_id OR bk.opponent_member_id = NEW.club_member_id)
         AND v_now >= (bk.date + bk.start_time) - interval '30 minutes' AND v_now < (bk.date + bk.end_time)
    LOOP
      IF public._booking_arrival_checked(b) AND NOT EXISTS (SELECT 1 FROM public.booking_arrivals a WHERE a.booking_id = b.id) THEN
        INSERT INTO public.booking_arrivals(club_id, booking_id, club_member_id, source)
        VALUES (b.club_id, b.id, NEW.club_member_id, 'door');
      END IF;
    END LOOP;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'arrival_from_door_event: %', SQLERRM;
  END;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_arrival_from_door_event ON public.access_events;
CREATE TRIGGER trg_arrival_from_door_event AFTER INSERT ON public.access_events
  FOR EACH ROW EXECUTE FUNCTION public.arrival_from_door_event();

-- Lights go on with every ordinary member booking when the club switched that on (never trusts the app).
CREATE OR REPLACE FUNCTION public.apply_auto_lights_on_booking()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.club_id IS NULL OR COALESCE(NEW.lights_requested, false) THEN RETURN NEW; END IF;
  IF COALESCE(NEW.source, 'squashhub') = 'squashhub' AND COALESCE(NEW.booking_type, 'match') = 'match'
     AND NEW.event_id IS NULL AND COALESCE(NEW.status, 'active') = 'active'
     AND EXISTS (SELECT 1 FROM public.clubs c WHERE c.id = NEW.club_id AND c.lights_auto_with_booking AND c.lights_integration_enabled) THEN
    NEW.lights_requested := true;
    NEW.light_fee_split := COALESCE(NEW.light_fee_split, 'booker');
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_zz_auto_lights_with_booking ON public.bookings;
CREATE TRIGGER trg_zz_auto_lights_with_booking BEFORE INSERT ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.apply_auto_lights_on_booking();

-- Released bookings get their own in-app notice instead of the generic "cancelled" one.
CREATE OR REPLACE FUNCTION public.notify_on_booking_cancelled()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_court_name text;
  v_time_text text;
  v_data jsonb;
  v_title text := 'Booking cancelled';
  v_message text;
BEGIN
  IF NEW.status <> 'cancelled' OR OLD.status = 'cancelled' THEN
    RETURN NEW;
  END IF;

  IF NEW.challenge_id IS NOT NULL AND NEW.released_reason IS DISTINCT FROM 'no_show' THEN
    RETURN NEW;
  END IF;

  SELECT name INTO v_court_name FROM public.courts WHERE id = NEW.court_id;
  v_time_text := COALESCE(v_court_name, 'Court') || ' on ' || NEW.date::text || ' at ' || substring(NEW.start_time::text from 1 for 5);
  v_data := public.booking_notice_data(NEW);
  v_message := 'Your booking for ' || v_time_text || ' has been cancelled.';
  IF NEW.released_reason = 'no_show' AND NEW.released_at IS NOT NULL THEN
    v_title := 'Booking released';
    v_message := 'Your booking for ' || v_time_text || ' was released at '
      || to_char(NEW.released_at AT TIME ZONE 'Africa/Johannesburg', 'HH24:MI') || ' because nobody had arrived.';
  END IF;

  IF NEW.club_member_id IS NOT NULL THEN
    INSERT INTO public.notifications (club_member_id, user_id, title, message, type, url, data)
    VALUES (
      NEW.club_member_id,
      COALESCE(NEW.user_id, '00000000-0000-0000-0000-000000000000'),
      v_title,
      v_message,
      'booking',
      '/bookings?date=' || NEW.date::text,
      v_data
    );
  END IF;

  IF NEW.opponent_member_id IS NOT NULL THEN
    INSERT INTO public.notifications (club_member_id, user_id, title, message, type, url, data)
    VALUES (
      NEW.opponent_member_id,
      COALESCE(NEW.opponent_id, (SELECT user_id FROM public.club_members WHERE id = NEW.opponent_member_id), '00000000-0000-0000-0000-000000000000'),
      v_title,
      v_message,
      'booking',
      '/bookings?date=' || NEW.date::text,
      v_data
    );
  ELSIF NEW.opponent_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, message, type, url, data)
    VALUES (
      NEW.opponent_id,
      v_title,
      v_message,
      'booking',
      '/bookings?date=' || NEW.date::text,
      v_data
    );
  END IF;

  RETURN NEW;
END;
$function$;

-- Runs from the existing every-minute lights check: bookings on ticked courts where nobody arrived in time.
CREATE OR REPLACE FUNCTION public.process_booking_no_shows()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b public.bookings; cl public.clubs; s jsonb;
  v_now timestamp := (now() AT TIME ZONE 'Africa/Johannesburg');
  v_from timestamp; v_grace int; v_done int := 0; v_released int := 0; v_court text;
BEGIN
  FOR b IN
    SELECT bk.* FROM public.bookings bk
      JOIN public.courts c ON c.id = bk.court_id
     WHERE c.arrival_check_enabled AND bk.status = 'active' AND bk.no_show_at IS NULL
       AND bk.date = v_now::date
       AND v_now >= (bk.date + bk.start_time) AND v_now < (bk.date + bk.end_time)
     FOR UPDATE OF bk SKIP LOCKED
  LOOP
    BEGIN
      SELECT * INTO cl FROM public.clubs WHERE id = b.club_id;
      v_grace := LEAST(60, GREATEST(1, COALESCE(cl.arrival_grace_minutes, 10)));
      -- A booking made after the start (for example taking over a released slot) is given the full wait from when it was made.
      v_from := GREATEST(b.date + b.start_time, (b.created_at AT TIME ZONE 'Africa/Johannesburg'));
      CONTINUE WHEN v_now < v_from + make_interval(mins => v_grace);
      CONTINUE WHEN NOT public._booking_arrival_checked(b);
      CONTINUE WHEN EXISTS (SELECT 1 FROM public.booking_arrivals a WHERE a.booking_id = b.id);
      -- No trustworthy information while the court's lights relay is offline.
      CONTINUE WHEN EXISTS (
        SELECT 1 FROM public.courts c JOIN public.club_iot_device_health h ON h.club_id = c.club_id AND h.device_id = c.relay_device_id
         WHERE c.id = b.court_id AND h.online = false);

      s := public.booking_peak_late_status(b.id);

      UPDATE public.bookings
         SET no_show_at = now(),
             no_show_grace_minutes = v_grace,
             no_show_lights_off_at = CASE WHEN cl.arrival_lights_off OR cl.arrival_release_slot THEN now() END,
             released_at = CASE WHEN cl.arrival_release_slot THEN now() END,
             released_reason = CASE WHEN cl.arrival_release_slot THEN 'no_show' END,
             status = CASE WHEN cl.arrival_release_slot THEN 'cancelled' ELSE status END
       WHERE id = b.id;
      v_done := v_done + 1;

      IF cl.arrival_release_slot THEN
        v_released := v_released + 1;
        -- The club's existing peak no-show penalty, once per booking, under its existing settings.
        IF (s->>'penalties_active')::boolean AND (s->>'peak')::boolean AND COALESCE(cl.peak_no_show_fee, 0) > 0
           AND NOT EXISTS (SELECT 1 FROM public.booking_penalties p WHERE p.booking_id = b.id) THEN
          PERFORM public._post_booking_penalty(b, 'no_show', cl.peak_no_show_fee,
            'Nobody arrived within ' || v_grace || ' minutes (automatic release)');
        END IF;
      ELSIF cl.arrival_lights_off THEN
        SELECT name INTO v_court FROM public.courts WHERE id = b.court_id;
        INSERT INTO public.notifications (club_member_id, user_id, title, message, type, url)
        SELECT m.id, m.user_id, 'Court lights switched off',
               'The lights on ' || COALESCE(v_court, 'your court') || ' were switched off at ' || to_char(v_now, 'HH24:MI')
                 || ' because nobody had arrived. You can switch them on again from your booking.',
               'booking', '/bookings?date=' || b.date::text
          FROM public.club_members m
         WHERE m.id IN (b.club_member_id, b.opponent_member_id) AND m.user_id IS NOT NULL;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'process_booking_no_shows: booking % skipped: %', b.id, SQLERRM;
    END;
  END LOOP;
  RETURN jsonb_build_object('processed', v_done, 'released', v_released);
END $$;
REVOKE ALL ON FUNCTION public.process_booking_no_shows() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_booking_no_shows() TO service_role;

-- An admin puts a released booking back, if the slot is still free.
CREATE OR REPLACE FUNCTION public.admin_restore_released_booking(_booking_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b public.bookings;
BEGIN
  SELECT * INTO b FROM public.bookings WHERE id = _booking_id FOR UPDATE;
  IF b.id IS NULL THEN RAISE EXCEPTION 'Booking not found'; END IF;
  IF auth.uid() IS NULL OR NOT public.is_club_admin(auth.uid(), b.club_id) THEN RAISE EXCEPTION 'Not authorised'; END IF;
  IF b.status <> 'cancelled' OR b.released_reason IS DISTINCT FROM 'no_show' THEN RAISE EXCEPTION 'Only a booking released for no arrival can be restored'; END IF;
  IF EXISTS (SELECT 1 FROM public.bookings o WHERE o.court_id = b.court_id AND o.date = b.date AND o.status = 'active'
              AND o.id <> b.id AND o.start_time < b.end_time AND o.end_time > b.start_time) THEN
    RAISE EXCEPTION 'The slot has already been booked by someone else';
  END IF;
  UPDATE public.bookings SET status = 'active', released_at = NULL, released_reason = NULL, no_show_lights_off_at = NULL WHERE id = b.id;
  INSERT INTO public.booking_arrivals(club_id, booking_id, club_member_id, user_id, source, recorded_by)
  VALUES (b.club_id, b.id, b.club_member_id, b.user_id, 'admin', auth.uid());
  RETURN jsonb_build_object('ok', true);
END $$;
REVOKE ALL ON FUNCTION public.admin_restore_released_booking(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_restore_released_booking(uuid) TO authenticated;

-- Admin view: today's bookings on the checked courts and what happened to them.
CREATE OR REPLACE FUNCTION public.club_arrival_today(_club_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_now timestamp := (now() AT TIME ZONE 'Africa/Johannesburg'); v_out jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_club_admin(auth.uid(), _club_id) THEN RAISE EXCEPTION 'Not authorised'; END IF;
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'booking_id', b.id, 'court_name', c.name, 'date', b.date, 'start_time', b.start_time, 'end_time', b.end_time,
      'booker', (SELECT m.name FROM public.club_members m WHERE m.id = b.club_member_id),
      'opponent', COALESCE((SELECT m.name FROM public.club_members m WHERE m.id = b.opponent_member_id), b.guest_name),
      'status', b.status, 'released_at', b.released_at, 'no_show_at', b.no_show_at,
      'arrived_source', (SELECT a.source FROM public.booking_arrivals a WHERE a.booking_id = b.id ORDER BY a.created_at LIMIT 1),
      'penalty', (SELECT p.status FROM public.booking_penalties p WHERE p.booking_id = b.id)
    ) ORDER BY b.date DESC, b.start_time, c.name), '[]'::jsonb)
    INTO v_out
    FROM public.bookings b JOIN public.courts c ON c.id = b.court_id
   WHERE b.club_id = _club_id AND b.date >= v_now::date - 1 AND b.date <= v_now::date
     AND b.source = 'squashhub' AND b.booking_type = 'match' AND b.event_id IS NULL
     AND (b.released_reason = 'no_show' OR b.no_show_at IS NOT NULL
          OR (c.arrival_check_enabled AND b.status = 'active' AND b.date = v_now::date));
  RETURN v_out;
END $$;
REVOKE ALL ON FUNCTION public.club_arrival_today(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.club_arrival_today(uuid) TO authenticated;
