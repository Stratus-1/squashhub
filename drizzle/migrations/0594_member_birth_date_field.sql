CREATE OR REPLACE FUNCTION public._sa_id_dob(_id text)
RETURNS date LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE yy int; cur int := extract(year from current_date)::int % 100;
BEGIN
  IF _id IS NULL OR _id !~ '^\d{6,13}$' THEN RETURN NULL; END IF;
  yy := substr(_id,1,2)::int;
  BEGIN
    RETURN make_date(CASE WHEN yy > cur THEN 1900 + yy ELSE 2000 + yy END, substr(_id,3,2)::int, substr(_id,5,2)::int);
  EXCEPTION WHEN others THEN RETURN NULL; END;
END $$;
REVOKE ALL ON FUNCTION public._sa_id_dob(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.member_birth_date_get(p_member_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE m record; v_self boolean; v_dob date; v_saved date;
BEGIN
  SELECT cm.id, cm.club_id, cm.user_id, cm.person_id, cm.id_number INTO m FROM public.club_members cm WHERE cm.id = p_member_id;
  IF NOT FOUND OR auth.uid() IS NULL THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  v_self := m.user_id = auth.uid() OR COALESCE(public.is_person_self(m.person_id), false);
  IF NOT v_self AND NOT COALESCE(public.is_club_admin_or_permitted(auth.uid(), m.club_id, 'members.edit'), false) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  SELECT pp.date_of_birth, COALESCE(pp.date_of_birth, public._sa_id_dob(COALESCE(NULLIF(m.id_number, ''), pp.id_number)))
    INTO v_saved, v_dob FROM public.people_private pp WHERE pp.person_id = m.person_id;
  IF v_dob IS NULL THEN v_dob := public._sa_id_dob(NULLIF(m.id_number, '')); END IF;
  RETURN jsonb_build_object(
    'on_record', v_saved IS NOT NULL,
    'age', CASE WHEN v_dob IS NULL THEN NULL ELSE date_part('year', age(current_date, v_dob))::int END,
    'date_of_birth', CASE WHEN v_self THEN v_saved ELSE NULL END,
    'can_store', m.person_id IS NOT NULL);
END $$;
REVOKE ALL ON FUNCTION public.member_birth_date_get(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.member_birth_date_get(uuid) TO authenticated;

-- p_replace = false only fills an empty birth date (used when the date was read from the ID number).
CREATE OR REPLACE FUNCTION public.member_birth_date_set(p_member_id uuid, p_dob date, p_replace boolean DEFAULT true)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m record; v_self boolean; v_old date; v_label text;
BEGIN
  SELECT cm.id, cm.club_id, cm.user_id, cm.person_id, cm.name INTO m FROM public.club_members cm WHERE cm.id = p_member_id;
  IF NOT FOUND OR auth.uid() IS NULL THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  v_self := m.user_id = auth.uid() OR COALESCE(public.is_person_self(m.person_id), false);
  IF NOT v_self AND NOT COALESCE(public.is_club_admin_or_permitted(auth.uid(), m.club_id, 'members.edit'), false) THEN
    RAISE EXCEPTION 'You are not allowed to change this member''s date of birth' USING ERRCODE = '42501';
  END IF;
  IF p_dob IS NULL OR p_dob > current_date OR p_dob < current_date - interval '120 years' THEN
    RAISE EXCEPTION 'Enter a valid date of birth';
  END IF;
  IF m.person_id IS NULL THEN
    RAISE EXCEPTION 'A date of birth can''t be saved for % yet because the member has no player record. Enter the first 6 digits of the ID number instead.', COALESCE(m.name, 'this member');
  END IF;

  SELECT pp.date_of_birth INTO v_old FROM public.people_private pp WHERE pp.person_id = m.person_id;
  IF v_old IS NOT DISTINCT FROM p_dob OR (v_old IS NOT NULL AND NOT COALESCE(p_replace, true)) THEN RETURN false; END IF;

  INSERT INTO public.people_private (person_id, date_of_birth) VALUES (m.person_id, p_dob)
  ON CONFLICT (person_id) DO UPDATE SET date_of_birth = EXCLUDED.date_of_birth, updated_at = now();

  SELECT cm.name INTO v_label FROM public.club_members cm WHERE cm.club_id = m.club_id AND cm.user_id = auth.uid() LIMIT 1;
  INSERT INTO public.audit_events (club_id, actor_user_id, actor_label, entity_type, entity_id, action, reason, before_data, after_data)
  VALUES (m.club_id, auth.uid(), v_label, 'club_member', m.id, 'member_birth_date_set',
          CASE WHEN v_self THEN 'Set by the member' ELSE 'Set by a club official' END,
          jsonb_build_object('had_birth_date', v_old IS NOT NULL),
          jsonb_build_object('has_birth_date', true));
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.member_birth_date_set(uuid, date, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.member_birth_date_set(uuid, date, boolean) TO authenticated;

-- Backfill: where an ID number (or its first 6 digits) is on record and no birth date is saved.
INSERT INTO public.people_private (person_id, date_of_birth)
SELECT DISTINCT ON (m.person_id) m.person_id, public._sa_id_dob(COALESCE(NULLIF(m.id_number, ''), pp.id_number))
FROM public.club_members m
LEFT JOIN public.people_private pp ON pp.person_id = m.person_id
WHERE m.person_id IS NOT NULL AND pp.date_of_birth IS NULL
  AND public._sa_id_dob(COALESCE(NULLIF(m.id_number, ''), pp.id_number)) IS NOT NULL
  AND public._sa_id_dob(COALESCE(NULLIF(m.id_number, ''), pp.id_number)) <= current_date
ORDER BY m.person_id, length(COALESCE(NULLIF(m.id_number, ''), pp.id_number)) DESC
ON CONFLICT (person_id) DO UPDATE SET date_of_birth = COALESCE(public.people_private.date_of_birth, EXCLUDED.date_of_birth), updated_at = now();