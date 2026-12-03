ALTER TABLE public.member_fee_categories
  ADD COLUMN IF NOT EXISTS qualifying_min_age integer,
  ADD COLUMN IF NOT EXISTS qualifying_under_age integer;

COMMENT ON COLUMN public.member_fee_categories.qualifying_min_age IS 'Member must be at least this age (e.g. pensioners). NULL = no rule.';
COMMENT ON COLUMN public.member_fee_categories.qualifying_under_age IS 'Member must be younger than this age (e.g. scholars under 19). NULL = no rule.';

UPDATE public.member_fee_categories f
SET qualifying_min_age = CASE
      WHEN f.club_id = '061e6dd9-0ec2-4427-a939-3f18ad0884c8' THEN 65
      ELSE COALESCE((regexp_match(f.name, '(\d{2})\s*\+'))[1]::int, 60)
    END
WHERE f.qualifying_min_age IS NULL
  AND f.visitor_pass_kind IS NULL
  AND f.name ~* 'pension|senior';

UPDATE public.member_fee_categories f
SET qualifying_under_age = COALESCE((regexp_match(f.name, '(?:under|<)\s*(\d{2})', 'i'))[1]::int, 19)
WHERE f.qualifying_under_age IS NULL
  AND f.visitor_pass_kind IS NULL
  AND ((f.name ~* 'scholar' AND f.name !~* 'student') OR f.name ~* '(under|<)\s*\d{2}');

CREATE OR REPLACE FUNCTION public.club_fee_age_check(p_club_id uuid)
RETURNS TABLE (
  member_id uuid,
  member_name text,
  member_number text,
  category_name text,
  min_age integer,
  under_age integer,
  age integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL
     OR NOT COALESCE(public.is_club_admin_or_permitted(auth.uid(), p_club_id, 'members'), false) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT m.id, m.name, m.club_member_number::text, f.name, f.qualifying_min_age, f.qualifying_under_age,
         COALESCE(
           CASE WHEN pp.date_of_birth IS NOT NULL THEN date_part('year', age(current_date, pp.date_of_birth))::int END,
           public._agm_age_from_sa_id(COALESCE(NULLIF(m.id_number, ''), pp.id_number))
         )
  FROM public.club_members m
  JOIN public.member_fee_categories f ON f.id = m.fee_category_id
  LEFT JOIN public.people_private pp ON pp.person_id = m.person_id
  WHERE m.club_id = p_club_id
    AND m.status = 'active'
    AND (f.qualifying_min_age IS NOT NULL OR f.qualifying_under_age IS NOT NULL)
  ORDER BY m.name;
END;
$$;

REVOKE ALL ON FUNCTION public.club_fee_age_check(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.club_fee_age_check(uuid) TO authenticated;