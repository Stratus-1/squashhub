ALTER TABLE public.club_booking_category_rules
  ADD COLUMN peak_light_fee_per_hour numeric CHECK (peak_light_fee_per_hour IS NULL OR peak_light_fee_per_hour >= 0),
  ADD COLUMN normal_light_fee_per_hour numeric CHECK (normal_light_fee_per_hour IS NULL OR normal_light_fee_per_hour >= 0);

COMMENT ON COLUMN public.club_booking_category_rules.peak_light_fee_per_hour IS 'Optional peak-hours hourly light fee; NULL follows clubs.light_fee_per_hour.';
COMMENT ON COLUMN public.club_booking_category_rules.normal_light_fee_per_hour IS 'Optional normal-hours hourly light fee; NULL follows clubs.light_fee_per_hour.';

-- The hourly light rate for one booking. The booker's type decides; a manual
-- switch-on may explicitly supply the admin payer's member record instead.
CREATE OR REPLACE FUNCTION public.booking_light_fee_per_hour(_booking_id uuid, _payer_member_id uuid DEFAULT NULL)
 RETURNS numeric
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  b public.bookings;
  c public.clubs;
  r public.club_booking_category_rules;
  v_peak_start time;
  v_peak_end time;
BEGIN
  SELECT * INTO b FROM public.bookings WHERE id = _booking_id;
  IF b.id IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO c FROM public.clubs WHERE id = b.club_id;
  r := public._booking_category_rule(COALESCE(_payer_member_id, b.club_member_id));
  SELECT w.peak_start, w.peak_end INTO v_peak_start, v_peak_end
    FROM public.club_peak_window(c, b.date) w;
  IF v_peak_start IS NOT NULL AND v_peak_end IS NOT NULL
     AND b.start_time >= v_peak_start AND b.start_time < v_peak_end THEN
    RETURN GREATEST(0, COALESCE(r.peak_light_fee_per_hour, c.light_fee_per_hour, 0));
  END IF;
  RETURN GREATEST(0, COALESCE(r.normal_light_fee_per_hour, c.light_fee_per_hour, 0));
END $$;
REVOKE ALL ON FUNCTION public.booking_light_fee_per_hour(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.booking_light_fee_per_hour(uuid, uuid) TO service_role;

-- What the booking screen needs for one member: the rules that apply to him.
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
    'peak_light_fee_per_hour', GREATEST(0, COALESCE(r.peak_light_fee_per_hour, c.light_fee_per_hour, 0)),
    'normal_light_fee_per_hour', GREATEST(0, COALESCE(r.normal_light_fee_per_hour, c.light_fee_per_hour, 0)));
END $$;
REVOKE ALL ON FUNCTION public.booking_rules_for_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.booking_rules_for_member(uuid) TO authenticated;