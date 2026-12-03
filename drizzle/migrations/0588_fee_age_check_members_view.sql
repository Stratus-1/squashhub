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
     OR NOT COALESCE(public.is_club_admin_or_permitted(auth.uid(), p_club_id, 'members.view'), false) THEN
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