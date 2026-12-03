ALTER TABLE public.courts
  ADD COLUMN IF NOT EXISTS blocked_pair_fee_category_ids uuid[] NOT NULL DEFAULT '{}';
COMMENT ON COLUMN public.courts.blocked_pair_fee_category_ids IS 'Fee categories that may not book this court together: a member booking is refused when both players are on a listed category.';

CREATE OR REPLACE FUNCTION public.enforce_court_pair_category_rule()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_blocked uuid[];
  v_court text;
  v_cat text;
  v_actor uuid := auth.uid();
BEGIN
  IF NEW.status IS DISTINCT FROM 'active'
     OR NEW.court_id IS NULL OR NEW.club_member_id IS NULL OR NEW.opponent_member_id IS NULL
     OR COALESCE(NEW.source, 'squashhub') <> 'squashhub'
     OR NEW.external_id IS NOT NULL
     OR COALESCE(NEW.booking_type, 'match') IN ('ops', 'league')
     OR (NEW.guest_name IS NOT NULL AND (NEW.guest_name ~* '\mleague\M' OR NEW.guest_name ~* '\mround\s*\d')) THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = 'active'
     AND NEW.court_id IS NOT DISTINCT FROM OLD.court_id
     AND NEW.club_member_id IS NOT DISTINCT FROM OLD.club_member_id
     AND NEW.opponent_member_id IS NOT DISTINCT FROM OLD.opponent_member_id THEN
    RETURN NEW;
  END IF;

  SELECT c.blocked_pair_fee_category_ids, c.name INTO v_blocked, v_court
  FROM public.courts c WHERE c.id = NEW.court_id;
  IF NOT FOUND OR COALESCE(array_length(v_blocked, 1), 0) = 0 THEN RETURN NEW; END IF;

  IF v_actor IS NOT NULL AND NEW.club_id IS NOT NULL
     AND COALESCE(public.is_club_admin_or_permitted(v_actor, NEW.club_id, 'bookings_unlimited'), false) THEN
    RETURN NEW;
  END IF;

  SELECT fc.name INTO v_cat
  FROM public.club_members a
  JOIN public.club_members b ON b.id = NEW.opponent_member_id
  JOIN public.member_fee_categories fc ON fc.id = a.fee_category_id
  WHERE a.id = NEW.club_member_id
    AND a.fee_category_id = ANY(v_blocked)
    AND b.fee_category_id = ANY(v_blocked);
  IF FOUND THEN
    RAISE EXCEPTION '% can''t be booked by two % players together. Please choose another court.', COALESCE(v_court, 'This court'), COALESCE(v_cat, 'restricted')
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enforce_court_pair_category_rule() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_enforce_court_pair_category_rule ON public.bookings;
CREATE TRIGGER trg_enforce_court_pair_category_rule
BEFORE INSERT OR UPDATE OF court_id, status, club_member_id, opponent_member_id
ON public.bookings
FOR EACH ROW EXECUTE FUNCTION public.enforce_court_pair_category_rule();