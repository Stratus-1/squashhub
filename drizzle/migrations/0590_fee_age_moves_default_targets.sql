CREATE OR REPLACE FUNCTION public._club_fee_age_moves(p_club_id uuid, p_today date DEFAULT current_date)
RETURNS TABLE (
  member_id uuid, member_name text, member_number text,
  from_category_id uuid, from_category text,
  to_category_id uuid, to_category text,
  trigger_age integer, age_at_renewal integer, renewal_date date
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH cats AS (
    SELECT c.id, c.name, c.active, c.annual_fee, c.family_role, c.visitor_pass_kind,
           c.qualifying_min_age, c.qualifying_under_age, c.age_move_to_category_id, c.due_month, c.due_day,
           (SELECT count(*) FROM public.club_members cm WHERE cm.fee_category_id = c.id AND cm.status = 'active') AS n
    FROM public.member_fee_categories c
    WHERE c.club_id = p_club_id
  ), base AS (
    SELECT m.id, m.name, m.club_member_number::text AS num, f.id AS fid, f.name AS fname,
           f.qualifying_min_age AS f_min, f.qualifying_under_age AS f_under, f.age_move_to_category_id AS f_move,
           (COALESCE(f.annual_fee, 0) = 0 AND f.family_role IS NULL) AS f_free,
           COALESCE(pp.date_of_birth, public._sa_id_dob(COALESCE(NULLIF(m.id_number, ''), pp.id_number))) AS dob,
           d.this_year
    FROM public.club_members m
    JOIN cats f ON f.id = m.fee_category_id AND f.visitor_pass_kind IS NULL
    LEFT JOIN public.people_private pp ON pp.person_id = m.person_id
    CROSS JOIN LATERAL (
      SELECT (make_date(extract(year from p_today)::int, COALESCE(f.due_month, 1), 1)
              + (LEAST(COALESCE(f.due_day, 1),
                       extract(day from (make_date(extract(year from p_today)::int, COALESCE(f.due_month, 1), 1) + interval '1 month - 1 day'))::int) - 1)
             )::date AS this_year
    ) d
    WHERE m.club_id = p_club_id AND m.status = 'active'
  ), r0 AS (
    SELECT b.*, CASE WHEN b.this_year >= p_today THEN b.this_year ELSE (b.this_year + interval '1 year')::date END AS renewal
    FROM base b WHERE b.dob IS NOT NULL
  ), r AS (
    SELECT r0.*, date_part('year', age(r0.renewal, r0.dob))::int AS age_r FROM r0
    WHERE p_today >= (r0.renewal - interval '1 month')::date
  ), x AS (
    SELECT r.*,
           (r.f_under IS NOT NULL AND r.age_r >= r.f_under) AS too_old,
           pick.id AS pick_id, pick.name AS pick_name,
           common.id AS common_id, common.name AS common_name,
           pens.id AS pens_id, pens.name AS pens_name, pens.qualifying_min_age AS pens_age
    FROM r
    LEFT JOIN cats pick ON pick.id = r.f_move AND pick.active AND pick.visitor_pass_kind IS NULL
    LEFT JOIN LATERAL (
      SELECT t.id, t.name FROM cats t
      WHERE t.active AND t.visitor_pass_kind IS NULL AND t.id <> r.fid
        AND t.qualifying_min_age IS NULL AND t.qualifying_under_age IS NULL AND COALESCE(t.annual_fee, 0) > 0
      ORDER BY t.n DESC, t.name LIMIT 1
    ) common ON true
    LEFT JOIN LATERAL (
      SELECT t.id, t.name, t.qualifying_min_age FROM cats t
      WHERE t.active AND t.visitor_pass_kind IS NULL AND t.id <> r.fid
        AND t.qualifying_min_age IS NOT NULL AND t.qualifying_min_age <= r.age_r
        AND (t.qualifying_under_age IS NULL OR t.qualifying_under_age > r.age_r)
      ORDER BY (t.id = r.f_move) DESC, t.qualifying_min_age DESC, t.n DESC, t.name LIMIT 1
    ) pens ON r.f_min IS NULL AND NOT r.f_free
  )
  SELECT x.id, x.name, x.num, x.fid, x.fname,
         CASE WHEN x.too_old THEN COALESCE(x.pick_id, x.common_id) ELSE x.pens_id END,
         CASE WHEN x.too_old THEN COALESCE(x.pick_name, x.common_name) ELSE x.pens_name END,
         CASE WHEN x.too_old THEN x.f_under ELSE x.pens_age END,
         x.age_r, x.renewal
  FROM x
  WHERE x.too_old OR x.pens_id IS NOT NULL
  ORDER BY x.renewal, x.name;
$$;
REVOKE ALL ON FUNCTION public._club_fee_age_moves(uuid, date) FROM PUBLIC, anon, authenticated;

-- Approve with the rate the admin chose for each member: p_moves = [{member_id, to_category_id}].
CREATE OR REPLACE FUNCTION public.club_fee_age_moves_approve_targets(p_club_id uuid, p_moves jsonb)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record; t record; e jsonb; v_done int := 0; v_now uuid; v_label text; v_to uuid;
BEGIN
  IF auth.uid() IS NULL
     OR NOT COALESCE(public.is_club_admin_or_permitted(auth.uid(), p_club_id, 'members.edit'), false) THEN
    RAISE EXCEPTION 'You are not allowed to change members'' fee categories' USING ERRCODE = '42501';
  END IF;
  SELECT cm.name INTO v_label FROM public.club_members cm WHERE cm.club_id = p_club_id AND cm.user_id = auth.uid() LIMIT 1;

  FOR e IN SELECT * FROM jsonb_array_elements(COALESCE(p_moves, '[]'::jsonb)) LOOP
    SELECT * INTO r FROM public._club_fee_age_moves(p_club_id, current_date) x
     WHERE x.member_id = (e->>'member_id')::uuid;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'A selected member is no longer on the renewal list. Reload and try again.';
    END IF;
    v_to := NULLIF(e->>'to_category_id', '')::uuid;
    SELECT c.id, c.name, c.qualifying_min_age, c.qualifying_under_age INTO t
      FROM public.member_fee_categories c
     WHERE c.id = v_to AND c.club_id = p_club_id AND c.active AND c.visitor_pass_kind IS NULL;
    IF NOT FOUND OR t.id = r.from_category_id THEN
      RAISE EXCEPTION 'Choose a new fee category for %', COALESCE(r.member_name, 'the member');
    END IF;
    IF (t.qualifying_min_age IS NOT NULL AND r.age_at_renewal < t.qualifying_min_age)
       OR (t.qualifying_under_age IS NOT NULL AND r.age_at_renewal >= t.qualifying_under_age) THEN
      RAISE EXCEPTION '% does not meet the age limit of %', COALESCE(r.member_name, 'The member'), t.name;
    END IF;

    UPDATE public.club_members SET fee_category_id = t.id
     WHERE id = r.member_id AND club_id = p_club_id AND fee_category_id = r.from_category_id;
    SELECT fee_category_id INTO v_now FROM public.club_members WHERE id = r.member_id;
    IF v_now IS DISTINCT FROM t.id THEN
      RAISE EXCEPTION 'Could not change the fee category for %', COALESCE(r.member_name, 'a member');
    END IF;
    INSERT INTO public.audit_events (club_id, actor_user_id, actor_label, entity_type, entity_id, action, reason, before_data, after_data)
    VALUES (p_club_id, auth.uid(), v_label, 'club_member', r.member_id, 'fee_category_age_move',
            'Reaches age ' || r.trigger_age || ' by renewal on ' || to_char(r.renewal_date, 'YYYY-MM-DD'),
            jsonb_build_object('fee_category_id', r.from_category_id, 'fee_category', r.from_category),
            jsonb_build_object('fee_category_id', t.id, 'fee_category', t.name, 'age_at_renewal', r.age_at_renewal,
                               'suggested_fee_category_id', r.to_category_id));
    v_done := v_done + 1;
  END LOOP;
  RETURN v_done;
END $$;
REVOKE ALL ON FUNCTION public.club_fee_age_moves_approve_targets(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.club_fee_age_moves_approve_targets(uuid, jsonb) TO authenticated;

-- Older entry point: approves the suggested rate for each picked member.
CREATE OR REPLACE FUNCTION public.club_fee_age_moves_approve(p_club_id uuid, p_member_ids uuid[])
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RETURN public.club_fee_age_moves_approve_targets(p_club_id, (
    SELECT COALESCE(jsonb_agg(jsonb_build_object('member_id', x.member_id, 'to_category_id', x.to_category_id)), '[]'::jsonb)
    FROM public._club_fee_age_moves(p_club_id, current_date) x
    WHERE x.member_id = ANY(COALESCE(p_member_ids, '{}'))
  ));
END $$;
REVOKE ALL ON FUNCTION public.club_fee_age_moves_approve(uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.club_fee_age_moves_approve(uuid, uuid[]) TO authenticated;