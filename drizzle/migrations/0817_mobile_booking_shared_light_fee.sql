-- Player app bookings: one stored value for a shared court-light fee.
--
-- The web saves a 50/50 light fee as light_fee_split = 'shared', and lights-off settlement
-- (court-lights, end_booking_game) only shares the fee for that value. The Player app sends
-- 'split', which mobile_booking_create / mobile_booking_update stored unchanged, so the game
-- was charged to the booker alone.
--
-- 1. Both functions keep their signatures, grants and every check. They accept 'split' and
--    'shared' and store 'shared' only when an opponent member is on the booking; anything
--    else stores 'booker'.
-- 2. end_booking_game also reads an already stored 'split' as shared, so bookings saved
--    before this change settle as the player chose.
--
-- Functions only: no booking, light session, account or journal row is changed.

CREATE OR REPLACE FUNCTION public.mobile_booking_create(p_sync_secret text, p_club_id uuid, p_member_id uuid, p_court_id integer, p_date date, p_start_time time without time zone, p_duration_minutes integer, p_opponent_member_id uuid DEFAULT NULL::uuid, p_is_friendly boolean DEFAULT true, p_lights_requested boolean DEFAULT false, p_light_fee_split text DEFAULT 'booker'::text, p_guest_name text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_ready jsonb; v_booking public.bookings%ROWTYPE; v_guest_name text; v_gobook boolean; v_gobook_api boolean;
BEGIN
  v_guest_name := NULLIF(left(btrim(COALESCE(p_guest_name, '')), 80), '');
  v_ready := public.mobile_booking_assert_ready(p_sync_secret,p_club_id,p_member_id,p_court_id,p_date,p_start_time,p_duration_minutes,p_opponent_member_id,NULL,v_guest_name);
  -- GoBook is the booking authority at these clubs. With the GoBook API the
  -- booking is saved as "not synced" and sent to GoBook by the retry worker;
  -- without it the booking cannot reach GoBook, so it is refused.
  SELECT COALESCE(NULLIF(c.external_booking_provider,''), CASE WHEN c.uses_gobook THEN 'gobook' END) = 'gobook',
         COALESCE(c.gobook_api_enabled, false)
    INTO v_gobook, v_gobook_api FROM public.clubs c WHERE c.id = p_club_id;
  IF COALESCE(v_gobook, false) AND NOT COALESCE(v_gobook_api, false) THEN
    RAISE EXCEPTION 'This club books its courts through GoBook. Please make this booking on the SquashHub website or on GoBook, so that it is placed on GoBook.' USING ERRCODE = 'check_violation';
  END IF;
  INSERT INTO public.bookings (club_id,court_id,user_id,club_member_id,booked_by_member_id,date,start_time,end_time,opponent_id,opponent_member_id,guest_name,is_friendly,lights_requested,light_fee_split,source,status,gobook_sync_status,gobook_sync_next_at)
  VALUES (p_club_id,p_court_id,NULLIF(v_ready->>'memberUserId','')::uuid,p_member_id,CASE WHEN NULLIF(v_ready->>'memberUserId','') IS NULL THEN p_member_id END,p_date,p_start_time,(v_ready->>'endTime')::time,
    NULLIF(v_ready->>'opponentUserId','')::uuid,p_opponent_member_id,v_guest_name,COALESCE(p_is_friendly,true),COALESCE(p_lights_requested,false),
    CASE WHEN p_light_fee_split IN ('split','shared') AND p_opponent_member_id IS NOT NULL THEN 'shared' ELSE 'booker' END,'squashhub','active',
    CASE WHEN COALESCE(v_gobook, false) THEN 'pending' END, CASE WHEN COALESCE(v_gobook, false) THEN now() END)
  RETURNING * INTO v_booking;
  -- SMS / WhatsApp confirmation per the club's Booking rules; never blocks the booking.
  PERFORM public.wake_booking_confirmation(v_booking.id);
  RETURN jsonb_build_object('bookingId',v_booking.id,'status','created','booking',public.mobile_booking_row_payload(v_booking),'balance',v_ready->'balance',
    'gobookSync', v_booking.gobook_sync_status);
END;
$function$;

CREATE OR REPLACE FUNCTION public.mobile_booking_update(p_sync_secret text, p_club_id uuid, p_member_id uuid, p_booking_id uuid, p_court_id integer, p_date date, p_start_time time without time zone, p_duration_minutes integer, p_opponent_member_id uuid DEFAULT NULL::uuid, p_is_friendly boolean DEFAULT true, p_lights_requested boolean DEFAULT false, p_light_fee_split text DEFAULT 'booker'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_existing public.bookings%ROWTYPE;
  v_ready jsonb;
  v_booking public.bookings%ROWTYPE;
  v_uid uuid;
  v_late jsonb;
BEGIN
  IF NOT public.mobile_internal_secret_ok(p_sync_secret) THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_existing
  FROM public.bookings
  WHERE id = p_booking_id
    AND club_id = p_club_id
    AND club_member_id = p_member_id
    AND COALESCE(status, 'active') = 'active'
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking cannot be changed from this account' USING ERRCODE = '42501';
  END IF;

  IF COALESCE(v_existing.source, 'squashhub') <> 'squashhub' THEN
    RAISE EXCEPTION 'This external booking must be changed on the club booking system' USING ERRCODE = '42501';
  END IF;

  -- Moving a peak booking to another time inside the club's late-cancellation window gives up the
  -- slot exactly as a cancellation does, so it may not sidestep that rule. A court-only change at
  -- the same time is not affected. The decision comes from booking_peak_late_status(), as on the web.
  IF v_existing.date IS DISTINCT FROM p_date OR v_existing.start_time IS DISTINCT FROM p_start_time THEN
    v_late := public.booking_peak_late_status(p_booking_id);
    IF COALESCE((v_late->>'restrict_enabled')::boolean, false)
       AND COALESCE((v_late->>'peak')::boolean, false)
       AND COALESCE((v_late->>'in_late_window')::boolean, false) THEN
      v_uid := COALESCE((SELECT cm.user_id FROM public.club_members cm WHERE cm.id = p_member_id), v_existing.user_id);
      IF v_uid IS NULL OR NOT COALESCE(public.can_manage_club_bookings(v_uid, p_club_id), false) THEN
        IF COALESCE((v_late->>'started')::boolean, false) THEN
          RAISE EXCEPTION 'This peak booking has already started and can no longer be moved';
        ELSIF COALESCE((v_late->>'penalties_active')::boolean, false)
              AND COALESCE((v_late->>'late_cancel_allowed')::boolean, false) THEN
          RAISE EXCEPTION 'This peak booking is inside the late-cancellation window. Cancel it (the late-cancel penalty applies) and book the new slot.';
        ELSE
          RAISE EXCEPTION 'Peak bookings can''t be moved once the previous slot has started. Please contact the club.';
        END IF;
      END IF;
    END IF;
  END IF;

  v_ready := public.mobile_booking_assert_ready(
    p_sync_secret,
    p_club_id,
    p_member_id,
    p_court_id,
    p_date,
    p_start_time,
    p_duration_minutes,
    p_opponent_member_id,
    p_booking_id
  );

  UPDATE public.bookings
  SET
    court_id = p_court_id,
    date = p_date,
    start_time = p_start_time,
    end_time = (v_ready->>'endTime')::time,
    opponent_id = NULLIF(v_ready->>'opponentUserId', '')::uuid,
    opponent_member_id = p_opponent_member_id,
    is_friendly = COALESCE(p_is_friendly, true),
    lights_requested = COALESCE(p_lights_requested, false),
    light_fee_split = CASE WHEN p_light_fee_split IN ('split','shared') AND p_opponent_member_id IS NOT NULL THEN 'shared' ELSE 'booker' END
  WHERE id = p_booking_id
  RETURNING * INTO v_booking;

  RETURN jsonb_build_object(
    'bookingId', v_booking.id,
    'status', 'updated',
    'booking', public.mobile_booking_row_payload(v_booking),
    'balance', v_ready->'balance'
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.end_booking_game(_booking_id uuid, _confirm boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  b public.bookings; cl public.clubs; l record; s jsonb;
  v_uid uuid := auth.uid();
  v_now timestamp := (now() AT TIME ZONE 'Africa/Johannesburg');
  v_booker boolean; v_opponent boolean; v_shared boolean;
  v_no_show boolean := false; v_penalty numeric := 0; v_rate numeric := 0;
BEGIN
  SELECT * INTO b FROM public.bookings WHERE id = _booking_id FOR UPDATE;
  IF b.id IS NULL THEN RAISE EXCEPTION 'Booking not found'; END IF;
  v_booker := COALESCE(b.user_id = v_uid, false)
    OR EXISTS (SELECT 1 FROM public.club_members m WHERE m.id = b.club_member_id AND m.user_id = v_uid);
  v_opponent := COALESCE(b.opponent_id = v_uid, false)
    OR EXISTS (SELECT 1 FROM public.club_members m WHERE m.id = b.opponent_member_id AND m.user_id = v_uid);
  IF v_uid IS NULL OR NOT (v_booker OR v_opponent) THEN
    RAISE EXCEPTION 'Only the players can end this game' USING ERRCODE = '42501';
  END IF;
  IF NOT public._booking_can_be_ended(b) THEN RAISE EXCEPTION 'This booking can''t be ended here'; END IF;
  IF v_now < b.date + b.start_time THEN RAISE EXCEPTION 'This game has not started yet'; END IF;
  -- Tapped twice, or by both players: the first one ended it.
  IF v_now >= b.date + b.end_time THEN RETURN jsonb_build_object('ended', true, 'already', true); END IF;

  -- The lights as they are charged now: shared lights cost each player half, at their own rate.
  SELECT id, started_at, user_id, fee_per_hour, opponent_fee_per_hour INTO l
    FROM public.light_sessions WHERE booking_id = b.id AND status = 'active' ORDER BY started_at DESC LIMIT 1;
  v_shared := b.light_fee_split IN ('shared', 'split') AND b.opponent_member_id IS NOT NULL;
  IF l.id IS NOT NULL THEN
    v_rate := CASE
      WHEN v_booker THEN COALESCE(l.fee_per_hour, 0)
      WHEN v_shared THEN COALESCE(l.opponent_fee_per_hour, l.fee_per_hour, 0)
      ELSE 0 END / CASE WHEN v_shared THEN 2 ELSE 1 END;
  END IF;

  -- Where the club checks that players arrive, a game ended before anyone was seen is a no-show, with the club's own
  -- penalty: the same conditions as process_booking_no_shows, which only looks at bookings that are still on.
  SELECT * INTO cl FROM public.clubs WHERE id = b.club_id;
  cl := public._club_booking_rules(cl, b.club_member_id);
  v_no_show := b.no_show_at IS NULL
    AND (COALESCE(cl.arrival_lights_off, true) OR COALESCE(cl.arrival_release_slot, true))
    AND public._booking_arrival_checked(b)
    AND NOT EXISTS (SELECT 1 FROM public.booking_arrivals a WHERE a.booking_id = b.id)
    AND NOT EXISTS (
      SELECT 1 FROM public.courts c JOIN public.club_iot_device_health h ON h.club_id = c.club_id AND h.device_id = c.relay_device_id
       WHERE c.id = b.court_id AND h.online = false);
  IF v_no_show THEN
    s := public.booking_peak_late_status(b.id);
    IF public._arrival_penalty_applies(cl.arrival_penalty_scope, (s->>'penalties_active')::boolean, (s->>'peak')::boolean, cl.peak_no_show_fee)
       AND NOT EXISTS (SELECT 1 FROM public.booking_penalties p WHERE p.booking_id = b.id) THEN
      v_penalty := cl.peak_no_show_fee;
    END IF;
  END IF;

  IF _confirm THEN
    PERFORM set_config('app.ending_game', '1', true);
    UPDATE public.bookings
       SET end_time = LEAST(b.end_time, GREATEST(b.start_time + interval '1 minute', date_trunc('minute', v_now)::time)),
           lights_requested = false,
           no_show_at = CASE WHEN v_no_show THEN now() ELSE no_show_at END
     WHERE id = b.id;
    PERFORM set_config('app.ending_game', '', true);
    IF v_penalty > 0 THEN
      PERFORM public._post_booking_penalty(b, 'no_show', v_penalty, 'Game ended before anyone was seen at the club');
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'ended', _confirm, 'no_show', v_no_show, 'penalty', v_penalty, 'penalty_is_mine', v_booker,
    'light_session_id', l.id, 'lights_since', l.started_at, 'lights_per_hour', round(v_rate, 4), 'lights_shared', v_shared,
    'may_switch_off', COALESCE(l.user_id = v_uid, false));
END $function$;
