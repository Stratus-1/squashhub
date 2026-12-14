-- Booking messages follow the club's Booking rules only (no per-booking member choice),
-- and the confirmation goes to both players from the database.

CREATE OR REPLACE FUNCTION public.booking_notice_data(p_booking bookings)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_channels text[];
BEGIN
  SELECT COALESCE(NULLIF(c.booking_confirm_channels, '{}'), ARRAY['inapp']::text[])
    INTO v_channels
    FROM public.clubs c WHERE c.id = p_booking.club_id;
  v_channels := COALESCE(v_channels, ARRAY['inapp']::text[]);

  RETURN jsonb_build_object('booking_id', p_booking.id)
       || CASE WHEN 'email' = ANY(v_channels)
               THEN '{}'::jsonb
               ELSE jsonb_build_object('suppress_email', 'true') END;
END;
$function$;

CREATE OR REPLACE FUNCTION public.notify_on_booking_created()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_booker_name text;
  v_opponent_name text;
  v_court_name text;
  v_when text;
  v_data jsonb;
BEGIN
  IF NEW.challenge_id IS NOT NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.club_member_id IS NOT NULL THEN
    SELECT name INTO v_booker_name FROM public.club_members WHERE id = NEW.club_member_id;
  END IF;
  IF v_booker_name IS NULL AND NEW.user_id IS NOT NULL THEN
    SELECT name INTO v_booker_name FROM public.profiles WHERE id = NEW.user_id;
  END IF;

  SELECT name INTO v_court_name FROM public.courts WHERE id = NEW.court_id;
  v_when := NEW.date::text || ' at ' || substring(NEW.start_time::text from 1 for 5);
  v_data := public.booking_notice_data(NEW);

  -- The player who holds the booking: only for bookings made in SquashHub
  -- (never imports, events or maintenance; a booking made for him by someone
  -- else already gets "Court booked for you").
  IF NEW.club_member_id IS NOT NULL
     AND COALESCE(NEW.source, 'squashhub') = 'squashhub'
     AND NEW.event_id IS NULL
     AND NEW.ops_purpose IS NULL
     AND NEW.booked_by_member_id IS NULL
     AND COALESCE(NEW.status, 'active') = 'active' THEN
    IF NEW.opponent_member_id IS NOT NULL THEN
      SELECT name INTO v_opponent_name FROM public.club_members WHERE id = NEW.opponent_member_id;
    END IF;
    v_opponent_name := COALESCE(v_opponent_name, NULLIF(trim(NEW.guest_name), ''));
    INSERT INTO public.notifications (club_member_id, user_id, title, message, type, url, data)
    VALUES (
      NEW.club_member_id,
      COALESCE(NEW.user_id, '00000000-0000-0000-0000-000000000000'),
      'Court booking confirmed',
      'Your court booking is confirmed: ' || COALESCE(v_court_name, 'a court') || ' on ' || v_when
        || ' to ' || substring(NEW.end_time::text from 1 for 5)
        || CASE WHEN v_opponent_name IS NOT NULL THEN ' with ' || v_opponent_name ELSE '' END || '.',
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
      'Court booked with you',
      COALESCE(v_booker_name, 'A player') || ' booked ' || COALESCE(v_court_name, 'a court') || ' on ' || v_when,
      'booking',
      '/bookings?date=' || NEW.date::text,
      v_data
    );
  ELSIF NEW.opponent_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, message, type, url, data)
    VALUES (
      NEW.opponent_id,
      'Court booked with you',
      COALESCE(v_booker_name, 'A player') || ' booked ' || COALESCE(v_court_name, 'a court') || ' on ' || v_when,
      'booking',
      '/bookings?date=' || NEW.date::text,
      v_data
    );
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.gate_auto_notifications()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_ext text;
  v_on boolean;
BEGIN
  IF NEW.title IN ('Tournament match scheduled', 'Tournament match unscheduled', 'Fixture line-up changed') THEN
    RETURN NULL;
  END IF;

  -- The booker's confirmation is written only by the booking trigger; copies
  -- from older app versions (no booking reference) are dropped.
  IF NEW.title = 'Court booking confirmed' AND NOT (COALESCE(NEW.data, '{}'::jsonb) ? 'booking_id') THEN
    RETURN NULL;
  END IF;

  IF NEW.title IN ('Court booked with you', 'Booking cancelled', 'Court booking confirmed') THEN
    IF NEW.data ? 'booking_id' THEN
      SELECT b.external_id, c.booking_confirm_enabled
        INTO v_ext, v_on
        FROM public.bookings b
        JOIN public.clubs c ON c.id = b.club_id
       WHERE b.id::text = NEW.data->>'booking_id';
      IF coalesce(v_ext, '') ~ '^(champ|sbs):' THEN
        RETURN NULL;
      END IF;
      IF v_on IS FALSE THEN
        RETURN NULL;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;
