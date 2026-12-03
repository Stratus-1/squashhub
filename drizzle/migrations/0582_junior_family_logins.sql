CREATE TABLE public.junior_guardians (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_member_id uuid NOT NULL REFERENCES public.club_members(id) ON DELETE CASCADE,
  guardian_user_id uuid NOT NULL,
  invite_id uuid REFERENCES public.junior_family_invites(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (club_member_id, guardian_user_id)
);
CREATE INDEX junior_guardians_user_idx ON public.junior_guardians (guardian_user_id);
CREATE INDEX junior_guardians_invite_idx ON public.junior_guardians (invite_id);
GRANT SELECT ON public.junior_guardians TO authenticated;
GRANT ALL ON public.junior_guardians TO service_role;
ALTER TABLE public.junior_guardians ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Guardians see their own links" ON public.junior_guardians FOR SELECT TO authenticated
  USING (guardian_user_id = auth.uid());

ALTER TABLE public.junior_family_invite_children ADD COLUMN IF NOT EXISTS own_login_email text;

-- A junior with a guardian on record stays off the ladder when a login is linked.
CREATE OR REPLACE FUNCTION public.force_ladder_bottom_on_claim()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_group text;
  v_max integer;
BEGIN
  IF OLD.user_id IS NOT NULL OR NEW.user_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF OLD.ladder_position IS NOT NULL THEN
    NEW.ladder_position := OLD.ladder_position;
    RETURN NEW;
  END IF;
  IF NEW.ladder_position IS NOT NULL THEN
    RETURN NEW;
  END IF;
  IF EXISTS (SELECT 1 FROM public.junior_guardians g WHERE g.club_member_id = NEW.id) THEN
    RETURN NEW;
  END IF;

  v_group := CASE WHEN lower(COALESCE(NEW.gender, '')) IN ('female','ladies','f') THEN 'ladies' ELSE 'men' END;

  SELECT COALESCE(MAX(cm.ladder_position), 0) INTO v_max
  FROM public.club_members cm
  WHERE cm.club_id = NEW.club_id
    AND cm.id IS DISTINCT FROM NEW.id
    AND cm.ladder_position IS NOT NULL
    AND ((v_group = 'ladies' AND lower(COALESCE(cm.gender,'')) IN ('female','ladies','f'))
      OR (v_group = 'men' AND lower(COALESCE(cm.gender,'')) NOT IN ('female','ladies','f')));

  NEW.ladder_position := v_max + 1;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.junior_family_invite_view(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE i public.junior_family_invites; uid uuid := auth.uid();
BEGIN
  SELECT * INTO i FROM public._junior_family_invite(p_token);
  IF i.id IS NULL OR i.revoked_at IS NOT NULL THEN RETURN jsonb_build_object('found', false); END IF;
  IF i.expires_at < now() THEN RETURN jsonb_build_object('found', true, 'expired', true); END IF;
  RETURN jsonb_build_object('found', true, 'expired', false,
    'org_name', (SELECT name FROM public.organisations WHERE id = i.org_id),
    'parent_name', i.parent_name, 'parent_phone', i.parent_phone, 'parent_email', i.parent_email,
    'login_linked', EXISTS (SELECT 1 FROM public.junior_guardians g WHERE g.invite_id = i.id),
    'login_mine', uid IS NOT NULL AND EXISTS (SELECT 1 FROM public.junior_guardians g WHERE g.invite_id = i.id AND g.guardian_user_id = uid),
    'children', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.child_name, 'gender', c.gender,
        'date_of_birth', c.date_of_birth, 'stated_age_group', c.stated_age_group, 'status', c.status,
        'club_name', cl.name, 'missing_club_name', c.missing_club_name,
        'existing_club_id', em.club_id, 'existing_club_name', ecl.name,
        'own_login_email', c.own_login_email,
        'login_state', CASE
          WHEN c.status <> 'registered' OR rm.id IS NULL THEN 'none'
          WHEN rm.user_id IS NULL AND c.own_login_email IS NOT NULL THEN 'own_pending'
          WHEN rm.user_id IS NULL THEN 'none'
          WHEN EXISTS (SELECT 1 FROM public.junior_guardians g WHERE g.club_member_id = rm.id AND g.guardian_user_id = rm.user_id) THEN 'parent'
          ELSE 'own' END) ORDER BY c.created_at, c.child_name), '[]'::jsonb)
      FROM public.junior_family_invite_children c
      LEFT JOIN public.clubs cl ON cl.id = c.club_id
      LEFT JOIN public.club_members em ON em.id = c.existing_member_id AND c.status <> 'registered'
           AND em.user_id IS NULL AND coalesce(em.status::text, 'active') <> 'resigned'
      LEFT JOIN public.clubs ecl ON ecl.id = em.club_id
      LEFT JOIN public.club_members rm ON rm.id = c.club_member_id AND c.status = 'registered'
      WHERE c.invite_id = i.id),
    'clubs', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', b.club_id, 'name', b.club_name) ORDER BY b.club_name), '[]'::jsonb)
      FROM public._junior_body_clubs(i.org_id) b));
END $function$;

-- The signed-in parent holding the private family link places the registered children under their login.
CREATE OR REPLACE FUNCTION public.junior_family_invite_link_login(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE i public.junior_family_invites; uid uuid := auth.uid(); r record; v_linked int := 0; v_n int := 0;
  v_claims text := current_setting('request.jwt.claims', true); v_sub text := current_setting('request.jwt.claim.sub', true);
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Please sign in first'; END IF;
  SELECT * INTO i FROM public._junior_family_invite(p_token);
  IF i.id IS NULL OR i.revoked_at IS NOT NULL THEN RAISE EXCEPTION 'This link is not valid'; END IF;
  IF i.expires_at < now() THEN RAISE EXCEPTION 'This link has expired. Please ask the junior association to send a new one.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = uid AND u.email_confirmed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Please confirm your email address first';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('junior_family_login:' || i.id::text));
  IF EXISTS (SELECT 1 FROM public.junior_guardians g WHERE g.invite_id = i.id AND g.guardian_user_id <> uid) THEN
    RAISE EXCEPTION 'These players are already under another login. Please ask the junior association for help.';
  END IF;

  FOR r IN
    SELECT c.own_login_email, m.id AS member_id, m.user_id, m.club_id
      FROM public.junior_family_invite_children c
      JOIN public.club_members m ON m.id = c.club_member_id
     WHERE c.invite_id = i.id AND c.status = 'registered' AND coalesce(m.status::text, 'active') <> 'resigned'
     FOR UPDATE OF m
  LOOP
    v_n := v_n + 1;
    INSERT INTO public.junior_guardians (club_member_id, guardian_user_id, invite_id)
    VALUES (r.member_id, uid, i.id) ON CONFLICT (club_member_id, guardian_user_id) DO NOTHING;
    IF r.user_id IS NULL AND r.own_login_email IS NULL THEN
      PERFORM set_config('request.jwt.claims', '', true); PERFORM set_config('request.jwt.claim.sub', '', true);
      UPDATE public.club_members SET user_id = uid WHERE id = r.member_id AND user_id IS NULL;
      PERFORM set_config('request.jwt.claims', coalesce(v_claims, ''), true); PERFORM set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);
      v_linked := v_linked + 1;
      INSERT INTO public.audit_events (org_id, club_id, actor_user_id, entity_type, entity_id, action, after_data)
      VALUES (i.org_id, r.club_id, uid, 'club_member', r.member_id, 'junior_guardian_login_linked',
              jsonb_build_object('via', 'family_invite', 'invite_id', i.id));
    END IF;
  END LOOP;
  IF v_n = 0 THEN RAISE EXCEPTION 'Please register a player first'; END IF;
  RETURN jsonb_build_object('players', v_n, 'linked', v_linked);
END $function$;

-- The parent gives one child the child's own email (own login), or takes it back with an empty email.
CREATE OR REPLACE FUNCTION public.junior_family_invite_child_login(p_token text, p_child uuid, p_email text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE i public.junior_family_invites; uid uuid := auth.uid(); ch record; m record;
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), ''); v_mine text;
  v_claims text := current_setting('request.jwt.claims', true); v_sub text := current_setting('request.jwt.claim.sub', true);
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Please sign in first'; END IF;
  SELECT * INTO i FROM public._junior_family_invite(p_token);
  IF i.id IS NULL OR i.revoked_at IS NOT NULL THEN RAISE EXCEPTION 'This link is not valid'; END IF;
  IF i.expires_at < now() THEN RAISE EXCEPTION 'This link has expired. Please ask the junior association to send a new one.'; END IF;
  SELECT * INTO ch FROM public.junior_family_invite_children WHERE id = p_child AND invite_id = i.id FOR UPDATE;
  IF ch.id IS NULL OR ch.status <> 'registered' OR ch.club_member_id IS NULL THEN RAISE EXCEPTION 'Please register this player first'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.junior_guardians g WHERE g.club_member_id = ch.club_member_id AND g.guardian_user_id = uid) THEN
    RAISE EXCEPTION 'Please add the players to your login first';
  END IF;
  SELECT * INTO m FROM public.club_members WHERE id = ch.club_member_id FOR UPDATE;
  IF m.user_id IS NOT NULL AND m.user_id <> uid THEN
    RAISE EXCEPTION 'This player already uses their own login. Please ask the club to change it.';
  END IF;
  SELECT lower(u.email) INTO v_mine FROM auth.users u WHERE u.id = uid;

  IF v_email IS NULL THEN
    UPDATE public.junior_family_invite_children SET own_login_email = NULL WHERE id = ch.id;
    PERFORM set_config('request.jwt.claims', '', true); PERFORM set_config('request.jwt.claim.sub', '', true);
    UPDATE public.club_members SET user_id = uid, email = coalesce(v_mine, email) WHERE id = m.id;
    PERFORM set_config('request.jwt.claims', coalesce(v_claims, ''), true); PERFORM set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);
  ELSE
    IF v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RAISE EXCEPTION 'Please check the email address'; END IF;
    IF v_email = v_mine THEN RAISE EXCEPTION 'Enter the player''s own email address, not yours'; END IF;
    IF EXISTS (SELECT 1 FROM public.club_members o WHERE o.club_id = m.club_id AND o.id <> m.id
                 AND lower(coalesce(o.email, '')) = v_email AND coalesce(o.status::text, 'active') <> 'resigned') THEN
      RAISE EXCEPTION 'This email address is already used by another person at the club';
    END IF;
    UPDATE public.junior_family_invite_children SET own_login_email = v_email WHERE id = ch.id;
    PERFORM set_config('request.jwt.claims', '', true); PERFORM set_config('request.jwt.claim.sub', '', true);
    -- An existing login with this email is attached by the email trigger; otherwise the player claims it on first sign-in.
    UPDATE public.club_members SET user_id = NULL, email = v_email WHERE id = m.id;
    PERFORM set_config('request.jwt.claims', coalesce(v_claims, ''), true); PERFORM set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);
  END IF;
  INSERT INTO public.audit_events (org_id, club_id, actor_user_id, entity_type, entity_id, action, after_data)
  VALUES (i.org_id, m.club_id, uid, 'club_member', m.id,
          CASE WHEN v_email IS NULL THEN 'junior_own_login_withdrawn' ELSE 'junior_own_login_set' END,
          jsonb_build_object('via', 'family_invite', 'invite_id', i.id));
  RETURN jsonb_build_object('own_login', v_email IS NOT NULL);
END $function$;

REVOKE ALL ON FUNCTION public.junior_family_invite_link_login(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.junior_family_invite_child_login(text, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.junior_family_invite_link_login(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.junior_family_invite_child_login(text, uuid, text) TO authenticated, service_role;