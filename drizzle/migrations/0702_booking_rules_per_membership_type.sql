
-- Booking rules per membership type. NULL = follow the club standard saved on public.clubs.
CREATE TABLE public.club_booking_category_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  fee_category_id uuid NOT NULL REFERENCES public.member_fee_categories(id) ON DELETE CASCADE,
  book_allowed boolean,
  peak_allowed boolean,
  max_per_day integer CHECK (max_per_day IS NULL OR max_per_day BETWEEN 1 AND 20),
  max_peak_per_day integer CHECK (max_peak_per_day IS NULL OR max_peak_per_day BETWEEN 1 AND 20),
  peak_limit_off_same_day boolean,
  advance_days integer CHECK (advance_days IS NULL OR advance_days BETWEEN 1 AND 60),
  back_to_back_blocked boolean,
  late_cancel_mode text CHECK (late_cancel_mode IS NULL OR late_cancel_mode IN ('allowed','penalty','not_allowed')),
  late_cancel_penalty numeric CHECK (late_cancel_penalty IS NULL OR late_cancel_penalty >= 0),
  no_show_penalty numeric CHECK (no_show_penalty IS NULL OR no_show_penalty >= 0),
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (fee_category_id)
);
CREATE INDEX club_booking_category_rules_club_idx ON public.club_booking_category_rules (club_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.club_booking_category_rules TO authenticated;
GRANT ALL ON public.club_booking_category_rules TO service_role;
ALTER TABLE public.club_booking_category_rules ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Club members read booking rules per membership type" ON public.club_booking_category_rules
  FOR SELECT TO authenticated
  USING ((select public.is_club_member((select auth.uid()), club_id)) OR (select public.has_role((select auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Courts managers add booking rules per membership type" ON public.club_booking_category_rules
  FOR INSERT TO authenticated
  WITH CHECK (public.is_club_admin_or_permitted((select auth.uid()), club_id, 'courts') OR (select public.has_role((select auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Courts managers change booking rules per membership type" ON public.club_booking_category_rules
  FOR UPDATE TO authenticated
  USING (public.is_club_admin_or_permitted((select auth.uid()), club_id, 'courts') OR (select public.has_role((select auth.uid()), 'admin'::public.app_role)))
  WITH CHECK (public.is_club_admin_or_permitted((select auth.uid()), club_id, 'courts') OR (select public.has_role((select auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Courts managers remove booking rules per membership type" ON public.club_booking_category_rules
  FOR DELETE TO authenticated
  USING (public.is_club_admin_or_permitted((select auth.uid()), club_id, 'courts') OR (select public.has_role((select auth.uid()), 'admin'::public.app_role)));

CREATE OR REPLACE FUNCTION public._booking_category_rules_guard() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.member_fee_categories f WHERE f.id = NEW.fee_category_id AND f.club_id = NEW.club_id) THEN
    RAISE EXCEPTION 'This membership type belongs to another club';
  END IF;
  NEW.updated_at := now();
  NEW.updated_by := COALESCE(auth.uid(), NEW.updated_by);
  RETURN NEW;
END $$;
CREATE TRIGGER trg_booking_category_rules_guard BEFORE INSERT OR UPDATE ON public.club_booking_category_rules
  FOR EACH ROW EXECUTE FUNCTION public._booking_category_rules_guard();

-- The member's membership-type rule row; nothing for clubs that book through GoBook.
CREATE OR REPLACE FUNCTION public._booking_category_rule(_member uuid)
 RETURNS public.club_booking_category_rules
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT r.* FROM public.club_members m
    JOIN public.clubs c ON c.id = m.club_id
    JOIN public.club_booking_category_rules r ON r.fee_category_id = m.fee_category_id AND r.club_id = m.club_id
   WHERE m.id = _member
     AND COALESCE(NULLIF(c.external_booking_provider, 'none'), CASE WHEN c.uses_gobook THEN 'gobook' END) IS DISTINCT FROM 'gobook';
$$;

-- The club row as it applies to one member: the club standard with his membership type's changes on top.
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
  IF r.late_cancel_mode = 'allowed' THEN c.peak_cancel_restrict_enabled := false;
  ELSIF r.late_cancel_mode = 'penalty' THEN c.peak_cancel_restrict_enabled := true; c.peak_late_cancel_allowed := true;
  ELSIF r.late_cancel_mode = 'not_allowed' THEN c.peak_cancel_restrict_enabled := true; c.peak_late_cancel_allowed := false;
  END IF;
  RETURN c;
END $$;
REVOKE ALL ON FUNCTION public._booking_category_rule(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._club_booking_rules(public.clubs, uuid) FROM PUBLIC, anon, authenticated;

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
    'block_back_to_back_bookings', COALESCE(c.block_back_to_back_bookings, false));
END $$;
REVOKE ALL ON FUNCTION public.booking_rules_for_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.booking_rules_for_member(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.enforce_peak_booking_cap()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_club public.clubs%ROWTYPE; v_peak_start time; v_peak_end time; v_max int; v_count int;
  v_member_ids uuid[] := ARRAY[]::uuid[]; v_user_ids uuid[] := ARRAY[]::uuid[]; v_mid uuid;
  v_rule public.club_booking_category_rules; v_in_peak boolean := false; v_actor uuid;
BEGIN
  IF NEW.status IS NOT NULL AND NEW.status <> 'active' THEN RETURN NEW; END IF;
  IF COALESCE(NEW.source, '') IN ('club_event', 'gobook')
     OR (NEW.guest_name IS NOT NULL AND (NEW.guest_name ~* '\mleague\M' OR NEW.guest_name ~* '\mround\s*\d' OR NEW.guest_name LIKE '% — %')) THEN
    RETURN NEW;
  END IF;
  IF NEW.club_id IS NULL OR NEW.date IS NULL OR NEW.start_time IS NULL OR NEW.end_time IS NULL THEN RETURN NEW; END IF;
  SELECT * INTO v_club FROM public.clubs WHERE id = NEW.club_id;
  IF NOT FOUND THEN RETURN NEW; END IF;
  -- Rules per membership type: the booking member's type decides, an opponent's type never blocks.
  v_club := public._club_booking_rules(v_club, NEW.club_member_id);
  SELECT w.peak_start, w.peak_end INTO v_peak_start, v_peak_end FROM public.club_peak_window(v_club, NEW.date) w;
  v_in_peak := v_peak_start IS NOT NULL AND v_peak_end IS NOT NULL AND NEW.start_time < v_peak_end AND NEW.end_time > v_peak_start;
  IF NEW.club_member_id IS NOT NULL AND NEW.external_id IS NULL
     AND COALESCE(NEW.source, 'squashhub') = 'squashhub'
     AND COALESCE(NEW.booking_type, 'match') NOT IN ('ops', 'league', 'event')
     AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'active' OR NEW.date IS DISTINCT FROM OLD.date
          OR NEW.start_time IS DISTINCT FROM OLD.start_time OR NEW.end_time IS DISTINCT FROM OLD.end_time
          OR NEW.club_member_id IS DISTINCT FROM OLD.club_member_id) THEN
    v_rule := public._booking_category_rule(NEW.club_member_id);
    IF v_rule.id IS NOT NULL AND ((v_in_peak AND v_rule.peak_allowed = false) OR (NOT v_in_peak AND v_rule.book_allowed = false)) THEN
      v_actor := public._booking_rule_user(NEW.booked_by_member_id, NEW.club_member_id);
      IF NOT (v_actor IS NOT NULL AND COALESCE(public.is_club_admin_or_permitted(v_actor, NEW.club_id, 'bookings_unlimited'), false)) THEN
        IF v_in_peak THEN
          RAISE EXCEPTION 'Your membership type can''t book a court in peak time. Please choose a time outside peak hours, or ask a member who may book in peak time to book the game.' USING ERRCODE = 'check_violation';
        ELSE
          RAISE EXCEPTION 'Your membership type can''t book a court outside peak time.' USING ERRCODE = 'check_violation';
        END IF;
      END IF;
    END IF;
  END IF;
  IF v_peak_start IS NULL OR v_peak_end IS NULL THEN RETURN NEW; END IF;
  v_max := GREATEST(1, COALESCE(v_club.max_peak_bookings_per_day, 1));
  IF NOT (NEW.start_time < v_peak_end AND NEW.end_time > v_peak_start) THEN RETURN NEW; END IF;
  IF COALESCE(v_club.peak_limit_off_same_day, false) AND NEW.date = (now() AT TIME ZONE 'Africa/Johannesburg')::date THEN RETURN NEW; END IF;

  IF NEW.club_member_id IS NOT NULL THEN v_member_ids := v_member_ids || NEW.club_member_id; END IF;
  IF NEW.opponent_member_id IS NOT NULL THEN v_member_ids := v_member_ids || NEW.opponent_member_id; END IF;
  IF NEW.user_id IS NOT NULL THEN v_user_ids := v_user_ids || NEW.user_id; END IF;
  IF NEW.opponent_id IS NOT NULL THEN v_user_ids := v_user_ids || NEW.opponent_id; END IF;

  FOREACH v_mid IN ARRAY v_member_ids LOOP
    SELECT count(*) INTO v_count FROM public.bookings b
    WHERE b.club_id = NEW.club_id AND b.date = NEW.date AND b.id <> NEW.id
      AND (b.status IS NULL OR b.status = 'active')
      AND COALESCE(b.source, '') NOT IN ('club_event', 'gobook')
      AND (b.guest_name IS NULL OR (b.guest_name !~* '\mleague\M' AND b.guest_name !~* '\mround\s*\d' AND b.guest_name NOT LIKE '% — %'))
      AND b.start_time < v_peak_end AND b.end_time > v_peak_start
      AND (b.club_member_id = v_mid OR b.opponent_member_id = v_mid);
    IF v_count >= v_max THEN
      RAISE EXCEPTION 'Peak-hour booking limit reached (max % per day) for one of the players.', v_max USING ERRCODE = 'check_violation';
    END IF;
  END LOOP;

  IF array_length(v_user_ids, 1) IS NOT NULL THEN
    FOR v_mid IN SELECT unnest(v_user_ids) LOOP
      SELECT count(*) INTO v_count FROM public.bookings b
      WHERE b.club_id = NEW.club_id AND b.date = NEW.date AND b.id <> NEW.id
        AND (b.status IS NULL OR b.status = 'active')
        AND COALESCE(b.source, '') NOT IN ('club_event', 'gobook')
        AND (b.guest_name IS NULL OR (b.guest_name !~* '\mleague\M' AND b.guest_name !~* '\mround\s*\d' AND b.guest_name NOT LIKE '% — %'))
        AND b.start_time < v_peak_end AND b.end_time > v_peak_start
        AND (b.user_id = v_mid OR b.opponent_id = v_mid);
      IF v_count >= v_max THEN
        RAISE EXCEPTION 'Peak-hour booking limit reached (max % per day) for one of the players.', v_max USING ERRCODE = 'check_violation';
      END IF;
    END LOOP;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_no_back_to_back_booking()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_club public.clubs%ROWTYPE;
  v_peak_start time; v_peak_end time; v_peak boolean := false;
  v_actor uuid := public._booking_rule_user(NEW.booked_by_member_id, NEW.club_member_id);
  v_ids uuid[];
  v_name text;
BEGIN
  IF NEW.status IS DISTINCT FROM 'active'
     OR COALESCE(NEW.source, 'squashhub') <> 'squashhub'
     OR NEW.external_id IS NOT NULL
     OR COALESCE(NEW.booking_type, 'match') IN ('ops', 'league')
     OR (NEW.guest_name IS NOT NULL AND (NEW.guest_name ~* '\mleague\M' OR NEW.guest_name ~* '\mround\s*\d')) THEN
    RETURN NEW;
  END IF;
  IF NEW.club_id IS NULL OR NEW.date IS NULL OR NEW.start_time IS NULL OR NEW.end_time IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = 'active'
     AND NEW.date = OLD.date AND NEW.start_time = OLD.start_time AND NEW.end_time = OLD.end_time
     AND NEW.club_member_id IS NOT DISTINCT FROM OLD.club_member_id
     AND NEW.opponent_member_id IS NOT DISTINCT FROM OLD.opponent_member_id THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_club FROM public.clubs WHERE id = NEW.club_id;
  IF NOT FOUND THEN RETURN NEW; END IF;
  v_club := public._club_booking_rules(v_club, NEW.club_member_id);
  IF NOT COALESCE(v_club.block_back_to_back_bookings, false) THEN RETURN NEW; END IF;

  -- Same exemptions as the booking screen: admins / "unlimited bookings",
  -- and "unlimited off-peak" for slots outside peak hours.
  IF v_actor IS NOT NULL THEN
    IF COALESCE(public.is_club_admin_or_permitted(v_actor, NEW.club_id, 'bookings_unlimited'), false) THEN RETURN NEW; END IF;
    SELECT w.peak_start, w.peak_end INTO v_peak_start, v_peak_end FROM public.club_peak_window(v_club, NEW.date) w;
    v_peak := v_peak_start IS NOT NULL AND v_peak_end IS NOT NULL
              AND NEW.start_time < v_peak_end AND NEW.end_time > v_peak_start;
    IF NOT v_peak AND COALESCE(public.is_club_admin_or_permitted(v_actor, NEW.club_id, 'bookings_unlimited_non_peak'), false) THEN
      RETURN NEW;
    END IF;
  END IF;

  v_ids := array_remove(ARRAY[NEW.club_member_id, NEW.opponent_member_id], NULL);
  IF array_length(v_ids, 1) IS NULL THEN RETURN NEW; END IF;

  SELECT cm.name INTO v_name
  FROM public.bookings b
  JOIN public.club_members cm ON cm.id = ANY(v_ids) AND cm.id IN (b.club_member_id, b.opponent_member_id)
  WHERE b.id <> NEW.id AND b.club_id = NEW.club_id AND b.date = NEW.date
    AND b.status = 'active'
    AND COALESCE(b.source, 'squashhub') = 'squashhub'
    AND b.external_id IS NULL
    AND COALESCE(b.booking_type, 'match') NOT IN ('ops', 'league')
    AND (b.guest_name IS NULL OR (b.guest_name !~* '\mleague\M' AND b.guest_name !~* '\mround\s*\d'))
    AND (b.end_time = NEW.start_time OR b.start_time = NEW.end_time)
  LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'Back-to-back slots aren''t allowed — % already has a booking directly before or after this slot.', COALESCE(v_name, 'a player')
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.mobile_booking_assert_ready(p_sync_secret text, p_club_id uuid, p_member_id uuid, p_court_id integer, p_date date, p_start_time time without time zone, p_duration_minutes integer, p_opponent_member_id uuid DEFAULT NULL::uuid, p_ignore_booking_id uuid DEFAULT NULL::uuid, p_guest_name text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_member public.club_members%ROWTYPE;
  v_opponent public.club_members%ROWTYPE;
  v_club public.clubs%ROWTYPE;
  v_court public.courts%ROWTYPE;
  v_end_time time;
  v_member_status text;
  v_member_role text;
  v_is_access_suspended boolean;
  v_opponent_is_access_suspended boolean;
  v_booking_suspension_enabled boolean;
  v_booking_suspension_blocks jsonb;
  v_balance jsonb;
  v_guest_name text;
  v_daily_count integer;
  v_max_daily integer;
  v_peak_window record;
  v_peak_count integer;
  v_slot_minutes integer;
  v_open_minutes integer;
  v_peak_slot boolean;
  v_limits_bypassed boolean;
BEGIN
  IF NOT public.mobile_internal_secret_ok(p_sync_secret) THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_member FROM public.club_members WHERE id = p_member_id AND club_id = p_club_id LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Member does not belong to selected club' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_club FROM public.clubs WHERE id = p_club_id LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Club not found' USING ERRCODE = 'P0002'; END IF;
  v_club := public._club_booking_rules(v_club, p_member_id);
  SELECT * INTO v_court FROM public.courts WHERE id = p_court_id AND club_id = p_club_id AND COALESCE(is_external, false) = false LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Court does not belong to the selected club' USING ERRCODE = '42501'; END IF;

  IF p_ignore_booking_id IS NULL AND public.club_booking_maintenance(p_club_id) IS NOT NULL THEN
    RAISE EXCEPTION 'New bookings temporarily unavailable: %', public.club_booking_maintenance(p_club_id) USING ERRCODE='P0001';
  END IF;
  v_slot_minutes := COALESCE(v_club.booking_slot_minutes, 30);
  IF v_slot_minutes NOT IN (30, 40, 45, 60) OR p_duration_minutes <> v_slot_minutes THEN
    RAISE EXCEPTION 'This club books in % minute slots', v_slot_minutes USING ERRCODE = '22023';
  END IF;
  v_open_minutes := extract(hour FROM COALESCE(v_club.booking_open_time, time '05:00'))::integer * 60
    + extract(minute FROM COALESCE(v_club.booking_open_time, time '05:00'))::integer;
  IF ((extract(hour FROM p_start_time)::integer * 60 + extract(minute FROM p_start_time)::integer - v_open_minutes) % v_slot_minutes) <> 0 THEN
    RAISE EXCEPTION 'Choose a time on this club''s % minute booking grid', v_slot_minutes USING ERRCODE = '22023';
  END IF;
  IF p_duration_minutes NOT IN (30, 40, 45, 60) THEN RAISE EXCEPTION 'Invalid booking duration' USING ERRCODE = '22023'; END IF;

  v_end_time := (p_start_time + (p_duration_minutes::text || ' minutes')::interval)::time;
  IF p_date < (now() AT TIME ZONE 'Africa/Johannesburg')::date THEN RAISE EXCEPTION 'Cannot book a past date' USING ERRCODE = '22023'; END IF;
  IF p_date = (now() AT TIME ZONE 'Africa/Johannesburg')::date AND p_start_time <= (now() AT TIME ZONE 'Africa/Johannesburg')::time THEN
    RAISE EXCEPTION 'Cannot book a past time' USING ERRCODE = '22023';
  END IF;
  IF p_start_time < COALESCE(v_club.booking_open_time, time '05:00') OR v_end_time > COALESCE(v_club.booking_last_slot_time, time '22:00') + (v_slot_minutes::text || ' minutes')::interval THEN
    RAISE EXCEPTION 'This slot is outside the club booking hours' USING ERRCODE = '22023';
  END IF;

  v_member_status := lower(COALESCE(v_member.status::text, ''));
  v_member_role := lower(COALESCE(v_member.role::text, ''));
  v_booking_suspension_enabled := COALESCE((v_club.suspension_rules->>'enabled')::boolean, false);
  v_booking_suspension_blocks := COALESCE(v_club.suspension_rules->'blocks', '[]'::jsonb);
  v_is_access_suspended := v_member_status IN ('suspended', 'resigned')
    OR (COALESCE(v_member.suspension_manual, false)
      AND lower(COALESCE(v_member.suspension_status::text, '')) IN ('suspended','manual_hold'))
    OR (v_booking_suspension_enabled AND v_booking_suspension_blocks ? 'bookings'
      AND lower(COALESCE(v_member.suspension_status::text, '')) = 'suspended');
  IF v_is_access_suspended OR v_member_status IN ('cancelled','inactive','suspended','rejected','archived','resigned')
    OR (v_member_role = 'visitor' AND NOT COALESCE(v_club.visitors_can_book, false)) THEN
    RAISE EXCEPTION 'This member cannot book courts at the selected club' USING ERRCODE = '42501';
  END IF;

  v_guest_name := NULLIF(left(btrim(COALESCE(p_guest_name, (SELECT b.guest_name FROM public.bookings b WHERE b.id = p_ignore_booking_id))), 80), '');
  IF p_opponent_member_id IS NOT NULL THEN
    IF p_opponent_member_id = p_member_id THEN RAISE EXCEPTION 'Choose a different opponent' USING ERRCODE = '22023'; END IF;
    SELECT * INTO v_opponent FROM public.club_members WHERE id = p_opponent_member_id AND club_id = p_club_id LIMIT 1;
    IF NOT FOUND THEN RAISE EXCEPTION 'Opponent does not belong to the selected club' USING ERRCODE = '42501'; END IF;
    IF lower(COALESCE(v_opponent.status::text, '')) IN ('cancelled','inactive','suspended','rejected','archived','resigned') THEN
      RAISE EXCEPTION 'Opponent cannot be added to bookings' USING ERRCODE = '42501';
    END IF;
    v_opponent_is_access_suspended := lower(COALESCE(v_opponent.status::text,'')) IN ('suspended','resigned')
      OR (COALESCE(v_opponent.suspension_manual,false)
        AND lower(COALESCE(v_opponent.suspension_status::text,'')) IN ('suspended','manual_hold'))
      OR (v_booking_suspension_enabled AND v_booking_suspension_blocks ? 'bookings'
        AND lower(COALESCE(v_opponent.suspension_status::text,'')) = 'suspended');
    IF v_opponent_is_access_suspended THEN
      RAISE EXCEPTION 'Opponent cannot be added to bookings' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF (COALESCE(v_club.require_visitor_for_member_booking, false) OR NOT COALESCE(v_club.allow_solo_bookings, true))
    AND p_opponent_member_id IS NULL AND v_guest_name IS NULL THEN
    RAISE EXCEPTION 'Choose a club member or enter the visitor''s name; this club does not allow solo bookings' USING ERRCODE = '23514';
  END IF;
  IF NULLIF(btrim(COALESCE(p_guest_name, '')), '') IS NOT NULL AND v_member_role = 'visitor' THEN
    RAISE EXCEPTION 'A visitor account cannot name another visitor on this booking' USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.bookings b WHERE b.club_id = p_club_id AND b.court_id = p_court_id AND b.date = p_date
      AND COALESCE(b.status, 'active') = 'active' AND (p_ignore_booking_id IS NULL OR b.id <> p_ignore_booking_id)
      AND b.start_time < v_end_time AND b.end_time > p_start_time
  ) THEN RAISE EXCEPTION 'This slot is already booked' USING ERRCODE = '23P01'; END IF;

  IF NOT COALESCE(v_club.allow_simultaneous_court_bookings,false) AND EXISTS (SELECT 1 FROM public.bookings b WHERE b.club_id=p_club_id AND b.date=p_date AND COALESCE(b.status,'active')='active'
    AND (p_ignore_booking_id IS NULL OR b.id <> p_ignore_booking_id) AND b.start_time < v_end_time AND b.end_time > p_start_time
    AND (b.club_member_id=p_member_id OR b.opponent_member_id=p_member_id)) THEN
    RAISE EXCEPTION 'You already have a booking that overlaps this time' USING ERRCODE = '23P01';
  END IF;
  IF p_opponent_member_id IS NOT NULL AND NOT COALESCE(v_club.allow_simultaneous_court_bookings,false) AND EXISTS (SELECT 1 FROM public.bookings b WHERE b.club_id=p_club_id AND b.date=p_date AND COALESCE(b.status,'active')='active'
    AND (p_ignore_booking_id IS NULL OR b.id <> p_ignore_booking_id) AND b.start_time < v_end_time AND b.end_time > p_start_time
    AND (b.club_member_id=p_opponent_member_id OR b.opponent_member_id=p_opponent_member_id)) THEN
    RAISE EXCEPTION 'Opponent already has a booking that overlaps this time' USING ERRCODE = '23P01';
  END IF;

  -- Web isPeakSlot uses the requested start, inclusive start/exclusive end.
  SELECT * INTO v_peak_window FROM public.club_peak_window(v_club,p_date);
  v_peak_slot := COALESCE(p_start_time >= v_peak_window.peak_start AND p_start_time < v_peak_window.peak_end, false);
  -- Resolve only the booking member's server-owned identity, never the opponent's privilege.
  v_limits_bypassed := v_member.user_id IS NOT NULL AND (
    COALESCE(public.is_club_admin_or_permitted(v_member.user_id, p_club_id, 'bookings_unlimited'), false)
    OR (NOT v_peak_slot AND COALESCE(public.is_club_admin_or_permitted(v_member.user_id, p_club_id, 'bookings_unlimited_non_peak'), false))
  );
  -- Like the web, the booking actor's bypass covers both players' cap checks only.
  IF NOT v_limits_bypassed THEN
  v_max_daily := GREATEST(1, COALESCE(v_club.max_bookings_per_day, 4));
  SELECT count(*) INTO v_daily_count FROM public.bookings b
  WHERE b.club_id = p_club_id AND b.date = p_date AND COALESCE(b.status, 'active') = 'active'
    AND COALESCE(b.source, '') NOT IN ('club_event','gobook')
    AND (b.guest_name IS NULL OR (b.guest_name !~* '\mleague\M' AND b.guest_name !~* '\mround\s*\d' AND b.guest_name NOT LIKE '% — %'))
    AND (p_ignore_booking_id IS NULL OR b.id <> p_ignore_booking_id)
    AND (b.club_member_id = p_member_id OR b.opponent_member_id = p_member_id);
  IF v_daily_count >= v_max_daily THEN RAISE EXCEPTION 'Daily booking limit reached (max % per day)', v_max_daily USING ERRCODE = '23514'; END IF;
  IF p_opponent_member_id IS NOT NULL THEN
    SELECT count(*) INTO v_daily_count FROM public.bookings b
    WHERE b.club_id = p_club_id AND b.date = p_date AND COALESCE(b.status, 'active') = 'active'
      AND COALESCE(b.source, '') NOT IN ('club_event','gobook')
      AND (b.guest_name IS NULL OR (b.guest_name !~* '\mleague\M' AND b.guest_name !~* '\mround\s*\d' AND b.guest_name NOT LIKE '% — %'))
      AND (p_ignore_booking_id IS NULL OR b.id <> p_ignore_booking_id)
      AND (b.club_member_id = p_opponent_member_id OR b.opponent_member_id = p_opponent_member_id);
    IF v_daily_count >= v_max_daily THEN RAISE EXCEPTION 'Opponent has reached the daily booking limit (max % per day)', v_max_daily USING ERRCODE = '23514'; END IF;
  END IF;

  SELECT * INTO v_peak_window FROM public.club_peak_window(v_club,p_date);
  IF v_club.max_peak_bookings_per_day IS NOT NULL AND v_peak_slot AND NOT (COALESCE(v_club.peak_limit_off_same_day, false) AND p_date = (now() AT TIME ZONE 'Africa/Johannesburg')::date) THEN
    SELECT count(*) INTO v_peak_count FROM public.bookings b WHERE b.club_id=p_club_id AND b.date=p_date AND COALESCE(b.status,'active')='active'
      AND COALESCE(b.source,'') NOT IN ('club_event','gobook') AND (b.guest_name IS NULL OR (b.guest_name !~* '\mleague\M' AND b.guest_name !~* '\mround\s*\d' AND b.guest_name NOT LIKE '% — %'))
      AND (b.club_member_id=p_member_id OR b.opponent_member_id=p_member_id) AND b.start_time < v_peak_window.peak_end AND b.end_time > v_peak_window.peak_start
      AND (p_ignore_booking_id IS NULL OR b.id <> p_ignore_booking_id);
    IF v_peak_count >= v_club.max_peak_bookings_per_day THEN RAISE EXCEPTION 'Peak booking limit reached (max % per day)', v_club.max_peak_bookings_per_day USING ERRCODE='23514'; END IF;
  END IF;

  IF COALESCE(v_club.block_back_to_back_bookings, false) THEN
    IF EXISTS (SELECT 1 FROM public.bookings b WHERE b.club_id=p_club_id AND b.date=p_date AND COALESCE(b.status,'active')='active'
      AND (p_ignore_booking_id IS NULL OR b.id <> p_ignore_booking_id)
      AND (b.club_member_id=p_member_id OR b.opponent_member_id=p_member_id)
      AND (b.end_time=p_start_time OR b.start_time=v_end_time)) THEN
      RAISE EXCEPTION 'Back-to-back bookings are not allowed' USING ERRCODE = '23514';
    END IF;
    IF p_opponent_member_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.bookings b WHERE b.club_id=p_club_id AND b.date=p_date AND COALESCE(b.status,'active')='active'
      AND (p_ignore_booking_id IS NULL OR b.id <> p_ignore_booking_id)
      AND (b.club_member_id=p_opponent_member_id OR b.opponent_member_id=p_opponent_member_id)
      AND (b.end_time=p_start_time OR b.start_time=v_end_time)) THEN
      RAISE EXCEPTION 'Opponent has a booking directly before or after this slot' USING ERRCODE = '23514';
    END IF;
  END IF;

  END IF; -- cap bypass ends before the existing minimum-balance gate

  v_balance := public.mobile_booking_balance_gate(p_club_id, p_member_id);
  IF NOT COALESCE((v_balance->>'allowed')::boolean, true) THEN
    RAISE EXCEPTION 'Account balance is below the minimum required to book. Shortfall: %', COALESCE(v_balance->>'shortfall', '0') USING ERRCODE = '23514';
  END IF;

  RETURN jsonb_build_object('memberUserId', v_member.user_id,
    'opponentUserId', CASE WHEN p_opponent_member_id IS NULL THEN NULL ELSE v_opponent.user_id END,
    'endTime', v_end_time, 'balance', v_balance);
END;
$function$;

CREATE OR REPLACE FUNCTION public.mobile_booking_availability(p_sync_secret text, p_club_id uuid, p_member_id uuid, p_date date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_club public.clubs%ROWTYPE; v_member public.club_members%ROWTYPE; v_window record;
  v_step integer; v_open time; v_last time; v_start time; v_end time; v_dow integer; v_max integer;
  v_member_count integer; v_peak_count integer; v_adjacent boolean; v_slots jsonb; v_courts jsonb;
  v_now date := (now() AT TIME ZONE 'Africa/Johannesburg')::date;
  v_unlimited boolean;
  v_unlimited_non_peak boolean;
BEGIN
  IF NOT public.mobile_internal_secret_ok(p_sync_secret) THEN RAISE EXCEPTION 'Unauthorized' USING ERRCODE='42501'; END IF;
  SELECT * INTO v_member FROM public.club_members WHERE id=p_member_id AND club_id=p_club_id LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Member does not belong to selected club' USING ERRCODE='42501'; END IF;
  SELECT * INTO v_club FROM public.clubs WHERE id=p_club_id LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Club not found' USING ERRCODE='P0002'; END IF;
  v_club := public._club_booking_rules(v_club, p_member_id);
  v_step := COALESCE(v_club.booking_slot_minutes,30); v_open := COALESCE(v_club.booking_open_time,time '05:00'); v_last := COALESCE(v_club.booking_last_slot_time,time '22:00');
  SELECT * INTO v_window FROM public.club_peak_window(v_club,p_date);
  v_dow := extract(dow FROM p_date)::integer;
  v_unlimited := v_member.user_id IS NOT NULL AND COALESCE(public.is_club_admin_or_permitted(v_member.user_id, p_club_id, 'bookings_unlimited'), false);
  v_unlimited_non_peak := v_member.user_id IS NOT NULL AND COALESCE(public.is_club_admin_or_permitted(v_member.user_id, p_club_id, 'bookings_unlimited_non_peak'), false);
  SELECT COALESCE(jsonb_agg(jsonb_build_object('courtId', c.id, 'slots', slots.slot_rows) ORDER BY c.id),'[]'::jsonb)
  INTO v_courts
  FROM public.courts c
  CROSS JOIN LATERAL (
    SELECT COALESCE(jsonb_agg(jsonb_build_object('startTime', to_char(g.t,'HH24:MI'), 'available', status.open, 'reason', status.reason) ORDER BY g.t),'[]'::jsonb) AS slot_rows
    FROM (
      SELECT slot.t AS t,
        NOT EXISTS (SELECT 1 FROM public.bookings b WHERE b.club_id=p_club_id AND b.court_id=c.id AND b.date=p_date AND COALESCE(b.status,'active')='active' AND b.start_time < slot.t + make_interval(mins => v_step) AND b.end_time > slot.t) AS court_open,
        CASE WHEN p_date < v_now OR (p_date=v_now AND slot.t <= (now() AT TIME ZONE 'Africa/Johannesburg')::time) THEN false
          WHEN slot.t < v_open OR slot.t > v_last OR slot.t + make_interval(mins => v_step) > v_last + make_interval(mins => v_step) THEN false
          ELSE true END AS time_open,
        COALESCE(slot.t >= v_window.peak_start AND slot.t < v_window.peak_end, false) AS peak_slot,
        (SELECT count(*) FROM public.bookings b WHERE b.club_id=p_club_id AND b.date=p_date AND COALESCE(b.status,'active')='active'
          AND COALESCE(b.source,'') NOT IN ('club_event','gobook') AND (b.guest_name IS NULL OR (b.guest_name !~* '\mleague\M' AND b.guest_name !~* '\mround\s*\d' AND b.guest_name NOT LIKE '% — %'))
          AND (b.club_member_id=p_member_id OR b.opponent_member_id=p_member_id)) AS daily_count,
        (SELECT count(*) FROM public.bookings b WHERE b.club_id=p_club_id AND b.date=p_date AND COALESCE(b.status,'active')='active'
          AND COALESCE(b.source,'') NOT IN ('club_event','gobook') AND (b.guest_name IS NULL OR (b.guest_name !~* '\mleague\M' AND b.guest_name !~* '\mround\s*\d' AND b.guest_name NOT LIKE '% — %'))
          AND (b.club_member_id=p_member_id OR b.opponent_member_id=p_member_id) AND b.start_time < v_window.peak_end AND b.end_time > v_window.peak_start) AS peak_count,
        EXISTS (SELECT 1 FROM public.bookings b WHERE b.club_id=p_club_id AND b.date=p_date AND COALESCE(b.status,'active')='active'
          AND (b.club_member_id=p_member_id OR b.opponent_member_id=p_member_id) AND (b.end_time=slot.t OR b.start_time=slot.t+make_interval(mins => v_step)) ) AS adjacent
      FROM generate_series(0, GREATEST(0, floor(extract(epoch FROM (v_last - v_open)) / 60 / v_step)::integer)) s(n)
      CROSS JOIN LATERAL (SELECT v_open + make_interval(mins => s.n * v_step) AS t) slot
    ) g
    CROSS JOIN LATERAL (SELECT v_unlimited OR (v_unlimited_non_peak AND NOT g.peak_slot) AS limits_bypassed) permission
    CROSS JOIN LATERAL (SELECT CASE WHEN public.club_booking_maintenance(p_club_id) IS NOT NULL THEN 'New bookings temporarily unavailable: ' || public.club_booking_maintenance(p_club_id) WHEN NOT g.court_open THEN 'Court already booked' WHEN NOT g.time_open THEN 'Outside booking hours'
      WHEN NOT v_unlimited AND g.peak_slot AND (public._booking_category_rule(p_member_id)).peak_allowed = false THEN 'Your membership type cannot book in peak time'
      WHEN NOT v_unlimited AND NOT g.peak_slot AND (public._booking_category_rule(p_member_id)).book_allowed = false THEN 'Your membership type cannot book outside peak time'
      WHEN NOT permission.limits_bypassed AND v_club.max_bookings_per_day IS NOT NULL AND g.daily_count >= v_club.max_bookings_per_day THEN 'Daily limit reached'
      WHEN NOT permission.limits_bypassed AND g.peak_slot AND v_club.max_peak_bookings_per_day IS NOT NULL AND NOT (COALESCE(v_club.peak_limit_off_same_day, false) AND p_date = (now() AT TIME ZONE 'Africa/Johannesburg')::date) AND g.peak_count >= v_club.max_peak_bookings_per_day THEN 'Peak limit reached'
      WHEN NOT permission.limits_bypassed AND COALESCE(v_club.block_back_to_back_bookings,false) AND g.adjacent THEN 'Back-to-back bookings are not allowed' ELSE NULL END AS reason) r
    CROSS JOIN LATERAL (SELECT (g.court_open AND g.time_open AND r.reason IS NULL) AS open, r.reason) status
  ) slots
  WHERE c.club_id=p_club_id AND COALESCE(c.is_external,false)=false;
  RETURN jsonb_build_object('date',p_date,'policy',jsonb_build_object('slotMinutes',v_step,'openingTime',v_open,'lastSlotTime',v_last,
    'peakWindow',CASE WHEN v_window.peak_start IS NULL THEN NULL ELSE jsonb_build_object('start',v_window.peak_start,'end',v_window.peak_end) END,
    'maxBookingsPerDay',v_club.max_bookings_per_day,'maxPeakBookingsPerDay',v_club.max_peak_bookings_per_day,'peakLimitOffSameDay',COALESCE(v_club.peak_limit_off_same_day, false),
    'allowSimultaneousCourtBookings',COALESCE(v_club.allow_simultaneous_court_bookings,false),'blockBackToBack',COALESCE(v_club.block_back_to_back_bookings,false),'allowSolo',COALESCE(v_club.allow_solo_bookings,true),
    'requireSecondPlayer',COALESCE(v_club.require_visitor_for_member_booking,false) OR NOT COALESCE(v_club.allow_solo_bookings,true),
    'visitorFee',COALESCE(v_club.visitor_booking_fee,0),'visitorFeeCurrency',COALESCE(v_club.currency_symbol,'R')),'courts',v_courts);
END;
$function$;

CREATE OR REPLACE FUNCTION public.mobile_player_club_context(p_sync_secret text, p_club_id uuid, p_member_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_club public.clubs%ROWTYPE;
BEGIN
  IF NOT public.mobile_internal_secret_ok(p_sync_secret) THEN RAISE EXCEPTION 'Unauthorized' USING ERRCODE='42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.club_members WHERE id=p_member_id AND club_id=p_club_id) THEN RAISE EXCEPTION 'Member does not belong to selected club' USING ERRCODE='42501'; END IF;
  SELECT * INTO v_club FROM public.clubs WHERE id=p_club_id LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Club not found' USING ERRCODE='P0002'; END IF;
  v_club := public._club_booking_rules(v_club, p_member_id);
  RETURN jsonb_build_object(
    'club', jsonb_build_object('id',v_club.id,'name',v_club.name,'logo_url',v_club.logo_url,'subdomain',v_club.subdomain,
      'tenant_type',v_club.tenant_type,'honesty_bar_enabled',COALESCE(v_club.honesty_bar_enabled,false),
      'booking_slot_minutes',v_club.booking_slot_minutes,'booking_open_time',v_club.booking_open_time,'booking_last_slot_time',v_club.booking_last_slot_time,
      'peak_weekday_start',v_club.peak_weekday_start,'peak_weekday_end',v_club.peak_weekday_end,'peak_weekend_start',v_club.peak_weekend_start,'peak_weekend_end',v_club.peak_weekend_end,
      'peak_day_overrides',v_club.peak_day_overrides,'max_bookings_per_day',v_club.max_bookings_per_day,'max_peak_bookings_per_day',v_club.max_peak_bookings_per_day,'peak_limit_off_same_day',COALESCE(v_club.peak_limit_off_same_day, false),
      'block_back_to_back_bookings',COALESCE(v_club.block_back_to_back_bookings,false),'allow_solo_bookings',COALESCE(v_club.allow_solo_bookings,true),
      'require_visitor_for_member_booking',COALESCE(v_club.require_visitor_for_member_booking,false),'visitors_can_book',COALESCE(v_club.visitors_can_book,false),
      'visitor_booking_fee',COALESCE(v_club.visitor_booking_fee,0),'participation_active',COALESCE(v_club.participation_active,false),
      'door_geofence_enabled',v_club.door_geofence_enabled,
      'door_latitude',v_club.door_latitude,
      'door_longitude',v_club.door_longitude,
      'door_geofence_radius_m',v_club.door_geofence_radius_m,
      'door_button_near_only',v_club.door_button_near_only,
      'currency_symbol',COALESCE(v_club.currency_symbol,'R')),
    'features',jsonb_build_object(
      'bookings',public.club_has_capability(p_club_id,'bookings'),
      'bar',public.club_has_capability(p_club_id,'bar') AND COALESCE(v_club.honesty_bar_enabled,false),
      'events',public.club_has_capability(p_club_id,'events'),
      'leagues',public.club_has_capability(p_club_id,'leagues'),
      'tournaments',public.club_has_capability(p_club_id,'tournaments'),
      'association',COALESCE(v_club.tenant_type,'club')='association'));
END; $function$;

CREATE OR REPLACE FUNCTION public.mobile_player_home_payload_base(p_sync_secret text, p_club_id uuid, p_member_id uuid, p_from date DEFAULT CURRENT_DATE, p_to date DEFAULT (CURRENT_DATE + 7))
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_member public.club_members%ROWTYPE; v_club public.clubs%ROWTYPE; v_courts jsonb; v_bookings jsonb; v_players jsonb; v_devices jsonb; v_has_access_device boolean; v_has_light_device boolean; v_has_court_relay boolean; v_member_status text; v_member_role text; v_is_access_suspended boolean; v_can_book_court boolean; v_can_use_door boolean;
BEGIN
  IF NOT public.mobile_internal_secret_ok(p_sync_secret) THEN RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_member FROM public.club_members WHERE id = p_member_id AND club_id = p_club_id LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Member does not belong to selected club' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_club FROM public.clubs WHERE id = p_club_id LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Club not found' USING ERRCODE = 'P0002'; END IF;
  v_club := public._club_booking_rules(v_club, p_member_id);
  v_member_status := lower(COALESCE(v_member.status::text, ''));
  v_member_role := lower(COALESCE(v_member.role::text, ''));
  v_is_access_suspended := v_member.access_suspended_at IS NOT NULL OR v_member.suspended_at IS NOT NULL OR COALESCE(v_member.suspension_manual, false) OR COALESCE(v_member.suspension_status::text, '') NOT IN ('', 'active', 'clear', 'none', 'not_suspended');
  v_can_book_court := NOT v_is_access_suspended AND v_member_status NOT IN ('cancelled', 'inactive', 'suspended', 'rejected', 'archived', 'resigned') AND (v_member_role <> 'visitor' OR COALESCE(v_club.visitors_can_book, false));
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'venue_name',c.venue_name,'club_id',c.club_id,'is_external',c.is_external,'relay_device_id',c.relay_device_id,'relay_server',c.relay_server,'relay_channel',c.relay_channel,'relay_ble_mac',c.relay_ble_mac,'fluss_device_id',c.fluss_device_id) ORDER BY c.id),'[]'::jsonb) INTO v_courts FROM public.courts c WHERE c.club_id=p_club_id AND COALESCE(c.is_external,false)=false;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id',b.id,'club_id',b.club_id,'club_member_id',b.club_member_id,'player_member_id',b.club_member_id,'player_name',booker.name,'court_id',b.court_id,'court_name',court.name,'court_type',COALESCE(court.venue_name,'Court'),'date',b.date,'start_time',b.start_time,'end_time',b.end_time,'status',b.status,'booking_type',b.booking_type,'is_friendly',b.is_friendly,'guest_name',b.guest_name,'opponent_member_id',COALESCE(b.opponent_member_id,b.opponent_id),'opponent_name',opponent.name,'source',b.source,'external_id',b.external_id,'challenge_id',b.challenge_id,'lights_requested',b.lights_requested,'light_fee_split',b.light_fee_split,'light_status',CASE WHEN b.lights_requested AND b.shelly_schedule_on_id IS NOT NULL AND b.shelly_schedule_off_id IS NOT NULL THEN 'scheduled' WHEN b.lights_requested THEN 'requested' ELSE 'not_requested' END,'created_at',b.created_at) ORDER BY b.date,b.start_time),'[]'::jsonb) INTO v_bookings FROM public.bookings b LEFT JOIN public.courts court ON court.id=b.court_id LEFT JOIN public.club_members booker ON booker.id=b.club_member_id LEFT JOIN public.club_members opponent ON opponent.id=COALESCE(b.opponent_member_id,b.opponent_id) WHERE b.club_id=p_club_id AND b.date>=COALESCE(p_from,CURRENT_DATE) AND b.date<=COALESCE(p_to,CURRENT_DATE+7) AND lower(COALESCE(b.status,''))<>'cancelled';
  SELECT COALESCE(jsonb_agg(jsonb_build_object('sourceMemberId',cm.id,'clubId',cm.club_id,'sourceUserId',cm.user_id,'personId',cm.person_id,'name',cm.name,'email',cm.email,'role',cm.role,'status',cm.status,'clubMemberNumber',cm.club_member_number,'rankingPoints',cm.ranking_points,'ladderPosition',cm.ladder_position,'homeClubName',COALESCE(cm.home_club_name,v_club.name),'skillLevel',cm.skill_level,'avatarUrl',cm.avatar_url,'sourceUpdatedAt',cm.updated_at) ORDER BY cm.ladder_position NULLS LAST,cm.name NULLS LAST),'[]'::jsonb) INTO v_players FROM public.club_members cm WHERE cm.club_id=p_club_id AND lower(COALESCE(cm.role::text,''))<>'visitor' AND lower(COALESCE(cm.status::text,'')) NOT IN ('cancelled','inactive','suspended','rejected','archived','resigned') LIMIT 200;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id',cd.id,'club_id',cd.club_id,'category',cd.category,'provider',cd.provider,'enabled',cd.enabled,'show_on_dashboard',cd.show_on_dashboard,'name',cd.name,'location',cd.location,'shelly_device_id',cd.shelly_device_id,'shelly_channel',cd.shelly_channel,'control_mode',cd.control_mode,'pulse_ms',cd.pulse_ms) ORDER BY cd.sort_order,cd.name),'[]'::jsonb) INTO v_devices FROM public.club_devices cd WHERE cd.club_id=p_club_id AND cd.enabled=true AND lower(COALESCE(cd.provider,''))='shelly' AND lower(COALESCE(cd.category,'')) IN ('access','lights');
  SELECT EXISTS(SELECT 1 FROM public.club_devices cd WHERE cd.club_id=p_club_id AND cd.enabled=true AND lower(COALESCE(cd.provider,''))='shelly' AND lower(COALESCE(cd.category,''))='access' AND cd.shelly_device_id IS NOT NULL AND cd.show_on_dashboard IS DISTINCT FROM false) INTO v_has_access_device;
  SELECT EXISTS(SELECT 1 FROM public.club_devices cd WHERE cd.club_id=p_club_id AND cd.enabled=true AND lower(COALESCE(cd.provider,''))='shelly' AND lower(COALESCE(cd.category,''))='lights' AND cd.shelly_device_id IS NOT NULL) INTO v_has_light_device;
  SELECT EXISTS(SELECT 1 FROM public.courts c WHERE c.club_id=p_club_id AND COALESCE(c.is_external,false)=false AND c.relay_device_id IS NOT NULL) INTO v_has_court_relay;
  v_can_use_door := v_has_access_device AND NOT v_is_access_suspended AND v_member_status NOT IN ('cancelled','inactive','suspended','rejected','archived','resigned');
  RETURN jsonb_build_object('club',jsonb_build_object('id',v_club.id,'name',v_club.name,'logo_url',v_club.logo_url,'currency_code',v_club.currency_code,'currency_symbol',v_club.currency_symbol,'participation_active',v_club.participation_active,'visitors_can_book',v_club.visitors_can_book,'booking_open_time',v_club.booking_open_time,'booking_last_slot_time',v_club.booking_last_slot_time,'booking_slot_minutes',v_club.booking_slot_minutes,'peak_weekday_start',v_club.peak_weekday_start,'peak_weekday_end',v_club.peak_weekday_end,'peak_weekend_start',v_club.peak_weekend_start,'peak_weekend_end',v_club.peak_weekend_end,'max_peak_bookings_per_day',v_club.max_peak_bookings_per_day,'max_bookings_per_day',v_club.max_bookings_per_day,'block_back_to_back_bookings',v_club.block_back_to_back_bookings,'lights_integration_enabled',v_club.lights_integration_enabled,'light_fee_per_hour',v_club.light_fee_per_hour,'external_booking_provider',v_club.external_booking_provider,'external_booking_url',v_club.external_booking_url,'external_booking_label',v_club.external_booking_label,'uses_gobook',v_club.uses_gobook,'gobook_url',v_club.gobook_url,'gobook_api_enabled',v_club.gobook_api_enabled),'courts',v_courts,'bookings',v_bookings,'players',v_players,'devices',v_devices,'access',jsonb_build_object('door',v_can_use_door,'courtLights',COALESCE(v_club.lights_integration_enabled,false) AND (v_has_light_device OR v_has_court_relay)),'permissions',jsonb_build_object('clubId',p_club_id,'memberId',p_member_id,'role',v_member.role,'status',v_member.status,'canBookCourt',v_can_book_court,'canUseDoor',v_can_use_door,'canSeeLightsStatus',COALESCE(v_club.lights_integration_enabled,false) AND (v_has_light_device OR v_has_court_relay),'accessSuspended',v_is_access_suspended));
END; $function$;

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
  SELECT GREATEST(0, COALESCE((public._club_booking_rules(c, _member_id)).booking_days_ahead, 7)), COALESCE(c.booking_slot_minutes, 30)
    INTO v_days, v_slot FROM public.clubs c WHERE c.id = ctx.o_club;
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
  SELECT GREATEST(0, COALESCE((public._club_booking_rules(c, _member_id)).booking_days_ahead, 7)) INTO v_days FROM public.clubs c WHERE c.id = ctx.o_club;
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

CREATE OR REPLACE FUNCTION public.booking_peak_late_status(_booking_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE b public.bookings; c public.clubs; w record; v_now timestamp; v_start timestamp; v_slot int; v_peak boolean := false;
BEGIN
  SELECT * INTO b FROM public.bookings WHERE id = _booking_id;
  IF b.id IS NULL THEN RETURN jsonb_build_object('found', false); END IF;
  SELECT * INTO c FROM public.clubs WHERE id = b.club_id;
  c := public._club_booking_rules(c, b.club_member_id);
  SELECT * INTO w FROM public.club_peak_window(c, b.date);
  IF w.peak_start IS NOT NULL AND b.start_time >= w.peak_start AND b.start_time < w.peak_end THEN v_peak := true; END IF;
  v_slot := COALESCE(c.booking_slot_minutes, 30);
  v_now := (now() AT TIME ZONE 'Africa/Johannesburg');
  v_start := b.date + b.start_time;
  RETURN jsonb_build_object(
    'found', true, 'peak', v_peak,
    'in_late_window', v_now >= v_start - make_interval(mins => v_slot),
    'started', v_now >= v_start,
    'restrict_enabled', COALESCE(c.peak_cancel_restrict_enabled, false),
    'penalties_active', COALESCE(c.peak_penalties_enabled, false) AND COALESCE(c.lights_integration_enabled, false)
        AND c.peak_penalties_enabled_at IS NOT NULL AND b.created_at >= c.peak_penalties_enabled_at,
    'late_cancel_allowed', COALESCE(c.peak_late_cancel_allowed, false),
    'late_cancel_fee', COALESCE(c.peak_late_cancel_fee, 0),
    'slot_minutes', v_slot
  );
END $function$;

CREATE OR REPLACE FUNCTION public.guard_peak_late_cancel()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE s jsonb; v_id uuid := COALESCE(NEW.id, OLD.id); v_club uuid := COALESCE(NEW.club_id, OLD.club_id);
BEGIN
  IF auth.uid() IS NULL OR current_setting('app.cancel_checked', true) = '1' THEN RETURN COALESCE(NEW, OLD); END IF;
  IF TG_OP = 'UPDATE' AND NOT (NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM 'cancelled') THEN RETURN NEW; END IF;
  IF public.is_club_admin(auth.uid(), v_club) THEN RETURN COALESCE(NEW, OLD); END IF;
  s := public.booking_peak_late_status(v_id);
  IF NOT COALESCE((s->>'restrict_enabled')::boolean, false) THEN RETURN COALESCE(NEW, OLD); END IF;
  IF (s->>'peak')::boolean AND (s->>'in_late_window')::boolean THEN
    RAISE EXCEPTION 'Peak bookings can''t be cancelled once the previous slot has started.';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $function$;

CREATE OR REPLACE FUNCTION public.admin_confirm_booking_no_show(_booking_id uuid, _note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE b public.bookings; c public.clubs; s jsonb; v_pen uuid;
BEGIN
  SELECT * INTO b FROM public.bookings WHERE id = _booking_id;
  IF b.id IS NULL THEN RAISE EXCEPTION 'Booking not found'; END IF;
  IF NOT public.is_club_admin(auth.uid(), b.club_id) THEN RAISE EXCEPTION 'Not authorised'; END IF;
  IF EXISTS (SELECT 1 FROM public.booking_penalties WHERE booking_id = b.id) THEN
    RETURN jsonb_build_object('ok', true, 'already', true);
  END IF;
  SELECT * INTO c FROM public.clubs WHERE id = b.club_id;
  c := public._club_booking_rules(c, b.club_member_id);
  s := public.booking_peak_late_status(_booking_id);
  IF NOT (s->>'penalties_active')::boolean THEN RAISE EXCEPTION 'No-show penalties are not active for this booking'; END IF;
  IF NOT (s->>'peak')::boolean THEN RAISE EXCEPTION 'Only peak-hour bookings carry a no-show penalty'; END IF;
  IF NOT (s->>'started')::boolean THEN RAISE EXCEPTION 'The booking has not started yet'; END IF;
  IF b.status = 'cancelled' THEN RAISE EXCEPTION 'Cancelled bookings cannot be marked as a no-show'; END IF;
  v_pen := public._post_booking_penalty(b, 'no_show', COALESCE(c.peak_no_show_fee, 0), COALESCE(_note, 'No-show confirmed by admin'));
  RETURN jsonb_build_object('ok', true, 'penalty_id', v_pen);
END $function$;

CREATE OR REPLACE FUNCTION public.process_booking_no_shows()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
      cl := public._club_booking_rules(cl, b.club_member_id);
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
      -- Nothing to do when the club switched off both the lights-off and the release step.
      CONTINUE WHEN NOT (COALESCE(cl.arrival_lights_off, true) OR COALESCE(cl.arrival_release_slot, true));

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

      -- The club's no-show penalty, once per booking: amount and on/off from the penalties settings,
      -- peak-only or any time from the club's arrival-check choice.
      IF public._arrival_penalty_applies(cl.arrival_penalty_scope, (s->>'penalties_active')::boolean, (s->>'peak')::boolean, cl.peak_no_show_fee)
         AND NOT EXISTS (SELECT 1 FROM public.booking_penalties p WHERE p.booking_id = b.id) THEN
        PERFORM public._post_booking_penalty(b, 'no_show', cl.peak_no_show_fee,
          'Nobody arrived within ' || v_grace || ' minutes'
            || CASE WHEN cl.arrival_release_slot THEN ' (automatic release)' ELSE ' (lights switched off)' END);
      END IF;

      IF cl.arrival_release_slot THEN
        v_released := v_released + 1;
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
END $function$;
