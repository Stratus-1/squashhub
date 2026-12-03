ALTER TABLE public.courts ADD COLUMN IF NOT EXISTS blocked_pair_under_age integer;
COMMENT ON COLUMN public.courts.blocked_pair_under_age IS 'Two players who are both younger than this age may not book this court together (member bookings only).';
COMMENT ON COLUMN public.courts.blocked_pair_fee_category_ids IS 'DEPRECATED: replaced by blocked_pair_under_age';

UPDATE public.courts SET blocked_pair_under_age = 19
 WHERE blocked_pair_under_age IS NULL AND COALESCE(array_length(blocked_pair_fee_category_ids, 1), 0) > 0;
UPDATE public.courts SET blocked_pair_fee_category_ids = '{}'
 WHERE COALESCE(array_length(blocked_pair_fee_category_ids, 1), 0) > 0;

-- True when the member counts as younger than p_age on p_on: by birth date / ID number,
-- or (no birth date on record) by being on a fee category limited to that age or younger.
CREATE OR REPLACE FUNCTION public._member_is_under_age(p_member_id uuid, p_age integer, p_on date)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
           WHEN d.dob IS NOT NULL THEN date_part('year', age(p_on, d.dob))::int < p_age
           ELSE COALESCE(f.qualifying_under_age <= p_age, false)
         END
  FROM public.club_members m
  LEFT JOIN public.people_private pp ON pp.person_id = m.person_id
  LEFT JOIN public.member_fee_categories f ON f.id = m.fee_category_id
  CROSS JOIN LATERAL (
    SELECT COALESCE(pp.date_of_birth, public._sa_id_dob(COALESCE(NULLIF(m.id_number, ''), pp.id_number))) AS dob
  ) d
  WHERE m.id = p_member_id;
$$;
REVOKE ALL ON FUNCTION public._member_is_under_age(uuid, integer, date) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.enforce_court_pair_category_rule()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_age integer;
  v_court text;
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

  SELECT c.blocked_pair_under_age, c.name INTO v_age, v_court
  FROM public.courts c WHERE c.id = NEW.court_id;
  IF NOT FOUND OR v_age IS NULL OR v_age <= 0 THEN RETURN NEW; END IF;

  IF v_actor IS NOT NULL AND NEW.club_id IS NOT NULL
     AND COALESCE(public.is_club_admin_or_permitted(v_actor, NEW.club_id, 'bookings_unlimited'), false) THEN
    RETURN NEW;
  END IF;

  IF COALESCE(public._member_is_under_age(NEW.club_member_id, v_age, COALESCE(NEW.date, current_date)), false)
     AND COALESCE(public._member_is_under_age(NEW.opponent_member_id, v_age, COALESCE(NEW.date, current_date)), false) THEN
    RAISE EXCEPTION '% can''t be booked by two players under % together. Please choose another court.', COALESCE(v_court, 'This court'), v_age
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enforce_court_pair_category_rule() FROM PUBLIC, anon, authenticated;