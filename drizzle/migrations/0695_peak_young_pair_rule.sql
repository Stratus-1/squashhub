ALTER TABLE public.clubs ADD COLUMN IF NOT EXISTS peak_blocked_pair_under_age integer;
COMMENT ON COLUMN public.clubs.peak_blocked_pair_under_age IS 'Optional: in peak hours two players both younger than this age may not be booked together. NULL = no rule.';

CREATE OR REPLACE FUNCTION public.enforce_peak_young_pair_rule()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_club public.clubs%ROWTYPE;
  v_age integer;
  v_peak_start time; v_peak_end time;
  v_actor uuid := public._booking_rule_user(NEW.booked_by_member_id, NEW.club_member_id);
BEGIN
  IF NEW.status IS DISTINCT FROM 'active'
     OR NEW.club_id IS NULL OR NEW.date IS NULL OR NEW.start_time IS NULL OR NEW.end_time IS NULL
     OR NEW.club_member_id IS NULL OR NEW.opponent_member_id IS NULL
     OR COALESCE(NEW.source, 'squashhub') <> 'squashhub'
     OR NEW.external_id IS NOT NULL
     OR COALESCE(NEW.booking_type, 'match') IN ('ops', 'league', 'event')
     OR (NEW.guest_name IS NOT NULL AND (NEW.guest_name ~* '\mleague\M' OR NEW.guest_name ~* '\mround\s*\d' OR NEW.guest_name LIKE '% — %')) THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = 'active'
     AND NEW.date IS NOT DISTINCT FROM OLD.date
     AND NEW.start_time IS NOT DISTINCT FROM OLD.start_time
     AND NEW.end_time IS NOT DISTINCT FROM OLD.end_time
     AND NEW.club_member_id IS NOT DISTINCT FROM OLD.club_member_id
     AND NEW.opponent_member_id IS NOT DISTINCT FROM OLD.opponent_member_id THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_club FROM public.clubs WHERE id = NEW.club_id;
  IF NOT FOUND THEN RETURN NEW; END IF;
  v_age := v_club.peak_blocked_pair_under_age;
  IF v_age IS NULL OR v_age <= 0 THEN RETURN NEW; END IF;

  SELECT w.peak_start, w.peak_end INTO v_peak_start, v_peak_end FROM public.club_peak_window(v_club, NEW.date) w;
  IF v_peak_start IS NULL OR v_peak_end IS NULL THEN RETURN NEW; END IF;
  IF NOT (NEW.start_time < v_peak_end AND NEW.end_time > v_peak_start) THEN RETURN NEW; END IF;

  IF v_actor IS NOT NULL
     AND COALESCE(public.is_club_admin_or_permitted(v_actor, NEW.club_id, 'bookings_unlimited'), false) THEN
    RETURN NEW;
  END IF;

  IF COALESCE(public._member_is_under_age(NEW.club_member_id, v_age, NEW.date), false)
     AND COALESCE(public._member_is_under_age(NEW.opponent_member_id, v_age, NEW.date), false) THEN
    RAISE EXCEPTION 'Two players under % can''t book a peak-time slot together. Please choose a time outside peak hours, or play with an older member.', v_age
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.enforce_peak_young_pair_rule() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_enforce_peak_young_pair_rule ON public.bookings;
CREATE TRIGGER trg_enforce_peak_young_pair_rule
  BEFORE INSERT OR UPDATE ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.enforce_peak_young_pair_rule();