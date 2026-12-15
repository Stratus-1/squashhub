ALTER TABLE public.club_booking_category_rules
  ADD COLUMN min_booking_balance numeric CHECK (min_booking_balance IS NULL OR min_booking_balance >= 0),
  ADD COLUMN min_booking_balance_disabled boolean,
  ADD COLUMN allow_solo_bookings boolean,
  ADD CONSTRAINT club_booking_category_rules_min_balance_choice
    CHECK (min_booking_balance_disabled IS NOT TRUE OR min_booking_balance IS NULL);

COMMENT ON COLUMN public.club_booking_category_rules.min_booking_balance IS 'Membership-type minimum booking balance; NULL follows the club standard unless min_booking_balance_disabled is true.';
COMMENT ON COLUMN public.club_booking_category_rules.min_booking_balance_disabled IS 'TRUE explicitly disables the minimum booking balance for this membership type; NULL follows the club standard.';
COMMENT ON COLUMN public.club_booking_category_rules.allow_solo_bookings IS 'Membership-type solo booking choice for peak and normal hours; NULL follows the club standard. TRUE also overrides require_visitor_for_member_booking for this type.';

CREATE OR REPLACE FUNCTION public._club_booking_rules(c public.clubs, _member uuid)
 RETURNS public.clubs
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r public.club_booking_category_rules;
BEGIN
  IF c.id IS NULL OR _member IS NULL THEN RETURN c; END IF;
  r := public._booking_category_rule(_member);
  IF r.id IS NULL OR r.club_id IS DISTINCT FROM c.id THEN RETURN c; END IF;
  c.max_bookings_per_day := COALESCE(r.max_per_day, c.max_bookings_per_day);
  c.max_peak_bookings_per_day := COALESCE(r.max_peak_per_day, c.max_peak_bookings_per_day);
  c.peak_limit_off_same_day := COALESCE(r.peak_limit_off_same_day, c.peak_limit_off_same_day);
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
END $$;

CREATE OR REPLACE FUNCTION public.booking_rules_for_member(_member_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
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
    'booking_days_ahead', c.booking_days_ahead,
    'block_back_to_back_bookings', COALESCE(c.block_back_to_back_bookings, false),
    'min_booking_balance', c.min_booking_balance,
    'allow_solo_bookings', COALESCE(c.allow_solo_bookings, true),
    'require_visitor_for_member_booking', COALESCE(c.require_visitor_for_member_booking, false),
    'peak_light_fee_per_hour', GREATEST(0, COALESCE(r.peak_light_fee_per_hour, c.light_fee_per_hour, 0)),
    'normal_light_fee_per_hour', GREATEST(0, COALESCE(r.normal_light_fee_per_hour, c.light_fee_per_hour, 0)));
END $$;

-- Server-authoritative ordinary-booking solo check. Events, league, tournament,
-- maintenance and externally managed bookings keep their existing separate paths.
CREATE OR REPLACE FUNCTION public.enforce_solo_booking_rule() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_club public.clubs;
BEGIN
  IF NEW.status IS DISTINCT FROM 'active' OR NEW.club_member_id IS NULL THEN RETURN NEW; END IF;
  IF COALESCE(NEW.source, 'squashhub') <> 'squashhub'
     OR NEW.external_id IS NOT NULL
     OR COALESCE(NEW.booking_type, 'match') IN ('ops', 'league', 'event') THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.club_member_id IS NOT DISTINCT FROM OLD.club_member_id
     AND NEW.opponent_member_id IS NOT DISTINCT FROM OLD.opponent_member_id
     AND NEW.opponent_id IS NOT DISTINCT FROM OLD.opponent_id
     AND NEW.guest_name IS NOT DISTINCT FROM OLD.guest_name
     AND NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;
  SELECT * INTO v_club FROM public.clubs WHERE id = NEW.club_id;
  v_club := public._club_booking_rules(v_club, NEW.club_member_id);
  IF (COALESCE(v_club.require_visitor_for_member_booking, false) OR NOT COALESCE(v_club.allow_solo_bookings, true))
     AND NEW.opponent_member_id IS NULL AND NEW.opponent_id IS NULL AND NULLIF(btrim(COALESCE(NEW.guest_name, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Choose a club member or enter the visitor''s name; this membership type does not allow solo bookings' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_enforce_solo_booking_rule
BEFORE INSERT OR UPDATE OF status, club_member_id, opponent_member_id, opponent_id, guest_name, source, external_id, booking_type
ON public.bookings FOR EACH ROW EXECUTE FUNCTION public.enforce_solo_booking_rule();

-- Preserve each live function exactly except for its minimum-balance lookup.
DO $$
DECLARE d text;
BEGIN
  SELECT pg_get_functiondef('public.enforce_booking_credit_allowance()'::regprocedure) INTO d;
  IF position(' SELECT min_booking_balance INTO v_buffer FROM public.clubs WHERE id=v_club;' IN d) = 0 THEN
    RAISE EXCEPTION 'Unexpected enforce_booking_credit_allowance definition';
  END IF;
  d := replace(d,
    ' SELECT min_booking_balance INTO v_buffer FROM public.clubs WHERE id=v_club;',
    ' SELECT (public._club_booking_rules((SELECT c FROM public.clubs c WHERE id=v_club), v_member)).min_booking_balance INTO v_buffer;');
  EXECUTE d;

  SELECT pg_get_functiondef('public.member_booking_eligibility(uuid,uuid,numeric)'::regprocedure) INTO d;
  IF position(' SELECT min_booking_balance INTO v_buffer FROM public.clubs WHERE id=_club_id;' IN d) = 0 THEN
    RAISE EXCEPTION 'Unexpected member_booking_eligibility definition';
  END IF;
  d := replace(d,
    ' SELECT min_booking_balance INTO v_buffer FROM public.clubs WHERE id=_club_id;',
    ' SELECT (public._club_booking_rules((SELECT c FROM public.clubs c WHERE id=_club_id), _club_member_id)).min_booking_balance INTO v_buffer;');
  EXECUTE d;

  SELECT pg_get_functiondef('public.mobile_booking_balance_gate(uuid,uuid)'::regprocedure) INTO d;
  IF position('  SELECT min_booking_balance
  INTO v_buffer
  FROM public.clubs
  WHERE id = p_club_id;' IN d) = 0 THEN
    RAISE EXCEPTION 'Unexpected mobile_booking_balance_gate definition';
  END IF;
  d := replace(d,
    '  SELECT min_booking_balance
  INTO v_buffer
  FROM public.clubs
  WHERE id = p_club_id;',
    '  SELECT (public._club_booking_rules((SELECT c FROM public.clubs c WHERE id = p_club_id), p_member_id)).min_booking_balance INTO v_buffer;');
  EXECUTE d;

  SELECT pg_get_functiondef('public.member_outstanding_breakdown(uuid)'::regprocedure) INTO d;
  IF position('  SELECT COALESCE(min_booking_balance,0) INTO v_buffer FROM clubs WHERE id = v_club;' IN d) = 0 THEN
    RAISE EXCEPTION 'Unexpected member_outstanding_breakdown definition';
  END IF;
  d := replace(d,
    '  SELECT COALESCE(min_booking_balance,0) INTO v_buffer FROM clubs WHERE id = v_club;',
    '  SELECT COALESCE((public._club_booking_rules((SELECT c FROM public.clubs c WHERE id=v_club), p_club_member_id)).min_booking_balance,0) INTO v_buffer;');
  EXECUTE d;

  SELECT pg_get_functiondef('public.mobile_member_finance_payload(text,uuid,uuid)'::regprocedure) INTO d;
  IF position('  v_required_buffer := COALESCE(v_club.min_booking_balance, 20);' IN d) = 0 THEN
    RAISE EXCEPTION 'Unexpected mobile_member_finance_payload definition';
  END IF;
  d := replace(d,
    '  v_required_buffer := COALESCE(v_club.min_booking_balance, 20);',
    '  v_club := public._club_booking_rules(v_club, p_member_id);
  v_required_buffer := CASE WHEN COALESCE((public._booking_category_rule(p_member_id)).min_booking_balance_disabled, false) THEN 0 ELSE COALESCE(v_club.min_booking_balance, 20) END;');
  EXECUTE d;
END $$;