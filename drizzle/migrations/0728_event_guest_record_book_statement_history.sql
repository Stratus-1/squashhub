-- A deleted historical event day must not erase the organiser's visitor record.
-- Read only explicit, confirmed visitor charges on that organiser's own member account.
CREATE OR REPLACE FUNCTION public._event_guest_statement_shares(_club uuid, _organiser uuid)
 RETURNS TABLE(id uuid, guest_member_id uuid, guest_name text, home_club_name text,
               occurrence_date date, amount numeric, label text, created_at timestamptz)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT t.id, vm.id, vm.name, 'Visitor'::text,
         (t.confirmed_at AT TIME ZONE 'Africa/Johannesburg')::date,
         t.amount,
         COALESCE(substring(t.description from '^Court lights – (.+) \([0-9]{2} [A-Za-z]{3} [0-9]{4}\) – for '), 'Event'),
         t.created_at
  FROM public.member_credit_transactions t
  JOIN public.club_members om ON om.id = t.club_member_id AND om.club_id = t.club_id AND om.user_id = _organiser
  JOIN public.club_members vm ON vm.club_id = t.club_id AND vm.role::text = 'visitor'
    AND lower(btrim(vm.name)) = lower(btrim(substring(t.description from ' – for (.+) \([^()]*\)$')))
  WHERE t.club_id = _club
    AND t.type = 'credit' AND t.status = 'confirmed'
    AND t.description ~* ' – for .+ \(visitor\)$'
    AND t.reference ~ '^event-lights:[0-9a-fA-F-]{36}$'
    AND (SELECT count(*) FROM public.club_members same
         WHERE same.club_id = t.club_id AND same.role::text = 'visitor'
           AND lower(btrim(same.name)) = lower(btrim(vm.name))) = 1
    AND NOT EXISTS (
      SELECT 1 FROM public.club_event_light_guest_shares s
      WHERE s.guest_member_id = vm.id
        AND s.instance_id = substring(t.reference from 14)::uuid
    );
$function$;
REVOKE ALL ON FUNCTION public._event_guest_statement_shares(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._event_guest_statement_shares(uuid, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.event_guest_ledger(_event_id uuid)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE ce public.club_events; v_players jsonb; v_owner uuid; v_is_owner boolean;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Please log in again'; END IF;
  SELECT * INTO ce FROM public.club_events WHERE id = _event_id;
  v_is_owner := ce.id IS NOT NULL AND ce.created_by = auth.uid();
  IF ce.id IS NULL OR NOT (v_is_owner OR public.is_platform_admin(auth.uid())) THEN
    RETURN jsonb_build_object('organiser', false, 'can_edit', false, 'players', '[]'::jsonb);
  END IF;
  v_owner := ce.created_by;
  WITH my_events AS (
    SELECT e.id, e.title FROM public.club_events e WHERE e.club_id = ce.club_id AND e.created_by = v_owner
  ), lines AS (
    SELECT s.guest_member_id AS gm, s.guest_name AS name, s.home_club_name AS club, 'share'::text AS kind, s.id,
           s.occurrence_date AS day, s.amount, me.title AS label, NULL::text AS method, NULL::text AS note, s.created_at
    FROM public.club_event_light_guest_shares s JOIN my_events me ON me.id = s.event_id
    WHERE s.guest_member_id IS NOT NULL
    UNION ALL
    SELECT h.guest_member_id, h.guest_name, h.home_club_name, 'share', h.id,
           h.occurrence_date, h.amount, h.label, NULL, NULL, h.created_at
    FROM public._event_guest_statement_shares(ce.club_id, v_owner) h
    UNION ALL
    SELECT p.guest_member_id, p.guest_name, p.home_club_name, 'payment', p.id, p.paid_on, p.amount, NULL, p.method, p.note, p.created_at
    FROM public.club_event_guest_payments p
    WHERE p.organiser_user_id = v_owner AND p.club_id = ce.club_id
  ), people AS (
    SELECT g.guest_member_id AS gm, g.guest_name AS name, g.home_club_name AS club
    FROM public.club_event_guests g WHERE g.event_id = ce.id
    UNION
    SELECT DISTINCT ON (l.gm) l.gm, l.name, l.club FROM lines l
    WHERE l.gm NOT IN (SELECT g.guest_member_id FROM public.club_event_guests g WHERE g.event_id = ce.id)
    ORDER BY 1
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'guest_member_id', p.gm, 'name', p.name, 'club_name', p.club,
      'lines', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', l.id, 'kind', l.kind, 'date', l.day, 'amount', l.amount,
                 'label', l.label, 'method', l.method, 'note', l.note) ORDER BY l.day, l.created_at)
               FROM lines l WHERE l.gm = p.gm), '[]'::jsonb)
    ) ORDER BY p.name), '[]'::jsonb)
  INTO v_players FROM people p;
  RETURN jsonb_build_object('organiser', true, 'can_edit', v_is_owner, 'players', v_players);
END $function$;
REVOKE EXECUTE ON FUNCTION public.event_guest_ledger(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.event_guest_ledger(uuid) TO authenticated, service_role;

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
      ORDER BY g.created_at DESC LIMIT 1),
    (SELECT o.id FROM public.club_members o
      WHERE o.club_id = _club AND o.user_id = _organiser AND o.status::text = 'active'
        AND EXISTS (SELECT 1 FROM public._event_guest_statement_shares(_club, _organiser) h WHERE h.guest_member_id = _guest)
      ORDER BY o.joined_at LIMIT 1));
$function$;
REVOKE ALL ON FUNCTION public._event_guest_pay_target(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;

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
      WHERE s.guest_member_id = _guest_member_id AND e.club_id = ce.club_id AND e.created_by = auth.uid())
     AND NOT EXISTS (
      SELECT 1 FROM public._event_guest_statement_shares(ce.club_id, auth.uid()) h
      WHERE h.guest_member_id = _guest_member_id) THEN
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
    UNION ALL
    SELECT h.guest_name, h.home_club_name, h.created_at FROM public._event_guest_statement_shares(l.club_id, l.organiser_user_id) h
     WHERE h.guest_member_id = l.guest_member_id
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
    SELECT h.id, 'share', h.occurrence_date, h.amount, h.label, NULL, h.created_at
    FROM public._event_guest_statement_shares(l.club_id, l.organiser_user_id) h
    WHERE h.guest_member_id = l.guest_member_id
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

CREATE OR REPLACE FUNCTION public.event_guest_payment_add(_event_id uuid, _guest_member_id uuid, _amount numeric, _paid_on date DEFAULT NULL, _method text DEFAULT 'cash', _note text DEFAULT NULL)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE ce public.club_events; v_name text; v_club text; v_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Please log in again'; END IF;
  SELECT * INTO ce FROM public.club_events WHERE id = _event_id;
  IF ce.id IS NULL OR ce.created_by <> auth.uid() THEN RAISE EXCEPTION 'Only the event organiser can record a visiting player''s payment'; END IF;
  IF _amount IS NULL OR _amount <= 0 OR _amount > 100000 THEN RAISE EXCEPTION 'Enter an amount above zero'; END IF;
  IF COALESCE(_method, 'cash') NOT IN ('cash','eft','other') THEN RAISE EXCEPTION 'Unknown payment method'; END IF;
  IF COALESCE(_paid_on, CURRENT_DATE) > CURRENT_DATE + 1 THEN RAISE EXCEPTION 'The payment date cannot be in the future'; END IF;
  SELECT g.guest_name, g.home_club_name INTO v_name, v_club
  FROM public.club_event_guests g JOIN public.club_events e ON e.id = g.event_id
  WHERE g.guest_member_id = _guest_member_id AND e.club_id = ce.club_id AND e.created_by = auth.uid()
  ORDER BY (g.event_id = ce.id) DESC, g.created_at DESC LIMIT 1;
  IF v_name IS NULL THEN
    SELECT s.guest_name, s.home_club_name INTO v_name, v_club
    FROM public.club_event_light_guest_shares s JOIN public.club_events e ON e.id = s.event_id
    WHERE s.guest_member_id = _guest_member_id AND e.club_id = ce.club_id AND e.created_by = auth.uid()
    ORDER BY s.created_at DESC LIMIT 1;
  END IF;
  IF v_name IS NULL THEN
    SELECT h.guest_name, h.home_club_name INTO v_name, v_club
    FROM public._event_guest_statement_shares(ce.club_id, auth.uid()) h
    WHERE h.guest_member_id = _guest_member_id
    ORDER BY h.created_at DESC LIMIT 1;
  END IF;
  IF v_name IS NULL THEN RAISE EXCEPTION 'This player is not a visiting player on your events'; END IF;
  INSERT INTO public.club_event_guest_payments (club_id, organiser_user_id, guest_member_id, guest_name, home_club_name, amount, paid_on, method, note)
  VALUES (ce.club_id, auth.uid(), _guest_member_id, v_name, COALESCE(v_club, ''), round(_amount, 2), COALESCE(_paid_on, CURRENT_DATE), COALESCE(_method, 'cash'), NULLIF(left(btrim(COALESCE(_note, '')), 200), ''))
  RETURNING id INTO v_id;
  RETURN v_id;
END $function$;
REVOKE EXECUTE ON FUNCTION public.event_guest_payment_add(uuid, uuid, numeric, date, text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.event_guest_payment_add(uuid, uuid, numeric, date, text, text) TO authenticated, service_role;