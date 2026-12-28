-- The club's days-ahead booking window, enforced where the booking is saved.
-- Bound: today + days (Johannesburg), the widest any existing member route offers (the outside court link shows today plus N days);
-- the Courts screen itself stops one day earlier. Admins, events, tournaments, league, ops, challenges and GoBook pass.
CREATE OR REPLACE FUNCTION public.enforce_booking_days_ahead()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_club public.clubs%ROWTYPE; v_days integer; v_actor uuid := auth.uid(); v_owner uuid;
  v_today date := (now() AT TIME ZONE 'Africa/Johannesburg')::date;
BEGIN
  IF NEW.status IS NOT NULL AND NEW.status <> 'active' THEN RETURN NEW; END IF;
  IF NEW.club_id IS NULL OR NEW.date IS NULL OR (NEW.club_member_id IS NULL AND NEW.user_id IS NULL) THEN RETURN NEW; END IF;
  -- Only ordinary member bookings: events, tournament games, league, maintenance, challenges and GoBook keep their own rules.
  IF COALESCE(NEW.source, 'squashhub') <> 'squashhub' OR NEW.external_id IS NOT NULL OR NEW.event_id IS NOT NULL
     OR NEW.challenge_id IS NOT NULL OR COALESCE(NEW.booking_type, 'match') IN ('ops', 'league', 'event') THEN
    RETURN NEW;
  END IF;
  -- An existing booking is only re-checked when it moves to a later day, is made active again or changes owner.
  IF TG_OP = 'UPDATE' AND NOT (NEW.date > OLD.date OR OLD.status IS DISTINCT FROM NEW.status
       OR NEW.club_member_id IS DISTINCT FROM OLD.club_member_id) THEN
    RETURN NEW;
  END IF;
  SELECT * INTO v_club FROM public.clubs WHERE id = NEW.club_id;
  IF NOT FOUND THEN RETURN NEW; END IF;
  v_club := public._club_booking_rules(v_club, NEW.club_member_id);
  v_days := GREATEST(1, COALESCE(v_club.booking_days_ahead, 7));
  IF NEW.date <= v_today + v_days THEN RETURN NEW; END IF;
  -- Administrators (and people who may book without limits) may book any day: the person signed in, or the booking's own member.
  IF v_actor IS NOT NULL AND COALESCE(public.is_club_admin_or_permitted(v_actor, NEW.club_id, 'bookings_unlimited'), false) THEN RETURN NEW; END IF;
  v_owner := COALESCE((SELECT user_id FROM public.club_members WHERE id = NEW.club_member_id), NEW.user_id);
  IF NEW.booked_by_member_id IS NULL AND v_owner IS NOT NULL
     AND COALESCE(public.is_club_admin_or_permitted(v_owner, NEW.club_id, 'bookings_unlimited'), false) THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'This day is not open for booking yet. Members can book up to % days ahead; it opens on %.',
    v_days, to_char(NEW.date - v_days, 'FMDay FMDD FMMonth')
    USING ERRCODE = 'check_violation';
END $function$;

REVOKE EXECUTE ON FUNCTION public.enforce_booking_days_ahead() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS ab_enforce_booking_days_ahead ON public.bookings;
CREATE TRIGGER ab_enforce_booking_days_ahead
  BEFORE INSERT OR UPDATE OF date, status, club_member_id ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.enforce_booking_days_ahead();