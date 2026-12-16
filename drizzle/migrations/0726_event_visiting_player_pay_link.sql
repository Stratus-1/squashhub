ALTER TABLE public.club_event_guest_payments ADD COLUMN IF NOT EXISTS stitch_session_id uuid;
CREATE UNIQUE INDEX IF NOT EXISTS club_event_guest_payments_session_uidx
  ON public.club_event_guest_payments (stitch_session_id) WHERE stitch_session_id IS NOT NULL;
ALTER TABLE public.club_event_guest_payments DROP CONSTRAINT IF EXISTS club_event_guest_payments_method_check;
ALTER TABLE public.club_event_guest_payments ADD CONSTRAINT club_event_guest_payments_method_check
  CHECK (method = ANY (ARRAY['cash'::text, 'eft'::text, 'other'::text, 'card'::text]));

CREATE TABLE IF NOT EXISTS public.club_event_guest_pay_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  organiser_user_id uuid NOT NULL,
  guest_member_id uuid NOT NULL REFERENCES public.club_members(id) ON DELETE CASCADE,
  token text NOT NULL UNIQUE DEFAULT replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (club_id, organiser_user_id, guest_member_id)
);
GRANT ALL ON public.club_event_guest_pay_links TO service_role;
ALTER TABLE public.club_event_guest_pay_links ENABLE ROW LEVEL SECURITY;

-- The organiser's member account that carries this visiting player's light-fee shares.
CREATE OR REPLACE FUNCTION public._event_guest_pay_target(_club uuid, _organiser uuid, _guest uuid)
 RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT m.id FROM public.club_members m
  WHERE m.club_id = _club AND m.status::text = 'active' AND m.id = COALESCE(
    (SELECT s.charged_to_member_id FROM public.club_event_light_guest_shares s
       JOIN public.club_events e ON e.id = s.event_id
      WHERE e.club_id = _club AND e.created_by = _organiser AND s.guest_member_id = _guest AND s.charged_to_member_id IS NOT NULL
      ORDER BY s.created_at DESC LIMIT 1),
    (SELECT COALESCE(e.booked_by_member_id,
              (SELECT o.id FROM public.club_members o WHERE o.club_id = _club AND o.user_id = _organiser AND o.status::text = 'active' ORDER BY o.joined_at LIMIT 1))
       FROM public.club_events e JOIN public.club_event_guests g ON g.event_id = e.id
      WHERE e.club_id = _club AND e.created_by = _organiser AND g.guest_member_id = _guest
      ORDER BY g.created_at DESC LIMIT 1));
$function$;
REVOKE ALL ON FUNCTION public._event_guest_pay_target(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;

-- Organiser only: the private link for one of his visiting players (created on first use, then stable).
CREATE OR REPLACE FUNCTION public.event_guest_pay_link(_event_id uuid, _guest_member_id uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE ce public.club_events; v_token text; v_sub text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Please log in again'; END IF;
  SELECT * INTO ce FROM public.club_events WHERE id = _event_id;
  IF ce.id IS NULL OR ce.created_by <> auth.uid() THEN RAISE EXCEPTION 'Only the event organiser can share a visiting player''s payment link'; END IF;
  IF NOT EXISTS (
      SELECT 1 FROM public.club_event_guests g JOIN public.club_events e ON e.id = g.event_id
      WHERE g.guest_member_id = _guest_member_id AND e.club_id = ce.club_id AND e.created_by = auth.uid())
     AND NOT EXISTS (
      SELECT 1 FROM public.club_event_light_guest_shares s JOIN public.club_events e ON e.id = s.event_id
      WHERE s.guest_member_id = _guest_member_id AND e.club_id = ce.club_id AND e.created_by = auth.uid()) THEN
    RAISE EXCEPTION 'This player is not a visiting player on your events';
  END IF;
  INSERT INTO public.club_event_guest_pay_links (club_id, organiser_user_id, guest_member_id)
  VALUES (ce.club_id, auth.uid(), _guest_member_id)
  ON CONFLICT (club_id, organiser_user_id, guest_member_id) DO NOTHING;
  SELECT l.token INTO v_token FROM public.club_event_guest_pay_links l
  WHERE l.club_id = ce.club_id AND l.organiser_user_id = auth.uid() AND l.guest_member_id = _guest_member_id;
  SELECT c.subdomain INTO v_sub FROM public.clubs c WHERE c.id = ce.club_id;
  RETURN jsonb_build_object('token', v_token, 'subdomain', v_sub);
END $function$;
REVOKE ALL ON FUNCTION public.event_guest_pay_link(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.event_guest_pay_link(uuid, uuid) TO authenticated, service_role;

-- No login: the link holder sees only this one player's lines with this organiser.
CREATE OR REPLACE FUNCTION public.event_guest_pay_view(p_token text)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE l public.club_event_guest_pay_links; v_name text; v_home text; v_target uuid; v_lines jsonb;
BEGIN
  IF p_token IS NULL OR p_token !~ '^[a-f0-9]{64}$' THEN RETURN jsonb_build_object('state', 'invalid'); END IF;
  SELECT * INTO l FROM public.club_event_guest_pay_links WHERE token = p_token;
  IF l.id IS NULL THEN RETURN jsonb_build_object('state', 'invalid'); END IF;
  SELECT x.guest_name, x.home_club_name INTO v_name, v_home FROM (
    SELECT g.guest_name, g.home_club_name, g.created_at FROM public.club_event_guests g JOIN public.club_events e ON e.id = g.event_id
     WHERE g.guest_member_id = l.guest_member_id AND e.club_id = l.club_id AND e.created_by = l.organiser_user_id
    UNION ALL
    SELECT s.guest_name, s.home_club_name, s.created_at FROM public.club_event_light_guest_shares s JOIN public.club_events e ON e.id = s.event_id
     WHERE s.guest_member_id = l.guest_member_id AND e.club_id = l.club_id AND e.created_by = l.organiser_user_id
  ) x ORDER BY x.created_at DESC LIMIT 1;
  IF v_name IS NULL THEN RETURN jsonb_build_object('state', 'invalid'); END IF;
  v_target := public._event_guest_pay_target(l.club_id, l.organiser_user_id, l.guest_member_id);
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', t.id, 'kind', t.kind, 'date', t.day, 'amount', t.amount,
           'label', t.label, 'method', t.method) ORDER BY t.day, t.created_at), '[]'::jsonb)
  INTO v_lines FROM (
    SELECT s.id, 'share'::text AS kind, s.occurrence_date AS day, s.amount, e.title AS label, NULL::text AS method, s.created_at
    FROM public.club_event_light_guest_shares s JOIN public.club_events e ON e.id = s.event_id
    WHERE s.guest_member_id = l.guest_member_id AND e.club_id = l.club_id AND e.created_by = l.organiser_user_id
    UNION ALL
    SELECT p.id, 'payment', p.paid_on, p.amount, NULL, p.method, p.created_at
    FROM public.club_event_guest_payments p
    WHERE p.guest_member_id = l.guest_member_id AND p.club_id = l.club_id AND p.organiser_user_id = l.organiser_user_id
  ) t;
  RETURN jsonb_build_object('state', 'ok', 'guest_name', v_name, 'home_club_name', v_home,
    'club_name', (SELECT c.name FROM public.clubs c WHERE c.id = l.club_id),
    'organiser_name', (SELECT m.name FROM public.club_members m WHERE m.id = v_target),
    'can_pay', v_target IS NOT NULL, 'min_amount', 10, 'max_amount', 2000, 'lines', v_lines);
END $function$;
REVOKE ALL ON FUNCTION public.event_guest_pay_view(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.event_guest_pay_view(text) TO anon, authenticated, service_role;

-- Payment function only: who receives a payment made through this link.
CREATE OR REPLACE FUNCTION public.event_guest_pay_context(p_token text)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE l public.club_event_guest_pay_links; v jsonb; v_target uuid;
BEGIN
  v := public.event_guest_pay_view(p_token);
  IF v->>'state' <> 'ok' THEN RETURN jsonb_build_object('ok', false, 'error', 'This payment link is not valid.'); END IF;
  SELECT * INTO l FROM public.club_event_guest_pay_links WHERE token = p_token;
  v_target := public._event_guest_pay_target(l.club_id, l.organiser_user_id, l.guest_member_id);
  IF v_target IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'Online payment is not available for this organiser. Please pay the organiser directly.'); END IF;
  RETURN jsonb_build_object('ok', true, 'club_id', l.club_id, 'club_member_id', v_target,
    'user_id', (SELECT m.user_id FROM public.club_members m WHERE m.id = v_target),
    'organiser_user_id', l.organiser_user_id, 'guest_member_id', l.guest_member_id,
    'guest_name', v->>'guest_name', 'home_club_name', COALESCE(v->>'home_club_name', ''),
    'description', left('Visiting player payment – ' || (v->>'guest_name') || COALESCE(' (' || NULLIF(v->>'home_club_name', '') || ')', ''), 120));
END $function$;
REVOKE ALL ON FUNCTION public.event_guest_pay_context(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.event_guest_pay_context(text) TO service_role;

-- A completed online payment made through a visiting player's link is written into the record book once.
CREATE OR REPLACE FUNCTION public._event_guest_pay_record()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE m jsonb := NEW.metadata->'event_guest_pay';
BEGIN
  IF m IS NULL OR COALESCE(NEW.is_test, false) THEN RETURN NEW; END IF;
  BEGIN
    INSERT INTO public.club_event_guest_payments
      (club_id, organiser_user_id, guest_member_id, guest_name, home_club_name, amount, paid_on, method, note, stitch_session_id)
    VALUES (NEW.club_id, (m->>'organiser_user_id')::uuid, (m->>'guest_member_id')::uuid, COALESCE(m->>'guest_name', 'Visiting player'),
            COALESCE(m->>'home_club_name', ''), round(NEW.amount, 2), (now() AT TIME ZONE 'Africa/Johannesburg')::date, 'card',
            'Paid online into the organiser''s account', NEW.id)
    ON CONFLICT (stitch_session_id) WHERE stitch_session_id IS NOT NULL DO NOTHING;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'visiting player payment % not written to the record book: %', NEW.id, SQLERRM;
  END;
  RETURN NEW;
END $function$;
REVOKE ALL ON FUNCTION public._event_guest_pay_record() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS event_guest_pay_record ON public.stitch_payment_sessions;
CREATE TRIGGER event_guest_pay_record AFTER UPDATE OF status ON public.stitch_payment_sessions
  FOR EACH ROW WHEN (NEW.status = 'completed' AND OLD.status IS DISTINCT FROM 'completed' AND NEW.metadata ? 'event_guest_pay')
  EXECUTE FUNCTION public._event_guest_pay_record();

CREATE OR REPLACE FUNCTION public.event_guest_payment_remove(_payment_id uuid)
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Please log in again'; END IF;
  IF EXISTS (SELECT 1 FROM public.club_event_guest_payments WHERE id = _payment_id AND organiser_user_id = auth.uid() AND stitch_session_id IS NOT NULL) THEN
    RAISE EXCEPTION 'An online payment cannot be removed: the money is on your member account';
  END IF;
  DELETE FROM public.club_event_guest_payments WHERE id = _payment_id AND organiser_user_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment not found'; END IF;
  RETURN true;
END $function$;