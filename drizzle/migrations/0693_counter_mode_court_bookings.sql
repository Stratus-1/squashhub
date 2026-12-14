ALTER TABLE public.club_bar_settings
  ADD COLUMN IF NOT EXISTS counter_bookings_enabled boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.club_bar_settings.counter_bookings_enabled IS
  'Club opt-in: a barman with a personal counter PIN session may book or cancel ordinary court bookings for a member.';

-- Private: a valid named personal-PIN counter session at a club that opted in and books in SquashHub.
CREATE OR REPLACE FUNCTION public._bar_counter_booking_ctx(_token uuid, OUT o_club uuid, OUT o_device uuid, OUT o_operator text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_club public.clubs%ROWTYPE;
BEGIN
  IF _token IS NULL THEN RAISE EXCEPTION 'Unlock counter with your personal PIN again'; END IF;
  SELECT s.club_id, d.id, d.label INTO o_club, o_device, o_operator
    FROM public.bar_counter_sessions s
    JOIN public.bar_counter_devices d ON d.id = s.device_id AND d.club_id = s.club_id
   WHERE s.token = _token AND s.revoked_at IS NULL AND s.expires_at > now() AND d.active;
  IF o_device IS NULL OR nullif(btrim(o_operator), '') IS NULL THEN
    RAISE EXCEPTION 'Unlock counter with your personal PIN again';
  END IF;
  IF NOT COALESCE((SELECT bs.counter_bookings_enabled FROM public.club_bar_settings bs WHERE bs.club_id = o_club), false) THEN
    RAISE EXCEPTION 'Court bookings at the counter are switched off for this club';
  END IF;
  SELECT * INTO v_club FROM public.clubs WHERE id = o_club;
  IF COALESCE(NULLIF(v_club.external_booking_provider, 'none'), CASE WHEN v_club.uses_gobook THEN 'gobook' END) IS NOT NULL THEN
    RAISE EXCEPTION 'This club books its courts through another booking system';
  END IF;
END $function$;
REVOKE ALL ON FUNCTION public._bar_counter_booking_ctx(uuid) FROM PUBLIC, anon, authenticated;

-- Whether the counter may offer court bookings (never raises: the button simply hides).
CREATE OR REPLACE FUNCTION public.bar_counter_bookings_state(_token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_club uuid; c public.clubs%ROWTYPE;
BEGIN
  SELECT s.club_id INTO v_club
    FROM public.bar_counter_sessions s
    JOIN public.bar_counter_devices d ON d.id = s.device_id AND d.club_id = s.club_id
   WHERE s.token = _token AND s.revoked_at IS NULL AND s.expires_at > now() AND d.active
     AND nullif(btrim(d.label), '') IS NOT NULL;
  IF v_club IS NULL THEN RETURN jsonb_build_object('enabled', false); END IF;
  SELECT * INTO c FROM public.clubs WHERE id = v_club;
  RETURN jsonb_build_object(
    'enabled', COALESCE((SELECT bs.counter_bookings_enabled FROM public.club_bar_settings bs WHERE bs.club_id = v_club), false)
      AND COALESCE(NULLIF(c.external_booking_provider, 'none'), CASE WHEN c.uses_gobook THEN 'gobook' END) IS NULL,
    'daysAhead', GREATEST(0, COALESCE(c.booking_days_ahead, 7)),
    'slotMinutes', COALESCE(c.booking_slot_minutes, 30),
    'today', (now() AT TIME ZONE 'Africa/Johannesburg')::date);
END $function$;

-- A member's upcoming ordinary court bookings (either player), with the late-cancel outcome.
CREATE OR REPLACE FUNCTION public.bar_counter_member_bookings(_token uuid, _member_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE ctx record;
BEGIN
  SELECT * INTO ctx FROM public._bar_counter_booking_ctx(_token);
  IF NOT EXISTS (SELECT 1 FROM public.club_members m WHERE m.id = _member_id AND m.club_id = ctx.o_club
                   AND COALESCE(m.status::text, 'active') = 'active') THEN
    RAISE EXCEPTION 'Choose an active club member';
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
        'id', b.id, 'date', b.date,
        'start_time', to_char(b.start_time, 'HH24:MI'), 'end_time', to_char(b.end_time, 'HH24:MI'),
        'court', c.name,
        'with', CASE WHEN b.club_member_id = _member_id THEN COALESCE(o.name, NULLIF(btrim(b.guest_name), '')) ELSE bk.name END,
        'late_fee', CASE WHEN st.late AND NOT st.started AND st.fee_allowed THEN st.fee ELSE 0 END,
        'locked', st.late AND (st.started OR NOT st.fee_allowed))
      ORDER BY b.date, b.start_time)
    FROM public.bookings b
    JOIN public.courts c ON c.id = b.court_id
    LEFT JOIN public.club_members o ON o.id = b.opponent_member_id
    LEFT JOIN public.club_members bk ON bk.id = b.club_member_id
    CROSS JOIN LATERAL (SELECT public.booking_peak_late_status(b.id) AS s) raw
    CROSS JOIN LATERAL (SELECT
        COALESCE((raw.s->>'restrict_enabled')::boolean, false) AND COALESCE((raw.s->>'peak')::boolean, false)
          AND COALESCE((raw.s->>'in_late_window')::boolean, false) AS late,
        COALESCE((raw.s->>'started')::boolean, false) AS started,
        COALESCE((raw.s->>'penalties_active')::boolean, false) AND COALESCE((raw.s->>'late_cancel_allowed')::boolean, false) AS fee_allowed,
        COALESCE((raw.s->>'late_cancel_fee')::numeric, 0) AS fee) st
    WHERE b.club_id = ctx.o_club AND COALESCE(b.status, 'active') = 'active'
      AND (b.club_member_id = _member_id OR b.opponent_member_id = _member_id)
      AND b.event_id IS NULL AND b.ops_purpose IS NULL
      AND COALESCE(b.source, 'squashhub') IN ('squashhub', 'gobook')
      AND COALESCE(b.booking_type, 'match') NOT IN ('ops', 'league')
      AND (b.date + b.end_time) > (now() AT TIME ZONE 'Africa/Johannesburg')
      AND NOT EXISTS (SELECT 1 FROM public.club_champs_matches m WHERE m.booking_id = b.id)
  ), '[]'::jsonb);
END $function$;

-- Open slots on one day for the member (the Player app's availability, so limits match).
CREATE OR REPLACE FUNCTION public.bar_counter_booking_day(_token uuid, _member_id uuid, _date date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE ctx record; v_secret text; v_days integer;
  v_today date := (now() AT TIME ZONE 'Africa/Johannesburg')::date;
BEGIN
  SELECT * INTO ctx FROM public._bar_counter_booking_ctx(_token);
  IF NOT EXISTS (SELECT 1 FROM public.club_members m WHERE m.id = _member_id AND m.club_id = ctx.o_club
                   AND COALESCE(m.status::text, 'active') = 'active') THEN
    RAISE EXCEPTION 'Choose an active club member';
  END IF;
  SELECT GREATEST(0, COALESCE(booking_days_ahead, 7)) INTO v_days FROM public.clubs WHERE id = ctx.o_club;
  IF _date IS NULL OR _date < v_today OR _date > v_today + v_days THEN
    RAISE EXCEPTION 'Members can book up to % days ahead', v_days;
  END IF;
  SELECT s.value INTO v_secret FROM public.app_settings s
   WHERE s.key IN ('squashhub_mobile_internal_secret', 'mobile_private_internal_secret', 'lights_private_internal_secret')
     AND length(s.value) >= 32 ORDER BY s.key LIMIT 1;
  IF v_secret IS NULL THEN RAISE EXCEPTION 'Court bookings are not available at the counter yet'; END IF;
  RETURN public.mobile_booking_availability(v_secret, ctx.o_club, _member_id, _date)
    || jsonb_build_object('courtNames', COALESCE((
         SELECT jsonb_object_agg(c.id::text, c.name) FROM public.courts c
          WHERE c.club_id = ctx.o_club AND COALESCE(c.is_external, false) = false), '{}'::jsonb));
END $function$;

-- Book an ordinary court slot in the member's name, through the Player app's rule-checked writer.
CREATE OR REPLACE FUNCTION public.bar_counter_book_for_member(_token uuid, _member_id uuid, _court_id integer, _date date, _start_time time without time zone, _opponent_member_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE ctx record; v_secret text; v_days integer; v_slot integer; v_res jsonb;
  v_today date := (now() AT TIME ZONE 'Africa/Johannesburg')::date;
BEGIN
  SELECT * INTO ctx FROM public._bar_counter_booking_ctx(_token);
  IF NOT EXISTS (SELECT 1 FROM public.club_members m WHERE m.id = _member_id AND m.club_id = ctx.o_club
                   AND COALESCE(m.status::text, 'active') = 'active') THEN
    RAISE EXCEPTION 'Choose an active club member';
  END IF;
  IF _opponent_member_id IS NOT NULL AND (_opponent_member_id = _member_id OR NOT EXISTS (
       SELECT 1 FROM public.club_members m WHERE m.id = _opponent_member_id AND m.club_id = ctx.o_club
          AND COALESCE(m.status::text, 'active') = 'active')) THEN
    RAISE EXCEPTION 'Choose a different active club member as the opponent';
  END IF;
  SELECT GREATEST(0, COALESCE(booking_days_ahead, 7)), COALESCE(booking_slot_minutes, 30)
    INTO v_days, v_slot FROM public.clubs WHERE id = ctx.o_club;
  IF _date IS NULL OR _date < v_today OR _date > v_today + v_days THEN
    RAISE EXCEPTION 'Members can book up to % days ahead', v_days;
  END IF;
  SELECT s.value INTO v_secret FROM public.app_settings s
   WHERE s.key IN ('squashhub_mobile_internal_secret', 'mobile_private_internal_secret', 'lights_private_internal_secret')
     AND length(s.value) >= 32 ORDER BY s.key LIMIT 1;
  IF v_secret IS NULL THEN RAISE EXCEPTION 'Court bookings are not available at the counter yet'; END IF;

  v_res := public.mobile_booking_create(v_secret, ctx.o_club, _member_id, _court_id, _date, _start_time, v_slot,
                                        _opponent_member_id, true, false, 'booker', NULL);

  INSERT INTO public.audit_events (club_id, actor_user_id, actor_label, entity_type, entity_id, action, reason, after_data)
  VALUES (ctx.o_club, auth.uid(), ctx.o_operator, 'booking', (v_res->>'bookingId')::uuid, 'counter_booking_made',
          'Booked at the counter for the member',
          jsonb_build_object('member_id', _member_id, 'opponent_member_id', _opponent_member_id, 'court_id', _court_id,
                             'date', _date, 'start_time', _start_time, 'counter_device_id', ctx.o_device));
  RETURN jsonb_build_object('ok', true, 'bookingId', v_res->>'bookingId');
END $function$;

-- Cancel a member's ordinary booking; the club's peak late-cancel rule applies as if the member cancelled.
CREATE OR REPLACE FUNCTION public.bar_counter_cancel_member_booking(_token uuid, _member_id uuid, _booking_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE ctx record; b public.bookings; s jsonb; v_fee numeric := 0; v_kind text := NULL;
BEGIN
  SELECT * INTO ctx FROM public._bar_counter_booking_ctx(_token);
  SELECT * INTO b FROM public.bookings WHERE id = _booking_id FOR UPDATE;
  IF b.id IS NULL OR b.club_id IS DISTINCT FROM ctx.o_club
     OR NOT (COALESCE(b.club_member_id = _member_id, false) OR COALESCE(b.opponent_member_id = _member_id, false)) THEN
    RAISE EXCEPTION 'That booking does not belong to this member';
  END IF;
  IF b.status = 'cancelled' THEN RETURN jsonb_build_object('ok', true, 'already', true, 'fee', 0); END IF;
  IF b.event_id IS NOT NULL OR b.ops_purpose IS NOT NULL
     OR COALESCE(b.source, 'squashhub') NOT IN ('squashhub', 'gobook')
     OR COALESCE(b.booking_type, 'match') IN ('ops', 'league')
     OR EXISTS (SELECT 1 FROM public.club_champs_matches m WHERE m.booking_id = b.id) THEN
    RAISE EXCEPTION 'Only ordinary court bookings can be cancelled at the counter';
  END IF;
  IF (b.date + b.end_time) <= (now() AT TIME ZONE 'Africa/Johannesburg') THEN
    RAISE EXCEPTION 'This booking has already ended';
  END IF;

  s := public.booking_peak_late_status(_booking_id);
  IF COALESCE((s->>'restrict_enabled')::boolean, false) AND COALESCE((s->>'peak')::boolean, false)
     AND COALESCE((s->>'in_late_window')::boolean, false) THEN
    IF COALESCE((s->>'started')::boolean, false) THEN
      RAISE EXCEPTION 'This peak booking has already started and can no longer be cancelled';
    ELSIF COALESCE((s->>'penalties_active')::boolean, false) AND COALESCE((s->>'late_cancel_allowed')::boolean, false) THEN
      v_kind := 'late_cancel'; v_fee := COALESCE((s->>'late_cancel_fee')::numeric, 0);
    ELSE
      RAISE EXCEPTION 'Peak bookings can''t be cancelled once the previous slot has started. Please contact the club.';
    END IF;
  END IF;

  PERFORM set_config('app.cancel_checked', '1', true);
  UPDATE public.bookings SET status = 'cancelled' WHERE id = _booking_id;

  IF v_kind = 'late_cancel' AND NOT EXISTS (SELECT 1 FROM public.booking_penalties p WHERE p.booking_id = b.id) THEN
    PERFORM public._post_booking_penalty(b, 'late_cancel', v_fee, 'Cancelled at the counter inside late window');
  END IF;

  INSERT INTO public.audit_events (club_id, actor_user_id, actor_label, entity_type, entity_id, action, reason, before_data, after_data)
  VALUES (ctx.o_club, auth.uid(), ctx.o_operator, 'booking', b.id, 'counter_booking_cancelled',
          'Cancelled at the counter for the member',
          jsonb_build_object('status', b.status, 'date', b.date, 'start_time', b.start_time, 'court_id', b.court_id,
                             'club_member_id', b.club_member_id, 'opponent_member_id', b.opponent_member_id),
          jsonb_build_object('status', 'cancelled', 'for_member_id', _member_id, 'late_fee', v_fee, 'counter_device_id', ctx.o_device));
  RETURN jsonb_build_object('ok', true, 'fee', v_fee);
END $function$;

GRANT EXECUTE ON FUNCTION public.bar_counter_bookings_state(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bar_counter_member_bookings(uuid, uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bar_counter_booking_day(uuid, uuid, date) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bar_counter_book_for_member(uuid, uuid, integer, date, time without time zone, uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bar_counter_cancel_member_booking(uuid, uuid, uuid) TO anon, authenticated;