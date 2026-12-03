CREATE TABLE public.junior_family_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  parent_name text,
  parent_phone text,
  parent_email text,
  note text,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '30 days',
  revoked_at timestamptz,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX junior_family_invites_org_idx ON public.junior_family_invites (org_id);
GRANT ALL ON public.junior_family_invites TO service_role;
ALTER TABLE public.junior_family_invites ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.junior_family_invite_children (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invite_id uuid NOT NULL REFERENCES public.junior_family_invites(id) ON DELETE CASCADE,
  child_name text NOT NULL,
  gender text CHECK (gender IS NULL OR gender IN ('male', 'female')),
  date_of_birth date,
  stated_age_group text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'club_missing', 'registered')),
  club_id uuid REFERENCES public.clubs(id) ON DELETE SET NULL,
  club_member_id uuid REFERENCES public.club_members(id) ON DELETE SET NULL,
  request_id uuid REFERENCES public.junior_reg_requests(id) ON DELETE SET NULL,
  missing_club_name text,
  missing_club_town text,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX junior_family_invite_children_invite_idx ON public.junior_family_invite_children (invite_id);
CREATE INDEX junior_family_invite_children_club_idx ON public.junior_family_invite_children (club_id);
CREATE INDEX junior_family_invite_children_member_idx ON public.junior_family_invite_children (club_member_id);
CREATE INDEX junior_family_invite_children_request_idx ON public.junior_family_invite_children (request_id);
GRANT ALL ON public.junior_family_invite_children TO service_role;
ALTER TABLE public.junior_family_invite_children ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public._junior_family_invite(p_token text)
RETURNS public.junior_family_invites
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT i.* FROM public.junior_family_invites i
   WHERE coalesce(p_token, '') ~ '^[0-9a-f]{48}$'
     AND i.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex');
$$;
REVOKE ALL ON FUNCTION public._junior_family_invite(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.junior_family_invite_view(p_token text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE i public.junior_family_invites;
BEGIN
  SELECT * INTO i FROM public._junior_family_invite(p_token);
  IF i.id IS NULL OR i.revoked_at IS NOT NULL THEN RETURN jsonb_build_object('found', false); END IF;
  IF i.expires_at < now() THEN RETURN jsonb_build_object('found', true, 'expired', true); END IF;
  RETURN jsonb_build_object('found', true, 'expired', false,
    'org_name', (SELECT name FROM public.organisations WHERE id = i.org_id),
    'parent_name', i.parent_name, 'parent_phone', i.parent_phone, 'parent_email', i.parent_email,
    'children', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.child_name, 'gender', c.gender,
        'date_of_birth', c.date_of_birth, 'stated_age_group', c.stated_age_group, 'status', c.status,
        'club_name', cl.name, 'missing_club_name', c.missing_club_name) ORDER BY c.created_at, c.child_name), '[]'::jsonb)
      FROM public.junior_family_invite_children c LEFT JOIN public.clubs cl ON cl.id = c.club_id WHERE c.invite_id = i.id),
    'clubs', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', b.club_id, 'name', b.club_name) ORDER BY b.club_name), '[]'::jsonb)
      FROM public._junior_body_clubs(i.org_id) b));
END $$;

CREATE OR REPLACE FUNCTION public.junior_family_invite_register(p_token text, p_child uuid, p_club_id uuid, p_name text, p_gender text,
  p_dob date, p_parent_name text, p_parent_phone text, p_parent_email text, p_address text, p_consent boolean, p_signed_name text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE i public.junior_family_invites; ch record;
  v_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_gender text := lower(btrim(coalesce(p_gender, '')));
  v_pname text := regexp_replace(btrim(coalesce(p_parent_name, '')), '\s+', ' ', 'g');
  v_pemail text := nullif(lower(btrim(coalesce(p_parent_email, ''))), '');
  v_pphone text := nullif(btrim(coalesce(p_parent_phone, '')), '');
  v_address text := nullif(btrim(coalesce(p_address, '')), '');
  v_signed text := regexp_replace(btrim(coalesce(p_signed_name, '')), '\s+', ' ', 'g');
  v_minor boolean; v_person uuid; v_member uuid; v_req uuid; v_consent text;
  v_claims text := current_setting('request.jwt.claims', true); v_sub text := current_setting('request.jwt.claim.sub', true);
BEGIN
  SELECT * INTO i FROM public._junior_family_invite(p_token);
  IF i.id IS NULL OR i.revoked_at IS NOT NULL THEN RAISE EXCEPTION 'This link is not valid'; END IF;
  IF i.expires_at < now() THEN RAISE EXCEPTION 'This link has expired. Please ask the junior association to send a new one.'; END IF;
  SELECT * INTO ch FROM public.junior_family_invite_children WHERE id = p_child AND invite_id = i.id FOR UPDATE;
  IF ch.id IS NULL THEN RAISE EXCEPTION 'This link is not valid'; END IF;
  IF ch.status = 'registered' THEN RAISE EXCEPTION 'This player is already registered'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public._junior_body_clubs(i.org_id) b WHERE b.club_id = p_club_id) THEN
    RAISE EXCEPTION 'Please choose the club or school from the list';
  END IF;
  IF position(' ' IN v_name) = 0 OR length(v_name) < 4 THEN RAISE EXCEPTION 'Please enter the player''s first name and surname'; END IF;
  IF v_gender NOT IN ('male', 'female') THEN RAISE EXCEPTION 'Please choose boy or girl'; END IF;
  v_minor := public._junior_check_guardian(p_dob, v_pname, v_pphone, v_pemail, 'parent', p_consent);
  IF v_minor AND (length(v_signed) < 3 OR position(' ' IN v_signed) = 0) THEN
    RAISE EXCEPTION 'Please type your first name and surname to give consent';
  END IF;
  IF length(regexp_replace(coalesce(v_pphone, ''), '\D', '', 'g')) < 9 THEN RAISE EXCEPTION 'Please enter a cell number'; END IF;
  IF v_pemail IS NOT NULL AND v_pemail !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RAISE EXCEPTION 'Please check the email address'; END IF;
  IF length(coalesce(v_address, '')) < 5 THEN RAISE EXCEPTION 'Please enter the player''s home address'; END IF;
  IF EXISTS (SELECT 1 FROM public.club_members m WHERE m.club_id = p_club_id AND coalesce(m.status::text, 'active') <> 'resigned'
               AND lower(regexp_replace(coalesce(m.name, ''), '[^a-zA-Z]', '', 'g')) = lower(regexp_replace(v_name, '[^a-zA-Z]', '', 'g'))) THEN
    RAISE EXCEPTION 'A player with this name is already on the club''s list. Please ask the junior association to link the existing profile.';
  END IF;

  INSERT INTO public.people (full_name, first_name, last_name, gender, phone)
  VALUES (v_name, split_part(v_name, ' ', 1), btrim(substr(v_name, length(split_part(v_name, ' ', 1)) + 1)), v_gender, NULL)
  RETURNING id INTO v_person;
  UPDATE public.people SET national_player_number = 'SSA' || lpad((
    coalesce((SELECT max(nullif(regexp_replace(national_player_number, '\D', '', 'g'), '')::bigint) FROM public.people), 0) + 1)::text, 6, '0')
  WHERE id = v_person;
  PERFORM public._junior_save_dob(v_person, p_dob);

  -- System write, as junior_join_register: off the ladder, billing-exempt; no login is linked by a family link.
  PERFORM set_config('app.tournament_join', '1', true);
  PERFORM set_config('request.jwt.claims', '', true); PERFORM set_config('request.jwt.claim.sub', '', true);
  INSERT INTO public.club_members (club_id, user_id, person_id, name, gender, phone, email, address, role, status,
    is_pending_approval, billing_exempt, plays_league, applied_at, join_source, join_kind)
  VALUES (p_club_id, NULL, v_person, v_name, v_gender, v_pphone, v_pemail, v_address, 'member', 'active', true, true, false, now(), 'junior_link', 'new')
  RETURNING id INTO v_member;
  PERFORM set_config('request.jwt.claims', coalesce(v_claims, ''), true); PERFORM set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);
  PERFORM set_config('app.tournament_join', '', true);

  v_consent := CASE WHEN v_minor THEN 'given' ELSE 'not_needed' END;
  INSERT INTO public.junior_reg_requests (org_id, kind, club_id, club_member_id, junior_name, gender, parent_name, parent_phone, parent_email,
    consent_at, filled_by, consent_status, consent_signed_name, consent_decided_at)
  VALUES (i.org_id, 'new', p_club_id, v_member, v_name, v_gender, nullif(v_pname, ''), v_pphone, v_pemail,
    CASE WHEN v_minor THEN now() END, CASE WHEN v_minor THEN 'parent' ELSE 'player' END, v_consent,
    CASE WHEN v_minor THEN left(v_signed, 120) END, CASE WHEN v_minor THEN now() END)
  RETURNING id INTO v_req;
  INSERT INTO public.audit_events (org_id, club_id, actor_user_id, entity_type, entity_id, action, after_data)
  VALUES (i.org_id, p_club_id, NULL, 'club_member', v_member, 'junior_link_registered',
          jsonb_build_object('kind', 'new', 'request_id', v_req, 'filled_by', 'parent', 'consent', v_consent,
                             'via', 'family_invite', 'invite_id', i.id, 'signed_name', left(v_signed, 120)));

  UPDATE public.junior_family_invite_children
     SET status = 'registered', club_id = p_club_id, club_member_id = v_member, request_id = v_req, child_name = v_name, gender = v_gender,
         date_of_birth = NULL, decided_at = now()
   WHERE id = ch.id;
  UPDATE public.junior_family_invites SET parent_name = nullif(v_pname, ''), parent_phone = v_pphone, parent_email = v_pemail WHERE id = i.id;

  PERFORM public._junior_auto_confirm(v_req);
  PERFORM public._junior_notify_request(v_req);
  RETURN jsonb_build_object('status', 'registered');
END $$;

CREATE OR REPLACE FUNCTION public.junior_family_invite_missing_club(p_token text, p_child uuid, p_club_name text, p_town text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE i public.junior_family_invites; ch record; v_req uuid;
BEGIN
  SELECT * INTO i FROM public._junior_family_invite(p_token);
  IF i.id IS NULL OR i.revoked_at IS NOT NULL THEN RAISE EXCEPTION 'This link is not valid'; END IF;
  IF i.expires_at < now() THEN RAISE EXCEPTION 'This link has expired. Please ask the junior association to send a new one.'; END IF;
  SELECT * INTO ch FROM public.junior_family_invite_children WHERE id = p_child AND invite_id = i.id FOR UPDATE;
  IF ch.id IS NULL THEN RAISE EXCEPTION 'This link is not valid'; END IF;
  IF ch.status <> 'pending' THEN RAISE EXCEPTION 'This was already sent'; END IF;
  IF length(btrim(coalesce(p_club_name, ''))) < 3 THEN RAISE EXCEPTION 'Please enter the club or school name'; END IF;
  INSERT INTO public.junior_reg_requests (org_id, kind, junior_name, missing_club_name, missing_club_town, contact_name, contact_phone, contact_email)
  VALUES (i.org_id, 'missing_club', ch.child_name, left(btrim(p_club_name), 120), left(nullif(btrim(coalesce(p_town, '')), ''), 80),
    left(coalesce(nullif(btrim(coalesce(i.parent_name, '')), ''), 'A parent of ' || ch.child_name), 120), left(i.parent_phone, 30), left(i.parent_email, 254))
  RETURNING id INTO v_req;
  UPDATE public.junior_family_invite_children
     SET status = 'club_missing', missing_club_name = left(btrim(p_club_name), 120),
         missing_club_town = left(nullif(btrim(coalesce(p_town, '')), ''), 80), request_id = v_req
   WHERE id = ch.id;
  PERFORM public._junior_notify_request(v_req);
  RETURN jsonb_build_object('status', 'sent');
END $$;

REVOKE ALL ON FUNCTION public.junior_family_invite_view(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.junior_family_invite_register(text, uuid, uuid, text, text, date, text, text, text, text, boolean, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.junior_family_invite_missing_club(text, uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.junior_family_invite_view(text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.junior_family_invite_register(text, uuid, uuid, text, text, date, text, text, text, text, boolean, text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.junior_family_invite_missing_club(text, uuid, text, text) TO anon, authenticated, service_role;