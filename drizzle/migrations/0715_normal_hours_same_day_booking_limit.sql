ALTER TABLE public.clubs
  ADD COLUMN booking_limit_off_same_day boolean NOT NULL DEFAULT false;

ALTER TABLE public.club_booking_category_rules
  ADD COLUMN booking_limit_off_same_day boolean;

CREATE OR REPLACE FUNCTION public._club_booking_rules(c public.clubs, _member uuid)
RETURNS public.clubs
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE r public.club_booking_category_rules;
BEGIN
  IF c.id IS NULL OR _member IS NULL THEN RETURN c; END IF;
  r := public._booking_category_rule(_member);
  IF r.id IS NULL OR r.club_id IS DISTINCT FROM c.id THEN RETURN c; END IF;
  c.max_bookings_per_day := COALESCE(r.max_per_day, c.max_bookings_per_day);
  c.max_peak_bookings_per_day := COALESCE(r.max_peak_per_day, c.max_peak_bookings_per_day);
  c.peak_limit_off_same_day := COALESCE(r.peak_limit_off_same_day, c.peak_limit_off_same_day);
  c.booking_limit_off_same_day := COALESCE(r.booking_limit_off_same_day, c.booking_limit_off_same_day);
  c.booking_days_ahead := COALESCE(r.advance_days, c.booking_days_ahead);
  c.block_back_to_back_bookings := COALESCE(r.back_to_back_blocked, c.block_back_to_back_bookings);
  c.peak_late_cancel_fee := COALESCE(r.late_cancel_penalty, c.peak_late_cancel_fee);
  c.peak_no_show_fee := COALESCE(r.no_show_penalty, c.peak_no_show_fee);
  IF r.min_booking_balance_disabled IS TRUE THEN
    c.min_booking_balance := NULL;
  ELSIF r.min_booking_balance IS NOT NULL THEN
    c.min_booking_balance := r.min_booking_balance;
  END IF;
  c.allow_solo_bookings := COALESCE(r.allow_solo_bookings, c.allow_solo_bookings);
  IF r.allow_solo_bookings IS TRUE THEN c.require_visitor_for_member_booking := false; END IF;
  IF r.late_cancel_mode = 'allowed' THEN c.peak_cancel_restrict_enabled := false;
  ELSIF r.late_cancel_mode = 'penalty' THEN c.peak_cancel_restrict_enabled := true; c.peak_late_cancel_allowed := true;
  ELSIF r.late_cancel_mode = 'not_allowed' THEN c.peak_cancel_restrict_enabled := true; c.peak_late_cancel_allowed := false;
  END IF;
  RETURN c;
END $function$;

CREATE OR REPLACE FUNCTION public.booking_rules_for_member(_member_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE m public.club_members; c public.clubs; r public.club_booking_category_rules;
BEGIN
  SELECT * INTO m FROM public.club_members WHERE id = _member_id;
  IF m.id IS NULL THEN RETURN NULL; END IF;
  IF auth.uid() IS NULL OR NOT (public.is_club_member(auth.uid(), m.club_id) OR public.has_role(auth.uid(), 'admin'::public.app_role)) THEN
    RAISE EXCEPTION 'Not authorised' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO c FROM public.clubs WHERE id = m.club_id;
  r := public._booking_category_rule(_member_id);
  c := public._club_booking_rules(c, _member_id);
  RETURN jsonb_build_object(
    'member_id', m.id, 'fee_category_id', m.fee_category_id, 'has_changes', r.id IS NOT NULL,
    'book_allowed', COALESCE(r.book_allowed, true),
    'peak_allowed', COALESCE(r.peak_allowed, true),
    'max_bookings_per_day', c.max_bookings_per_day,
    'max_peak_bookings_per_day', c.max_peak_bookings_per_day,
    'peak_limit_off_same_day', COALESCE(c.peak_limit_off_same_day, false),
    'booking_limit_off_same_day', COALESCE(c.booking_limit_off_same_day, false),
    'booking_days_ahead', c.booking_days_ahead,
    'block_back_to_back_bookings', COALESCE(c.block_back_to_back_bookings, false),
    'min_booking_balance', c.min_booking_balance,
    'allow_solo_bookings', COALESCE(c.allow_solo_bookings, true),
    'require_visitor_for_member_booking', COALESCE(c.require_visitor_for_member_booking, false),
    'peak_light_fee_per_hour', GREATEST(0, COALESCE(r.peak_light_fee_per_hour, c.light_fee_per_hour, 0)),
    'normal_light_fee_per_hour', GREATEST(0, COALESCE(r.normal_light_fee_per_hour, c.light_fee_per_hour, 0)));
END $function$;

DO $migrate$
DECLARE v_definition text;
BEGIN
  SELECT pg_catalog.pg_get_functiondef('public.mobile_booking_assert_ready(text,uuid,uuid,integer,date,time without time zone,integer,uuid,uuid,text)'::regprocedure) INTO v_definition;
  IF position('  IF NOT v_limits_bypassed THEN' || E'\n' || '  v_max_daily :=' IN v_definition) = 0 THEN
    RAISE EXCEPTION 'Unexpected mobile_booking_assert_ready daily-cap start';
  END IF;
  v_definition := replace(v_definition,
    '  IF NOT v_limits_bypassed THEN' || E'\n' || '  v_max_daily :=',
    '  IF NOT v_limits_bypassed THEN' || E'\n' || '  IF NOT (COALESCE(v_club.booking_limit_off_same_day, false) AND p_date = (now() AT TIME ZONE ''Africa/Johannesburg'')::date) THEN' || E'\n' || '  v_max_daily :=');
  IF position('  END IF;' || E'\n\n' || '  SELECT * INTO v_peak_window FROM public.club_peak_window(v_club,p_date);' || E'\n' || '  IF v_club.max_peak_bookings_per_day' IN v_definition) = 0 THEN
    RAISE EXCEPTION 'Unexpected mobile_booking_assert_ready daily-cap end';
  END IF;
  v_definition := replace(v_definition,
    '  END IF;' || E'\n\n' || '  SELECT * INTO v_peak_window FROM public.club_peak_window(v_club,p_date);' || E'\n' || '  IF v_club.max_peak_bookings_per_day',
    '  END IF;' || E'\n' || '  END IF; -- total daily cap only; the independent peak cap follows' || E'\n\n' || '  SELECT * INTO v_peak_window FROM public.club_peak_window(v_club,p_date);' || E'\n' || '  IF v_club.max_peak_bookings_per_day');
  EXECUTE v_definition;

  SELECT pg_catalog.pg_get_functiondef('public.mobile_booking_availability(text,uuid,uuid,date)'::regprocedure) INTO v_definition;
  IF position('WHEN NOT permission.limits_bypassed AND v_club.max_bookings_per_day IS NOT NULL AND g.daily_count >= v_club.max_bookings_per_day' IN v_definition) = 0 THEN
    RAISE EXCEPTION 'Unexpected mobile_booking_availability daily-cap check';
  END IF;
  v_definition := replace(v_definition,
    'WHEN NOT permission.limits_bypassed AND v_club.max_bookings_per_day IS NOT NULL AND g.daily_count >= v_club.max_bookings_per_day',
    'WHEN NOT permission.limits_bypassed AND NOT (COALESCE(v_club.booking_limit_off_same_day, false) AND p_date = v_now) AND v_club.max_bookings_per_day IS NOT NULL AND g.daily_count >= v_club.max_bookings_per_day');
  IF position('''maxBookingsPerDay'',v_club.max_bookings_per_day,''maxPeakBookingsPerDay''' IN v_definition) = 0 THEN
    RAISE EXCEPTION 'Unexpected mobile_booking_availability policy payload';
  END IF;
  v_definition := replace(v_definition,
    '''maxBookingsPerDay'',v_club.max_bookings_per_day,''maxPeakBookingsPerDay''',
    '''maxBookingsPerDay'',v_club.max_bookings_per_day,''bookingLimitOffSameDay'',COALESCE(v_club.booking_limit_off_same_day, false),''maxPeakBookingsPerDay''');
  EXECUTE v_definition;

  SELECT pg_catalog.pg_get_functiondef('public.mobile_player_club_context(text,uuid,uuid)'::regprocedure) INTO v_definition;
  IF position('''peak_limit_off_same_day'',COALESCE(v_club.peak_limit_off_same_day, false),' IN v_definition) = 0 THEN
    RAISE EXCEPTION 'Unexpected mobile_player_club_context booking payload';
  END IF;
  v_definition := replace(v_definition,
    '''peak_limit_off_same_day'',COALESCE(v_club.peak_limit_off_same_day, false),',
    '''peak_limit_off_same_day'',COALESCE(v_club.peak_limit_off_same_day, false),''booking_limit_off_same_day'',COALESCE(v_club.booking_limit_off_same_day, false),');
  EXECUTE v_definition;
END $migrate$;