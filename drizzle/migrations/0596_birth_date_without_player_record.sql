-- The player record an unlinked member already has: same login or same email, and the same name. Never creates one.
CREATE OR REPLACE FUNCTION public._member_person_candidate(p_member_id uuid)
RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH m AS (
    SELECT cm.id, cm.user_id, lower(btrim(cm.name)) AS nm, lower(NULLIF(btrim(cm.email), '')) AS em
    FROM public.club_members cm WHERE cm.id = p_member_id AND cm.person_id IS NULL
  ), c AS (
    SELECT p.id, 1 AS pri, p.created_at FROM public.people p, m
     WHERE m.user_id IS NOT NULL AND p.auth_user_id = m.user_id AND p.merged_into_person_id IS NULL
       AND lower(btrim(p.full_name)) = m.nm
    UNION ALL
    SELECT p.id, 2, p.created_at FROM public.club_members o JOIN public.people p ON p.id = o.person_id, m
     WHERE m.user_id IS NOT NULL AND o.user_id = m.user_id AND o.id <> m.id AND p.merged_into_person_id IS NULL
       AND lower(btrim(o.name)) = m.nm
    UNION ALL
    SELECT p.id, 3, p.created_at FROM public.people p, m
     WHERE m.em IS NOT NULL AND lower(p.email) = m.em AND p.merged_into_person_id IS NULL
       AND lower(btrim(p.full_name)) = m.nm
  )
  SELECT id FROM c ORDER BY pri, created_at LIMIT 1
$$;
REVOKE ALL ON FUNCTION public._member_person_candidate(uuid) FROM PUBLIC, anon, authenticated;

-- Members may not change their own player link, except the one link made while saving a birth date.
DO $$
DECLARE d text; n text;
BEGIN
  d := pg_get_functiondef('public.club_members_guard_self_fields()'::regprocedure);
  n := replace(d, 'NEW.person_id := OLD.person_id;',
    'NEW.person_id := CASE WHEN OLD.person_id IS NULL AND coalesce(current_setting(''app.birth_date_person_link'', true), '''') = OLD.id::text THEN NEW.person_id ELSE OLD.person_id END;');
  IF n = d THEN RAISE EXCEPTION 'expected person_id guard line not found'; END IF;
  EXECUTE n;
END $$;

CREATE OR REPLACE FUNCTION public.member_birth_date_get(p_member_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE m record; v_self boolean; v_dob date; v_saved date;
BEGIN
  SELECT cm.id, cm.club_id, cm.user_id, cm.person_id, cm.id_number, cm.role INTO m FROM public.club_members cm WHERE cm.id = p_member_id;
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
    'can_store', m.person_id IS NOT NULL OR m.role <> 'visitor'::club_member_role
                 OR public._member_person_candidate(m.id) IS NOT NULL);
END $$;
REVOKE ALL ON FUNCTION public.member_birth_date_get(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.member_birth_date_get(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.member_birth_date_set(p_member_id uuid, p_dob date, p_replace boolean DEFAULT true)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m record; v_self boolean; v_old date; v_label text; v_person uuid; v_link text; v_email text;
BEGIN
  SELECT cm.id, cm.club_id, cm.user_id, cm.person_id, cm.name, cm.role, cm.gender, cm.email, cm.phone
    INTO m FROM public.club_members cm WHERE cm.id = p_member_id FOR UPDATE;
  IF NOT FOUND OR auth.uid() IS NULL THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  v_self := m.user_id = auth.uid() OR COALESCE(public.is_person_self(m.person_id), false);
  IF NOT v_self AND NOT COALESCE(public.is_club_admin_or_permitted(auth.uid(), m.club_id, 'members.edit'), false) THEN
    RAISE EXCEPTION 'You are not allowed to change this member''s date of birth' USING ERRCODE = '42501';
  END IF;
  IF p_dob IS NULL OR p_dob > current_date OR p_dob < current_date - interval '120 years' THEN
    RAISE EXCEPTION 'Enter a valid date of birth';
  END IF;

  v_person := m.person_id;
  IF v_person IS NULL THEN
    -- No ID number is needed: use the player record this member already has, or start one.
    v_person := public._member_person_candidate(m.id);
    v_link := 'linked';
    IF v_person IS NULL THEN
      IF m.role = 'visitor'::club_member_role THEN
        RAISE EXCEPTION 'A date of birth is not kept for visitors.';
      END IF;
      v_email := NULLIF(btrim(m.email), '');
      IF (v_email IS NULL OR v_email NOT LIKE '%@%') AND m.user_id IS NOT NULL THEN
        SELECT COALESCE(p.email, au.email) INTO v_email
          FROM auth.users au LEFT JOIN public.profiles p ON p.id = au.id WHERE au.id = m.user_id;
      END IF;
      INSERT INTO public.people (full_name, gender, email, phone, auth_user_id)
      VALUES (COALESCE(NULLIF(btrim(m.name), ''), 'Unknown'), m.gender, v_email, m.phone,
              -- A shared family login keeps pointing at the person who already owns it.
              CASE WHEN m.user_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.people p WHERE p.auth_user_id = m.user_id)
                   THEN m.user_id END)
      RETURNING id INTO v_person;
      UPDATE public.people SET national_player_number = 'SSA' || lpad((
        COALESCE((SELECT max(NULLIF(regexp_replace(national_player_number, '\D', '', 'g'), '')::bigint) FROM public.people), 0) + 1)::text, 6, '0')
      WHERE id = v_person;
      v_link := 'created';
    END IF;
    PERFORM set_config('app.birth_date_person_link', m.id::text, true);
    UPDATE public.club_members SET person_id = v_person WHERE id = m.id AND person_id IS NULL;
    PERFORM set_config('app.birth_date_person_link', '', true);
  END IF;

  SELECT pp.date_of_birth INTO v_old FROM public.people_private pp WHERE pp.person_id = v_person;
  IF v_old IS NOT DISTINCT FROM p_dob OR (v_old IS NOT NULL AND NOT COALESCE(p_replace, true)) THEN RETURN v_link IS NOT NULL; END IF;

  INSERT INTO public.people_private (person_id, date_of_birth) VALUES (v_person, p_dob)
  ON CONFLICT (person_id) DO UPDATE SET date_of_birth = EXCLUDED.date_of_birth, updated_at = now();

  SELECT cm.name INTO v_label FROM public.club_members cm WHERE cm.club_id = m.club_id AND cm.user_id = auth.uid() LIMIT 1;
  INSERT INTO public.audit_events (club_id, actor_user_id, actor_label, entity_type, entity_id, action, reason, before_data, after_data)
  VALUES (m.club_id, auth.uid(), v_label, 'club_member', m.id, 'member_birth_date_set',
          CASE WHEN v_self THEN 'Set by the member' ELSE 'Set by a club official' END,
          jsonb_build_object('had_birth_date', v_old IS NOT NULL),
          jsonb_build_object('has_birth_date', true) || CASE WHEN v_link IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('player_record', v_link) END);
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.member_birth_date_set(uuid, date, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.member_birth_date_set(uuid, date, boolean) TO authenticated;