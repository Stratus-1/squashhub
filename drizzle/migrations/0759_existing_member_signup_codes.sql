CREATE TABLE public.member_signup_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_member_id uuid NOT NULL REFERENCES public.club_members(id) ON DELETE CASCADE,
  club_id uuid NOT NULL,
  code_hash text NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX member_signup_codes_member_idx ON public.member_signup_codes (club_member_id, created_at DESC);
GRANT ALL ON public.member_signup_codes TO service_role;
ALTER TABLE public.member_signup_codes ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.member_signup_codes IS 'One-time cell-number codes for existing-member registration. Service role only: no policies on purpose.';

-- Who a registration code may be sent to. The code proves possession of ONE member's saved cell
-- number, so it is only offered when creating the login can link that one member and nothing else:
-- the email must belong to exactly one unclaimed member and to no login yet.
CREATE OR REPLACE FUNCTION public._existing_member_code_target(
  _club_id uuid, _email text, _number text, _phone text, _member_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $fn$
DECLARE
  v_email text := lower(btrim(coalesce(_email, '')));
  v_ids uuid[];
  m record;
BEGIN
  SELECT array_agg(l.id) INTO v_ids
  FROM public.lookup_existing_member_for_signup(_club_id, _email, _number, _phone) l
  WHERE _member_id IS NULL OR l.id = _member_id;
  IF v_ids IS NULL THEN RETURN jsonb_build_object('status', 'no_match'); END IF;
  IF array_length(v_ids, 1) > 1 THEN RETURN jsonb_build_object('status', 'ambiguous'); END IF;

  SELECT cm.id, cm.club_id, cm.name, cm.phone INTO m FROM public.club_members cm WHERE cm.id = v_ids[1];
  IF length(regexp_replace(coalesce(m.phone, ''), '\D', '', 'g')) < 9 THEN
    RETURN jsonb_build_object('status', 'no_phone');
  END IF;
  IF (SELECT count(*) FROM public.club_members cm
      WHERE cm.user_id IS NULL AND lower(btrim(coalesce(cm.email, ''))) = v_email) <> 1 THEN
    RETURN jsonb_build_object('status', 'shared_email');
  END IF;
  IF EXISTS (SELECT 1 FROM auth.users u WHERE lower(u.email) = v_email) THEN
    RETURN jsonb_build_object('status', 'login_exists');
  END IF;
  RETURN jsonb_build_object('status', 'ok', 'member_id', m.id, 'club_id', m.club_id, 'name', m.name, 'phone', m.phone);
END;
$fn$;

CREATE OR REPLACE FUNCTION public.existing_member_code_issue(
  _club_id uuid, _email text, _number text, _phone text, _member_id uuid, _code text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions'
AS $fn$
DECLARE t jsonb; v_member uuid;
BEGIN
  IF coalesce(_code, '') !~ '^[0-9]{6}$' THEN RAISE EXCEPTION 'Invalid code'; END IF;
  t := public._existing_member_code_target(_club_id, _email, _number, _phone, _member_id);
  IF t->>'status' <> 'ok' THEN RETURN t; END IF;
  v_member := (t->>'member_id')::uuid;
  PERFORM 1 FROM public.club_members WHERE id = v_member FOR UPDATE;
  IF (SELECT count(*) FROM public.member_signup_codes
      WHERE club_member_id = v_member AND created_at > now() - interval '1 hour') >= 4 THEN
    RETURN jsonb_build_object('status', 'too_many');
  END IF;
  UPDATE public.member_signup_codes SET consumed_at = now()
   WHERE club_member_id = v_member AND consumed_at IS NULL;
  INSERT INTO public.member_signup_codes (club_member_id, club_id, code_hash, expires_at)
  VALUES (v_member, (t->>'club_id')::uuid, crypt(_code, gen_salt('bf')), now() + interval '10 minutes');
  RETURN t;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.existing_member_code_check(
  _club_id uuid, _email text, _number text, _phone text, _member_id uuid, _code text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions'
AS $fn$
DECLARE t jsonb; c record; v_left int;
BEGIN
  IF _member_id IS NULL THEN RETURN jsonb_build_object('status', 'no_match'); END IF;
  t := public._existing_member_code_target(_club_id, _email, _number, _phone, _member_id);
  IF t->>'status' <> 'ok' THEN RETURN jsonb_build_object('status', t->>'status'); END IF;
  SELECT * INTO c FROM public.member_signup_codes
   WHERE club_member_id = _member_id AND consumed_at IS NULL
   ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  IF c.id IS NULL OR c.expires_at < now() THEN RETURN jsonb_build_object('status', 'expired'); END IF;
  IF c.attempts >= 5 THEN RETURN jsonb_build_object('status', 'locked'); END IF;
  UPDATE public.member_signup_codes SET attempts = attempts + 1 WHERE id = c.id;
  IF coalesce(_code, '') ~ '^[0-9]{6}$' AND c.code_hash = crypt(_code, c.code_hash) THEN
    RETURN jsonb_build_object('status', 'ok', 'code_id', c.id, 'member_id', _member_id, 'name', t->>'name');
  END IF;
  v_left := 4 - c.attempts;
  RETURN jsonb_build_object('status', CASE WHEN v_left <= 0 THEN 'locked' ELSE 'wrong' END, 'tries_left', greatest(v_left, 0));
END;
$fn$;

-- Uses the code and links the new login to the verified member only.
CREATE OR REPLACE FUNCTION public.existing_member_code_finish(_code_id uuid, _member_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $fn$
DECLARE v_ok boolean;
BEGIN
  UPDATE public.member_signup_codes SET consumed_at = now()
   WHERE id = _code_id AND club_member_id = _member_id AND consumed_at IS NULL;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE public.club_members SET user_id = _user_id, updated_at = now()
   WHERE id = _member_id AND user_id IS NULL;
  SELECT (cm.user_id = _user_id) INTO v_ok FROM public.club_members cm WHERE cm.id = _member_id;
  RETURN coalesce(v_ok, false);
END;
$fn$;

REVOKE ALL ON FUNCTION public._existing_member_code_target(uuid, text, text, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.existing_member_code_issue(uuid, text, text, text, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.existing_member_code_check(uuid, text, text, text, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.existing_member_code_finish(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._existing_member_code_target(uuid, text, text, text, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.existing_member_code_issue(uuid, text, text, text, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.existing_member_code_check(uuid, text, text, text, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.existing_member_code_finish(uuid, uuid, uuid) TO service_role;