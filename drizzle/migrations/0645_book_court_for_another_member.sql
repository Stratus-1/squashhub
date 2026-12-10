ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS booked_by_member_id uuid REFERENCES public.club_members(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS bookings_booked_by_member_id_idx ON public.bookings (booked_by_member_id) WHERE booked_by_member_id IS NOT NULL;

-- Who may book a court for another member: club admins, listed office bearers, or the permission.
CREATE OR REPLACE FUNCTION public.can_book_for_members(_user_id uuid, _club_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT _user_id IS NOT NULL AND _club_id IS NOT NULL AND (
    public.is_club_admin(_user_id, _club_id)
    OR public.is_club_admin_or_permitted(_user_id, _club_id, 'bookings_for_members')
    OR EXISTS (
      SELECT 1 FROM public.club_members cm JOIN public.clubs c ON c.id = cm.club_id
      WHERE cm.club_id = _club_id AND cm.user_id = _user_id AND cm.status = 'active'
        AND cm.id IN (c.chairman_member_id, c.vice_chairman_member_id, c.secretary_member_id, c.treasurer_member_id,
                      c.club_captain_member_id, c.club_manager_member_id, c.league_captain_member_id, c.general_management_member_id)
    ));
$function$;
REVOKE EXECUTE ON FUNCTION public.can_book_for_members(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_book_for_members(uuid, uuid) TO authenticated, service_role;

-- Booking rules follow the member booked for, not the person who made the booking.
CREATE OR REPLACE FUNCTION public._booking_rule_user(_booked_by uuid, _member uuid)
 RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN _booked_by IS NULL THEN auth.uid()
              ELSE (SELECT user_id FROM public.club_members WHERE id = _member) END;
$function$;
REVOKE EXECUTE ON FUNCTION public._booking_rule_user(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.guard_booked_for_member()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_actor uuid := auth.uid(); v_club uuid; v_target public.club_members%ROWTYPE;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.booked_by_member_id IS DISTINCT FROM OLD.booked_by_member_id AND v_actor IS NOT NULL THEN
      RAISE EXCEPTION 'Who made a booking cannot be changed' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.booked_by_member_id IS NULL OR v_actor IS NULL THEN RETURN NEW; END IF;

  SELECT club_id INTO v_club FROM public.courts WHERE id = NEW.court_id;
  IF v_club IS NULL OR (NEW.club_id IS NOT NULL AND NEW.club_id <> v_club) THEN
    RAISE EXCEPTION 'Booking club mismatch' USING ERRCODE = '42501';
  END IF;
  IF COALESCE(NEW.source, 'squashhub') <> 'squashhub' OR NEW.external_id IS NOT NULL
     OR COALESCE(NEW.booking_type, 'match') IN ('ops', 'league') OR NEW.event_id IS NOT NULL THEN
    RAISE EXCEPTION 'Only ordinary court bookings can be made for another member' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.club_members b
                 WHERE b.id = NEW.booked_by_member_id AND b.club_id = v_club AND b.user_id = v_actor AND b.status = 'active')
     OR NOT public.can_book_for_members(v_actor, v_club) THEN
    RAISE EXCEPTION 'You do not have permission to book a court for another member' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_target FROM public.club_members WHERE id = NEW.club_member_id AND club_id = v_club;
  IF NOT FOUND OR v_target.status <> 'active' THEN
    RAISE EXCEPTION 'Choose an active club member to book for' USING ERRCODE = 'P0001';
  END IF;
  IF v_target.id = NEW.booked_by_member_id OR NEW.opponent_member_id = v_target.id THEN
    RAISE EXCEPTION 'Choose a different member to book for' USING ERRCODE = 'P0001';
  END IF;
  -- The booking belongs to the member booked for; the person booking is never on it.
  NEW.user_id := v_target.user_id;
  NEW.challenge_id := NULL;
  NEW.is_friendly := true;
  RETURN NEW;
END $function$;

DROP TRIGGER IF EXISTS ab_guard_booked_for_member ON public.bookings;
CREATE TRIGGER ab_guard_booked_for_member BEFORE INSERT OR UPDATE ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.guard_booked_for_member();

DROP POLICY IF EXISTS "Permitted members can book for other members" ON public.bookings;
CREATE POLICY "Permitted members can book for other members" ON public.bookings FOR INSERT TO authenticated
  WITH CHECK (booked_by_member_id IS NOT NULL AND club_id IS NOT NULL
              AND public.is_member_owner(booked_by_member_id) AND public.can_book_for_members(auth.uid(), club_id));

DROP POLICY IF EXISTS "Bookers can change bookings they made for members" ON public.bookings;
CREATE POLICY "Bookers can change bookings they made for members" ON public.bookings FOR UPDATE TO authenticated
  USING (booked_by_member_id IS NOT NULL AND public.is_member_owner(booked_by_member_id))
  WITH CHECK (booked_by_member_id IS NOT NULL AND public.is_member_owner(booked_by_member_id));

-- Existing booking checks: apply the booked-for member's rules, and let the permitted booker write the row.
DO $do$
DECLARE d text;
  PROCEDURE_MISSING CONSTANT text := 'Expected text not found in ';
BEGIN
  d := pg_get_functiondef('public.enforce_booking_credit_allowance()'::regprocedure);
  IF position($s$v_courts_admin:=public.is_club_admin_or_permitted(v_actor,v_club,'courts');$s$ in d) = 0 THEN
    RAISE EXCEPTION '%enforce_booking_credit_allowance', PROCEDURE_MISSING; END IF;
  EXECUTE replace(d, $s$v_courts_admin:=public.is_club_admin_or_permitted(v_actor,v_club,'courts');$s$,
    $s$v_courts_admin:=public.is_club_admin_or_permitted(v_actor,v_club,'courts') OR (NEW.booked_by_member_id IS NOT NULL AND public.is_member_owner(NEW.booked_by_member_id) AND public.can_book_for_members(v_actor,v_club));$s$);

  d := pg_get_functiondef('public.enforce_no_back_to_back_booking()'::regprocedure);
  IF position('v_actor uuid := auth.uid();' in d) = 0 THEN RAISE EXCEPTION '%enforce_no_back_to_back_booking', PROCEDURE_MISSING; END IF;
  EXECUTE replace(d, 'v_actor uuid := auth.uid();', 'v_actor uuid := public._booking_rule_user(NEW.booked_by_member_id, NEW.club_member_id);');

  d := pg_get_functiondef('public.enforce_court_pair_category_rule()'::regprocedure);
  IF position('v_actor uuid := auth.uid();' in d) = 0 THEN RAISE EXCEPTION '%enforce_court_pair_category_rule', PROCEDURE_MISSING; END IF;
  EXECUTE replace(d, 'v_actor uuid := auth.uid();', 'v_actor uuid := public._booking_rule_user(NEW.booked_by_member_id, NEW.club_member_id);');

  d := pg_get_functiondef('public.guard_suspended_member_booking()'::regprocedure);
  IF position('IF auth.uid() IS NOT NULL AND public.is_club_admin(auth.uid(), NEW.club_id) THEN' in d) = 0 THEN
    RAISE EXCEPTION '%guard_suspended_member_booking', PROCEDURE_MISSING; END IF;
  EXECUTE replace(d, 'IF auth.uid() IS NOT NULL AND public.is_club_admin(auth.uid(), NEW.club_id) THEN',
    'IF NEW.booked_by_member_id IS NULL AND auth.uid() IS NOT NULL AND public.is_club_admin(auth.uid(), NEW.club_id) THEN');
END $do$;

-- In-app notice to the member booked for (follows the club's booking-notice switch).
CREATE OR REPLACE FUNCTION public.notify_booked_for_member()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_booker text; v_court text; v_on boolean;
BEGIN
  IF NEW.booked_by_member_id IS NULL OR NEW.club_member_id IS NULL THEN RETURN NEW; END IF;
  SELECT booking_confirm_enabled INTO v_on FROM public.clubs WHERE id = NEW.club_id;
  IF v_on IS FALSE THEN RETURN NEW; END IF;
  SELECT name INTO v_booker FROM public.club_members WHERE id = NEW.booked_by_member_id;
  SELECT name INTO v_court FROM public.courts WHERE id = NEW.court_id;
  INSERT INTO public.notifications (club_member_id, user_id, title, message, type, url, data)
  VALUES (NEW.club_member_id,
    COALESCE(NEW.user_id, '00000000-0000-0000-0000-000000000000'),
    'Court booked for you',
    COALESCE(v_booker, 'A committee member') || ' booked ' || COALESCE(v_court, 'a court') || ' for you on ' || NEW.date::text || ' at ' || substring(NEW.start_time::text from 1 for 5),
    'booking', '/bookings?date=' || NEW.date::text, public.booking_notice_data(NEW));
  RETURN NEW;
END $function$;

DROP TRIGGER IF EXISTS notify_booked_for_member ON public.bookings;
CREATE TRIGGER notify_booked_for_member AFTER INSERT ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.notify_booked_for_member();