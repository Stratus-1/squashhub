CREATE OR REPLACE FUNCTION public.tournament_invite_contact_context(p_token text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE r record;
BEGIN
 SELECT m.club_id <> c.club_id AS external, nullif(trim(m.email), '') IS NULL AS needs_email, nullif(trim(m.phone), '') IS NULL AS needs_phone INTO r
 FROM public.club_champs_registrations i JOIN public.club_champs c ON c.id = i.champ_id JOIN public.club_members m ON m.id = i.club_member_id
 WHERE i.invite_token = p_token AND i.invite_revoked_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'This invitation link is not valid'; END IF;
 RETURN to_jsonb(r);
END $$;
REVOKE ALL ON FUNCTION public.tournament_invite_contact_context(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.tournament_invite_contact_context(text) TO anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION public.tournament_invite_save_contact(p_token text, p_verify text, p_email text, p_phone text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_member uuid; v_champ uuid; m record; v_host uuid;
 v_email text := lower(nullif(trim(p_email), '')); v_phone text := nullif(trim(p_phone), '');
BEGIN
 SELECT champ_id INTO v_champ FROM public.club_champs_registrations WHERE invite_token = p_token;
 IF v_champ IS NULL THEN RAISE EXCEPTION 'This invitation link is not valid'; END IF;
 v_member := public.champ_actor_member(v_champ, p_token, p_verify);
 SELECT * INTO m FROM public.club_members WHERE id = v_member FOR UPDATE;
 SELECT club_id INTO v_host FROM public.club_champs WHERE id = v_champ;
 IF m.club_id = v_host THEN RAISE EXCEPTION 'Please update your details from your club profile'; END IF;
 IF nullif(trim(m.email), '') IS NULL THEN
  IF v_email IS NULL OR length(v_email) > 254 OR v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN RAISE EXCEPTION 'Please enter a valid email address'; END IF;
  IF EXISTS (SELECT 1 FROM public.profiles p WHERE lower(p.email) = v_email AND p.id IS DISTINCT FROM m.user_id)
   OR EXISTS (SELECT 1 FROM public.club_members x WHERE x.club_id = m.club_id AND x.id <> m.id AND lower(x.email) = v_email) THEN
   RAISE EXCEPTION 'This email is already linked to an account or club member. Please ask your club to link your existing login';
  END IF;
 ELSE v_email := m.email; END IF;
 IF nullif(trim(m.phone), '') IS NULL THEN
  IF v_phone IS NULL OR length(v_phone) > 24 OR v_phone !~ '^\+?[0-9 ()-]+$' OR length(regexp_replace(v_phone, '[^0-9]', '', 'g')) NOT BETWEEN 9 AND 15 THEN
   RAISE EXCEPTION 'Please enter a valid cellphone number, including the country code if outside South Africa';
  END IF;
 ELSE v_phone := m.phone; END IF;
 IF m.email IS DISTINCT FROM v_email OR m.phone IS DISTINCT FROM v_phone THEN
  UPDATE public.club_members SET email = v_email, phone = v_phone WHERE id = v_member;
  INSERT INTO public.audit_events(club_id, actor_user_id, entity_type, entity_id, action, reason, before_data, after_data)
  VALUES (m.club_id, auth.uid(), 'club_member', v_member, 'tournament_contact_completed', 'Player supplied missing contacts through verified tournament invitation',
   jsonb_build_object('email', m.email, 'phone', m.phone), jsonb_build_object('email', v_email, 'phone', v_phone, 'champ_id', v_champ));
 END IF;
 RETURN jsonb_build_object('saved', true);
END $$;
REVOKE ALL ON FUNCTION public.tournament_invite_save_contact(text,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.tournament_invite_save_contact(text,text,text,text) TO anon, authenticated, service_role;