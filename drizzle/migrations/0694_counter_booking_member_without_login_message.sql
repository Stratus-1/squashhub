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
  -- An ordinary booking belongs to the member's own login (bookings_source_user_chk).
  IF NOT EXISTS (SELECT 1 FROM public.club_members m WHERE m.id = _member_id AND m.user_id IS NOT NULL) THEN
    RAISE EXCEPTION 'This member has not activated a SquashHub login yet, so a court cannot be booked in their name at the counter';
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