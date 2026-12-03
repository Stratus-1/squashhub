ALTER TABLE public.member_fee_categories
  ADD COLUMN IF NOT EXISTS age_move_to_category_id uuid REFERENCES public.member_fee_categories(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS member_fee_categories_age_move_to_idx ON public.member_fee_categories (age_move_to_category_id);
COMMENT ON COLUMN public.member_fee_categories.age_move_to_category_id IS 'Category members move to (after committee approval) once they reach this category''s under-age limit, or the target''s minimum age.';

CREATE OR REPLACE FUNCTION public._sa_id_dob(_id text)
RETURNS date LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE yy int; cur int := extract(year from current_date)::int % 100;
BEGIN
  IF _id IS NULL OR _id !~ '^\d{13}$' THEN RETURN NULL; END IF;
  yy := substr(_id,1,2)::int;
  BEGIN
    RETURN make_date(CASE WHEN yy > cur THEN 1900 + yy ELSE 2000 + yy END, substr(_id,3,2)::int, substr(_id,5,2)::int);
  EXCEPTION WHEN others THEN RETURN NULL; END;
END $$;
REVOKE ALL ON FUNCTION public._sa_id_dob(text) FROM PUBLIC, anon, authenticated;

-- Members who will have reached the age limit on their category's next renewal
-- date, listed from one month before that date. Internal: callers check access.
CREATE OR REPLACE FUNCTION public._club_fee_age_moves(p_club_id uuid, p_today date DEFAULT current_date)
RETURNS TABLE (
  member_id uuid, member_name text, member_number text,
  from_category_id uuid, from_category text,
  to_category_id uuid, to_category text,
  trigger_age integer, age_at_renewal integer, renewal_date date
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH base AS (
    SELECT m.id, m.name, m.club_member_number::text AS num,
           f.id AS fid, f.name AS fname, t.id AS tid, t.name AS tname,
           COALESCE(f.qualifying_under_age, t.qualifying_min_age) AS trig,
           COALESCE(pp.date_of_birth, public._sa_id_dob(COALESCE(NULLIF(m.id_number, ''), pp.id_number))) AS dob,
           d.this_year
    FROM public.club_members m
    JOIN public.member_fee_categories f ON f.id = m.fee_category_id
    JOIN public.member_fee_categories t ON t.id = f.age_move_to_category_id AND t.club_id = f.club_id AND t.active
    LEFT JOIN public.people_private pp ON pp.person_id = m.person_id
    CROSS JOIN LATERAL (
      SELECT (make_date(extract(year from p_today)::int, COALESCE(f.due_month, 1), 1)
              + (LEAST(COALESCE(f.due_day, 1),
                       extract(day from (make_date(extract(year from p_today)::int, COALESCE(f.due_month, 1), 1) + interval '1 month - 1 day'))::int) - 1)
             )::date AS this_year
    ) d
    WHERE m.club_id = p_club_id AND m.status = 'active'
  ), r AS (
    SELECT b.*, CASE WHEN b.this_year >= p_today THEN b.this_year ELSE (b.this_year + interval '1 year')::date END AS renewal
    FROM base b
    WHERE b.trig IS NOT NULL AND b.dob IS NOT NULL
  )
  SELECT r.id, r.name, r.num, r.fid, r.fname, r.tid, r.tname, r.trig,
         date_part('year', age(r.renewal, r.dob))::int, r.renewal
  FROM r
  WHERE p_today >= (r.renewal - interval '1 month')::date
    AND date_part('year', age(r.renewal, r.dob))::int >= r.trig
  ORDER BY r.renewal, r.name;
$$;
REVOKE ALL ON FUNCTION public._club_fee_age_moves(uuid, date) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.club_fee_age_moves(p_club_id uuid)
RETURNS TABLE (
  member_id uuid, member_name text, member_number text,
  from_category_id uuid, from_category text,
  to_category_id uuid, to_category text,
  trigger_age integer, age_at_renewal integer, renewal_date date
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL
     OR NOT COALESCE(public.is_club_admin_or_permitted(auth.uid(), p_club_id, 'members.view'), false) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY SELECT * FROM public._club_fee_age_moves(p_club_id, current_date);
END $$;
REVOKE ALL ON FUNCTION public.club_fee_age_moves(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.club_fee_age_moves(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.club_fee_age_moves_approve(p_club_id uuid, p_member_ids uuid[])
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record; v_done int := 0; v_now uuid; v_label text;
BEGIN
  IF auth.uid() IS NULL
     OR NOT COALESCE(public.is_club_admin_or_permitted(auth.uid(), p_club_id, 'members.edit'), false) THEN
    RAISE EXCEPTION 'You are not allowed to change members'' fee categories' USING ERRCODE = '42501';
  END IF;
  SELECT cm.name INTO v_label FROM public.club_members cm WHERE cm.club_id = p_club_id AND cm.user_id = auth.uid() LIMIT 1;

  FOR r IN SELECT * FROM public._club_fee_age_moves(p_club_id, current_date) x
           WHERE x.member_id = ANY(COALESCE(p_member_ids, '{}')) LOOP
    UPDATE public.club_members SET fee_category_id = r.to_category_id
     WHERE id = r.member_id AND club_id = p_club_id AND fee_category_id = r.from_category_id;
    SELECT fee_category_id INTO v_now FROM public.club_members WHERE id = r.member_id;
    IF v_now IS DISTINCT FROM r.to_category_id THEN
      RAISE EXCEPTION 'Could not change the fee category for %', COALESCE(r.member_name, 'a member');
    END IF;
    INSERT INTO public.audit_events (club_id, actor_user_id, actor_label, entity_type, entity_id, action, reason, before_data, after_data)
    VALUES (p_club_id, auth.uid(), v_label, 'club_member', r.member_id, 'fee_category_age_move',
            'Reaches age ' || r.trigger_age || ' by renewal on ' || to_char(r.renewal_date, 'YYYY-MM-DD'),
            jsonb_build_object('fee_category_id', r.from_category_id, 'fee_category', r.from_category),
            jsonb_build_object('fee_category_id', r.to_category_id, 'fee_category', r.to_category, 'age_at_renewal', r.age_at_renewal));
    v_done := v_done + 1;
  END LOOP;
  RETURN v_done;
END $$;
REVOKE ALL ON FUNCTION public.club_fee_age_moves_approve(uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.club_fee_age_moves_approve(uuid, uuid[]) TO authenticated;