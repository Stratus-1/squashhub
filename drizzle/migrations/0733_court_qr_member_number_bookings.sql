ALTER TABLE public.clubs ADD COLUMN IF NOT EXISTS court_qr_booking_enabled boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.clubs.court_qr_booking_enabled IS
  'Club opt-in: the court display QR page offers "Make a booking" to members signing in with member number + last four cell digits (court bookings only).';

CREATE TABLE IF NOT EXISTS public.court_qr_booking_sessions (
  token uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES public.club_members(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '15 minutes'),
  revoked_at timestamptz
);
CREATE INDEX IF NOT EXISTS court_qr_booking_sessions_member_idx ON public.court_qr_booking_sessions (member_id);
CREATE INDEX IF NOT EXISTS court_qr_booking_sessions_club_idx ON public.court_qr_booking_sessions (club_id);
REVOKE ALL ON public.court_qr_booking_sessions FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.court_qr_booking_sessions TO service_role;
ALTER TABLE public.court_qr_booking_sessions ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.court_qr_booking_attempts (
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  member_key text NOT NULL,
  failed_count integer NOT NULL DEFAULT 0,
  last_failed_at timestamptz,
  locked_until timestamptz,
  PRIMARY KEY (club_id, member_key)
);
REVOKE ALL ON public.court_qr_booking_attempts FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.court_qr_booking_attempts TO service_role;
ALTER TABLE public.court_qr_booking_attempts ENABLE ROW LEVEL SECURITY;

-- Private: the club behind a live display link that opted in and books in SquashHub itself.
CREATE OR REPLACE FUNCTION public._court_qr_booking_club(_display_token text)
 RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT t.club_id FROM public.court_display_tokens t JOIN public.clubs c ON c.id = t.club_id
   WHERE t.token = _display_token AND t.revoked_at IS NULL AND c.court_qr_booking_enabled
     AND COALESCE(NULLIF(c.external_booking_provider, 'none'), CASE WHEN c.uses_gobook THEN 'gobook' END) IS NULL
   LIMIT 1
$function$;
REVOKE ALL ON FUNCTION public._court_qr_booking_club(text) FROM PUBLIC, anon, authenticated;

-- Whether the display page may offer "Make a booking" (never raises: the button simply hides).
CREATE OR REPLACE FUNCTION public.court_qr_booking_state(_display_token text)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object('enabled', public._court_qr_booking_club(_display_token) IS NOT NULL)
$function$;

-- Member number + last four digits of the saved cell number. Wrong tries are returned (not raised)
-- so the count survives; five in a row lock that member number at the club for 15 minutes.
CREATE OR REPLACE FUNCTION public.court_qr_booking_sign_in(_display_token text, _member_number text, _code text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_club uuid; v_key text := lower(btrim(coalesce(_member_number, '')));
  v_num text; v_att public.court_qr_booking_attempts; v_ids uuid[]; m public.club_members;
  v_ok boolean := false; v_count integer; v_token uuid; v_days integer;
  c_fail constant text := 'Member number or password is not correct';
  c_locked constant text := 'Too many wrong tries. Please wait 15 minutes, or book in the SquashHub app.';
BEGIN
  v_club := public._court_qr_booking_club(_display_token);
  IF v_club IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'Court bookings from this page are switched off'); END IF;
  IF v_key = '' OR length(v_key) > 30 OR coalesce(_code, '') !~ '^[0-9]{4}$' THEN
    RETURN jsonb_build_object('ok', false, 'error', c_fail);
  END IF;
  INSERT INTO public.court_qr_booking_attempts (club_id, member_key) VALUES (v_club, v_key) ON CONFLICT DO NOTHING;
  SELECT * INTO v_att FROM public.court_qr_booking_attempts WHERE club_id = v_club AND member_key = v_key FOR UPDATE;
  IF v_att.locked_until IS NOT NULL AND v_att.locked_until > now() THEN
    RETURN jsonb_build_object('ok', false, 'error', c_locked);
  END IF;

  -- The number exactly as saved first; otherwise its numeric part (e.g. 12426 for DSC12426). Must be one member.
  SELECT array_agg(x.id) INTO v_ids FROM public.club_members x
   WHERE x.club_id = v_club AND COALESCE(x.status::text, 'active') = 'active' AND COALESCE(x.role::text, 'member') <> 'visitor'
     AND lower(btrim(x.club_member_number::text)) = v_key;
  IF v_ids IS NULL AND v_key ~ '^[0-9]+$' THEN
    v_num := ltrim(v_key, '0');
    IF v_num <> '' THEN
      SELECT array_agg(x.id) INTO v_ids FROM public.club_members x
       WHERE x.club_id = v_club AND COALESCE(x.status::text, 'active') = 'active' AND COALESCE(x.role::text, 'member') <> 'visitor'
         AND ltrim(regexp_replace(COALESCE(x.club_member_number::text, ''), '\D', '', 'g'), '0') = v_num;
    END IF;
  END IF;
  IF COALESCE(array_length(v_ids, 1), 0) = 1 THEN
    SELECT * INTO m FROM public.club_members WHERE id = v_ids[1];
    v_ok := length(regexp_replace(COALESCE(m.phone, ''), '\D', '', 'g')) >= 4
            AND right(regexp_replace(COALESCE(m.phone, ''), '\D', '', 'g'), 4) = _code;
  END IF;

  IF NOT v_ok THEN
    v_count := CASE WHEN v_att.last_failed_at IS NULL OR v_att.last_failed_at < now() - interval '15 minutes' THEN 1
                    ELSE v_att.failed_count + 1 END;
    UPDATE public.court_qr_booking_attempts
       SET failed_count = CASE WHEN v_count >= 5 THEN 0 ELSE v_count END, last_failed_at = now(),
           locked_until = CASE WHEN v_count >= 5 THEN now() + interval '15 minutes' ELSE NULL END
     WHERE club_id = v_club AND member_key = v_key;
    RETURN jsonb_build_object('ok', false, 'error', CASE WHEN v_count >= 5 THEN c_locked ELSE c_fail END);
  END IF;

  DELETE FROM public.court_qr_booking_attempts WHERE club_id = v_club AND member_key = v_key;
  DELETE FROM public.court_qr_booking_sessions WHERE expires_at < now() - interval '1 day';
  INSERT INTO public.court_qr_booking_sessions (club_id, member_id) VALUES (v_club, m.id) RETURNING token INTO v_token;
  SELECT GREATEST(0, COALESCE((public._club_booking_rules(c, m.id)).booking_days_ahead, 7)) INTO v_days FROM public.clubs c WHERE c.id = v_club;
  RETURN jsonb_build_object('ok', true, 'token', v_token, 'name', m.name, 'hasLogin', m.user_id IS NOT NULL,
    'daysAhead', COALESCE(v_days, 7), 'today', (now() AT TIME ZONE 'Africa/Johannesburg')::date);
END $function$;

-- Private: a live booking-only session for one member at a club that still offers the route.
CREATE OR REPLACE FUNCTION public._court_qr_booking_ctx(_token uuid, OUT o_club uuid, OUT o_member uuid, OUT o_name text)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  SELECT s.club_id, m.id, m.name INTO o_club, o_member, o_name
    FROM public.court_qr_booking_sessions s
    JOIN public.club_members m ON m.id = s.member_id AND m.club_id = s.club_id
    JOIN public.clubs c ON c.id = s.club_id
   WHERE s.token = _token AND s.revoked_at IS NULL AND s.expires_at > now()
     AND COALESCE(m.status::text, 'active') = 'active' AND c.court_qr_booking_enabled
     AND COALESCE(NULLIF(c.external_booking_provider, 'none'), CASE WHEN c.uses_gobook THEN 'gobook' END) IS NULL;
  IF o_member IS NULL THEN RAISE EXCEPTION 'Please sign in again'; END IF;
END $function$;
REVOKE ALL ON FUNCTION public._court_qr_booking_ctx(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.court_qr_booking_sign_out(_token uuid)
 RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public'
AS $function$
  UPDATE public.court_qr_booking_sessions SET revoked_at = now() WHERE token = _token AND revoked_at IS NULL
$function$;

-- Partner search: names of active club members only.
CREATE OR REPLACE FUNCTION public.court_qr_booking_search(_token uuid, _query text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE ctx record; v_q text := btrim(coalesce(_query, ''));
BEGIN
  SELECT * INTO ctx FROM public._court_qr_booking_ctx(_token);
  IF length(v_q) < 2 THEN RETURN '[]'::jsonb; END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object('id', x.id, 'display_name', x.name) ORDER BY x.name)
      FROM (SELECT m.id, m.name FROM public.club_members m
             WHERE m.club_id = ctx.o_club AND m.id <> ctx.o_member
               AND COALESCE(m.status::text, 'active') = 'active' AND COALESCE(m.role::text, 'member') <> 'visitor'
               AND m.name ILIKE '%' || v_q || '%'
             ORDER BY m.name LIMIT 12) x), '[]'::jsonb);
END $function$;

-- The signed-in member's upcoming ordinary court bookings, with the late-cancel outcome.
CREATE OR REPLACE FUNCTION public.court_qr_booking_mine(_token uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE ctx record;
BEGIN
  SELECT * INTO ctx FROM public._court_qr_booking_ctx(_token);
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
        'id', b.id, 'date', b.date,
        'start_time', to_char(b.start_time, 'HH24:MI'), 'end_time', to_char(b.end_time, 'HH24:MI'),
        'court', c.name,
        'with', CASE WHEN b.club_member_id = ctx.o_member THEN COALESCE(o.name, NULLIF(btrim(b.guest_name), '')) ELSE bk.name END,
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
      AND (b.club_member_id = ctx.o_member OR b.opponent_member_id = ctx.o_member)
      AND b.event_id IS NULL AND b.ops_purpose IS NULL
      AND COALESCE(b.source, 'squashhub') IN ('squashhub', 'gobook')
      AND COALESCE(b.booking_type, 'match') NOT IN ('ops', 'league')
      AND (b.date + b.end_time) > (now() AT TIME ZONE 'Africa/Johannesburg')
      AND NOT EXISTS (SELECT 1 FROM public.club_champs_matches x WHERE x.booking_id = b.id)
  ), '[]'::jsonb);
END $function$;

-- Open slots on one day for the signed-in member (the Player app's availability, so limits match).
CREATE OR REPLACE FUNCTION public.court_qr_booking_day(_token uuid, _date date)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE ctx record; v_secret text; v_days integer;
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
  RETURN public.mobile_booking_availability(v_secret, ctx.o_club, ctx.o_member, _date)
    || jsonb_build_object('courtNames', COALESCE((
         SELECT jsonb_object_agg(c.id::text, c.name) FROM public.courts c
          WHERE c.club_id = ctx.o_club AND COALESCE(c.is_external, false) = false), '{}'::jsonb));
END $function$;

-- Book an ordinary court slot in the signed-in member's own name, through the Player app's rule-checked writer.
CREATE OR REPLACE FUNCTION public.court_qr_booking_book(_token uuid, _court_id integer, _date date, _start_time time without time zone, _opponent_member_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE ctx record; v_secret text; v_days integer; v_slot integer; v_res jsonb;
  v_today date := (now() AT TIME ZONE 'Africa/Johannesburg')::date;
BEGIN
  SELECT * INTO ctx FROM public._court_qr_booking_ctx(_token);
  -- An ordinary booking belongs to the member's own login (bookings_source_user_chk).
  IF NOT EXISTS (SELECT 1 FROM public.club_members m WHERE m.id = ctx.o_member AND m.user_id IS NOT NULL) THEN
    RAISE EXCEPTION 'Your SquashHub login is not activated yet, so a court cannot be booked in your name here. Please activate it from your invitation email or ask the club for help.';
  END IF;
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

  v_res := public.mobile_booking_create(v_secret, ctx.o_club, ctx.o_member, _court_id, _date, _start_time, v_slot,
                                        _opponent_member_id, true, false, 'booker', NULL);

  INSERT INTO public.audit_events (club_id, actor_user_id, actor_label, entity_type, entity_id, action, reason, after_data)
  VALUES (ctx.o_club, NULL, ctx.o_name || ' (court QR sign-in)', 'booking', (v_res->>'bookingId')::uuid, 'court_qr_booking_made',
          'Booked from the court QR page with member number sign-in',
          jsonb_build_object('member_id', ctx.o_member, 'opponent_member_id', _opponent_member_id, 'court_id', _court_id,
                             'date', _date, 'start_time', _start_time));
  RETURN jsonb_build_object('ok', true, 'bookingId', v_res->>'bookingId');
END $function$;

-- Cancel the signed-in member's own ordinary booking; the club's peak late-cancel rule applies as usual.
CREATE OR REPLACE FUNCTION public.court_qr_booking_cancel(_token uuid, _booking_id uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE ctx record; b public.bookings; s jsonb; v_fee numeric := 0; v_kind text := NULL;
BEGIN
  SELECT * INTO ctx FROM public._court_qr_booking_ctx(_token);
  SELECT * INTO b FROM public.bookings WHERE id = _booking_id FOR UPDATE;
  IF b.id IS NULL OR b.club_id IS DISTINCT FROM ctx.o_club
     OR NOT (COALESCE(b.club_member_id = ctx.o_member, false) OR COALESCE(b.opponent_member_id = ctx.o_member, false)) THEN
    RAISE EXCEPTION 'That booking is not yours';
  END IF;
  IF b.status = 'cancelled' THEN RETURN jsonb_build_object('ok', true, 'already', true, 'fee', 0); END IF;
  IF b.event_id IS NOT NULL OR b.ops_purpose IS NOT NULL
     OR COALESCE(b.source, 'squashhub') NOT IN ('squashhub', 'gobook')
     OR COALESCE(b.booking_type, 'match') IN ('ops', 'league')
     OR EXISTS (SELECT 1 FROM public.club_champs_matches x WHERE x.booking_id = b.id) THEN
    RAISE EXCEPTION 'Only ordinary court bookings can be cancelled here';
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
    PERFORM public._post_booking_penalty(b, 'late_cancel', v_fee, 'Cancelled from the court QR page inside late window');
  END IF;

  INSERT INTO public.audit_events (club_id, actor_user_id, actor_label, entity_type, entity_id, action, reason, before_data, after_data)
  VALUES (ctx.o_club, NULL, ctx.o_name || ' (court QR sign-in)', 'booking', b.id, 'court_qr_booking_cancelled',
          'Cancelled from the court QR page with member number sign-in',
          jsonb_build_object('status', b.status, 'date', b.date, 'start_time', b.start_time, 'court_id', b.court_id,
                             'club_member_id', b.club_member_id, 'opponent_member_id', b.opponent_member_id),
          jsonb_build_object('status', 'cancelled', 'for_member_id', ctx.o_member, 'late_fee', v_fee));
  RETURN jsonb_build_object('ok', true, 'fee', v_fee);
END $function$;

REVOKE ALL ON FUNCTION public.court_qr_booking_state(text), public.court_qr_booking_sign_in(text, text, text),
  public.court_qr_booking_sign_out(uuid), public.court_qr_booking_search(uuid, text), public.court_qr_booking_mine(uuid),
  public.court_qr_booking_day(uuid, date), public.court_qr_booking_book(uuid, integer, date, time without time zone, uuid),
  public.court_qr_booking_cancel(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.court_qr_booking_state(text), public.court_qr_booking_sign_in(text, text, text),
  public.court_qr_booking_sign_out(uuid), public.court_qr_booking_search(uuid, text), public.court_qr_booking_mine(uuid),
  public.court_qr_booking_day(uuid, date), public.court_qr_booking_book(uuid, integer, date, time without time zone, uuid),
  public.court_qr_booking_cancel(uuid, uuid) TO anon, authenticated, service_role;