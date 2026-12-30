CREATE TABLE IF NOT EXISTS public.court_qr_booking_graces (
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES public.club_members(id) ON DELETE CASCADE,
  booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE RESTRICT,
  used_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT court_qr_booking_graces_member_key PRIMARY KEY (member_id),
  CONSTRAINT court_qr_booking_graces_booking_key UNIQUE (booking_id)
);
CREATE INDEX IF NOT EXISTS court_qr_booking_graces_club_idx ON public.court_qr_booking_graces(club_id);
REVOKE ALL ON public.court_qr_booking_graces FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.court_qr_booking_graces TO service_role;
ALTER TABLE public.court_qr_booking_graces ENABLE ROW LEVEL SECURITY;

-- The QR writer sets this transaction-local token only after locking the member
-- and finding an unused grace. Every other caller keeps the normal balance rule.
CREATE OR REPLACE FUNCTION public.mobile_booking_balance_gate(p_club_id uuid, p_member_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_buffer numeric;
  g record;
  v_shortfall numeric := 0;
BEGIN
  SELECT (public._club_booking_rules((SELECT c FROM public.clubs c WHERE id = p_club_id), p_member_id)).min_booking_balance INTO v_buffer;

  IF v_buffer IS NULL OR public.member_free_lights(p_member_id) THEN
    RETURN jsonb_build_object('allowed', true, 'shortfall', 0, 'currentOwing', 0, 'planAllowedDebt', 0, 'requiredBuffer', 0);
  END IF;

  -- One arrears rule for web, Player app, counter and court QR bookings: the shared account gate
  -- (recurring-plan fees, invoices not yet due and approved credit are allowed).
  SELECT * INTO g FROM public.member_account_gate(p_member_id, 0);
  v_shortfall := round(COALESCE(g.current_owing, 0) - COALESCE(g.allowance, 0) + v_buffer, 2);

  IF v_shortfall > 0
     AND EXISTS (
       SELECT 1
       FROM public.court_qr_booking_sessions s
       WHERE s.token::text = current_setting('app.court_qr_booking_grace', true)
         AND s.club_id = p_club_id
         AND s.member_id = p_member_id
         AND s.revoked_at IS NULL
         AND s.expires_at > now()
     )
     AND NOT EXISTS (
       SELECT 1 FROM public.court_qr_booking_graces g
       WHERE g.member_id = p_member_id
     ) THEN
    RETURN jsonb_build_object(
      'allowed', true,
      'shortfall', v_shortfall,
      'currentOwing', ROUND(COALESCE(g.current_owing, 0), 2),
      'planAllowedDebt', ROUND(COALESCE(g.allowance, 0), 2),
      'requiredBuffer', ROUND(v_buffer, 2),
      'courtQrGrace', true
    );
  END IF;

  RETURN jsonb_build_object(
    'allowed', v_shortfall <= 0,
    'shortfall', CASE WHEN v_shortfall > 0 THEN v_shortfall ELSE 0 END,
    'currentOwing', ROUND(COALESCE(g.current_owing, 0), 2),
    'planAllowedDebt', ROUND(COALESCE(g.allowance, 0), 2),
    'requiredBuffer', ROUND(v_buffer, 2)
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.court_qr_booking_day(_token uuid, _date date)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE ctx record; v_secret text; v_days integer; v_balance jsonb; v_grace_used boolean;
  v_today date := (now() AT TIME ZONE 'Africa/Johannesburg')::date;
BEGIN
  SELECT * INTO ctx FROM public._court_qr_booking_ctx(_token);
  SELECT GREATEST(0, COALESCE((public._club_booking_rules(c, ctx.o_member)).booking_days_ahead, 7)) INTO v_days FROM public.clubs c WHERE c.id = ctx.o_club;
  IF _date IS NULL OR _date < v_today OR _date > v_today + v_days THEN
    RAISE EXCEPTION 'Members can book up to % days ahead', v_days;
  END IF;
  SELECT s.value INTO v_secret FROM public.app_settings s
   WHERE s.key IN ('squashhub_mobile_internal_secret', 'mobile_private_internal_secret', 'lights_private_internal_secret')
     AND length(s.value) >= 32 ORDER BY s.key LIMIT 1;
  IF v_secret IS NULL THEN RAISE EXCEPTION 'Court bookings are not available from this page yet'; END IF;
  v_balance := public.mobile_booking_balance_gate(ctx.o_club, ctx.o_member);
  SELECT EXISTS (SELECT 1 FROM public.court_qr_booking_graces g WHERE g.member_id = ctx.o_member) INTO v_grace_used;
  RETURN jsonb_build_object('rules', (SELECT jsonb_build_object('soloAllowed', COALESCE((public._club_booking_rules(c, ctx.o_member)).allow_solo_bookings, true) AND NOT COALESCE((public._club_booking_rules(c, ctx.o_member)).require_visitor_for_member_booking, false)) FROM public.clubs c WHERE c.id = ctx.o_club)) || public.mobile_booking_availability(v_secret, ctx.o_club, ctx.o_member, _date)
    || jsonb_build_object('courtNames', COALESCE((
         SELECT jsonb_object_agg(c.id::text, c.name) FROM public.courts c
          WHERE c.club_id = ctx.o_club AND COALESCE(c.is_external, false) = false), '{}'::jsonb))
    || jsonb_build_object('account', (
      SELECT jsonb_build_object('balance', -g.current_owing,
        'availableToSpend', g.allowance - g.current_owing,
        'bookingAllowed', COALESCE((v_balance->>'allowed')::boolean, false),
        'currency', COALESCE(NULLIF(c.currency_code,''),'ZAR'),
        'freeLights', COALESCE(public.member_free_lights(ctx.o_member), false),
        'creditRequired', NOT ((public._club_booking_rules(c, ctx.o_member)).min_booking_balance IS NULL
          OR COALESCE(public.member_free_lights(ctx.o_member), false)),
        'graceAvailable', NOT COALESCE((v_balance->>'allowed')::boolean, false) AND NOT v_grace_used,
        'graceUsed', v_grace_used)
      FROM public.member_account_gate(ctx.o_member, 0) g
      JOIN public.clubs c ON c.id = ctx.o_club
    ));
END $function$;

CREATE OR REPLACE FUNCTION public.court_qr_booking_book(_token uuid, _court_id integer, _date date, _start_time time without time zone, _opponent_member_id uuid, _share_light_fees boolean)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE ctx record; v_secret text; v_days integer; v_slot integer; v_res jsonb;
  v_balance jsonb; v_grace boolean := false;
  v_today date := (now() AT TIME ZONE 'Africa/Johannesburg')::date;
BEGIN
  SELECT * INTO ctx FROM public._court_qr_booking_ctx(_token);
  IF _opponent_member_id IS NOT NULL AND (_opponent_member_id = ctx.o_member OR NOT EXISTS (
       SELECT 1 FROM public.club_members m WHERE m.id = _opponent_member_id AND m.club_id = ctx.o_club
          AND COALESCE(m.status::text, 'active') = 'active')) THEN
    RAISE EXCEPTION 'Choose a different active club member as your partner';
  END IF;
  SELECT GREATEST(0, COALESCE((public._club_booking_rules(c, ctx.o_member)).booking_days_ahead, 7)), COALESCE(c.booking_slot_minutes, 30)
    INTO v_days, v_slot FROM public.clubs c WHERE c.id = ctx.o_club;
  IF _date IS NULL OR _date < v_today OR _date > v_today + v_days THEN
    RAISE EXCEPTION 'Members can book up to % days ahead', v_days;
  END IF;
  SELECT s.value INTO v_secret FROM public.app_settings s
   WHERE s.key IN ('squashhub_mobile_internal_secret', 'mobile_private_internal_secret', 'lights_private_internal_secret')
     AND length(s.value) >= 32 ORDER BY s.key LIMIT 1;
  IF v_secret IS NULL THEN RAISE EXCEPTION 'Court bookings are not available from this page yet'; END IF;

  -- Serialize attempts for this member. The grace row is inserted only after the
  -- shared writer succeeds; any error rolls back both the booking and the grace.
  PERFORM 1 FROM public.club_members WHERE id = ctx.o_member AND club_id = ctx.o_club FOR UPDATE;
  v_balance := public.mobile_booking_balance_gate(ctx.o_club, ctx.o_member);
  IF NOT COALESCE((v_balance->>'allowed')::boolean, true)
     AND NOT EXISTS (SELECT 1 FROM public.court_qr_booking_graces g WHERE g.member_id = ctx.o_member) THEN
    v_grace := true;
    PERFORM set_config('app.court_qr_booking_grace', _token::text, true);
  END IF;

  v_res := public.mobile_booking_create(v_secret, ctx.o_club, ctx.o_member, _court_id, _date, _start_time, v_slot,
                                        _opponent_member_id, true, false, CASE WHEN _opponent_member_id IS NOT NULL AND COALESCE(_share_light_fees, true) THEN 'split' ELSE 'booker' END, NULL);

  IF v_grace THEN
    PERFORM set_config('app.court_qr_booking_grace', '', true);
    INSERT INTO public.court_qr_booking_graces (club_id, member_id, booking_id)
    VALUES (ctx.o_club, ctx.o_member, (v_res->>'bookingId')::uuid);
  END IF;

  INSERT INTO public.audit_events (club_id, actor_user_id, actor_label, entity_type, entity_id, action, reason, after_data)
  VALUES (ctx.o_club, NULL, ctx.o_name || ' (court QR sign-in)', 'booking', (v_res->>'bookingId')::uuid, 'court_qr_booking_made',
          'Booked from the court QR page with member number sign-in',
          jsonb_build_object('member_id', ctx.o_member, 'opponent_member_id', _opponent_member_id, 'court_id', _court_id,
                             'date', _date, 'start_time', _start_time, 'light_fee_split', CASE WHEN _opponent_member_id IS NOT NULL AND COALESCE(_share_light_fees, true) THEN 'split' ELSE 'booker' END,
                             'credit_grace', v_grace));
  RETURN jsonb_build_object('ok', true, 'bookingId', v_res->>'bookingId', 'graceUsed', v_grace);
END $function$;
