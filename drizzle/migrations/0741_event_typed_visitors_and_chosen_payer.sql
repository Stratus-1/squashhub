-- Visitors typed in by the organiser (not on SquashHub) and a chosen payer for a visiting player's light fees.
CREATE TABLE public.club_event_guest_contacts (
  guest_member_id uuid PRIMARY KEY REFERENCES public.club_members(id) ON DELETE CASCADE,
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  phone text,
  email text,
  added_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- Contact details are read only inside permission-checked functions, never by the browser.
GRANT ALL ON public.club_event_guest_contacts TO service_role;
ALTER TABLE public.club_event_guest_contacts ENABLE ROW LEVEL SECURITY;
CREATE INDEX club_event_guest_contacts_club_id_idx ON public.club_event_guest_contacts (club_id);

ALTER TABLE public.club_event_guests
  ADD COLUMN paid_by_member_id uuid REFERENCES public.club_members(id) ON DELETE SET NULL,
  ADD COLUMN paid_by_name text;
CREATE INDEX club_event_guests_paid_by_member_id_idx ON public.club_event_guests (paid_by_member_id);
ALTER TABLE public.club_event_light_guest_shares ADD COLUMN for_guest_name text;

CREATE OR REPLACE FUNCTION public.event_guest_add_new(_event_id uuid, _name text, _phone text, _email text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE ce public.club_events; v_name text; v_email text; v_phone text; v_member uuid; v_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Please log in again'; END IF;
  SELECT * INTO ce FROM public.club_events WHERE id = _event_id;
  IF ce.id IS NULL THEN RAISE EXCEPTION 'Event not found'; END IF;
  IF NOT public._event_guest_can_manage(_event_id) THEN
    RAISE EXCEPTION 'Only the organiser or a club admin can add visitors to this event';
  END IF;
  v_name := regexp_replace(btrim(COALESCE(_name, '')), '\s+', ' ', 'g');
  IF char_length(v_name) < 2 OR char_length(v_name) > 80 THEN RAISE EXCEPTION 'Please give the visitor''s name'; END IF;
  v_email := lower(btrim(COALESCE(_email, '')));
  IF v_email <> '' AND (char_length(v_email) > 254 OR v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') THEN
    RAISE EXCEPTION 'That email address does not look right';
  END IF;
  v_phone := regexp_replace(COALESCE(_phone, ''), '[^0-9+]', '', 'g');
  IF v_phone <> '' AND v_phone !~ '^\+?[0-9]{7,15}$' THEN RAISE EXCEPTION 'That cell number does not look right'; END IF;
  IF v_email = '' AND v_phone = '' THEN RAISE EXCEPTION 'Please give a cell number or an email address'; END IF;

  -- The same person typed in before at this club is reused, so his balance stays in one place.
  SELECT m.id INTO v_member
  FROM public.club_members m JOIN public.club_event_guest_contacts c ON c.guest_member_id = m.id
  WHERE m.club_id = ce.club_id AND m.role::text = 'visitor' AND m.status::text = 'active'
    AND lower(btrim(m.name)) = lower(v_name)
    AND ((v_email <> '' AND c.email = v_email) OR (v_phone <> '' AND c.phone = v_phone))
  ORDER BY m.joined_at LIMIT 1;

  IF v_member IS NULL THEN
    -- A visitor record with no login, no pass and no fees. The email stays off the member
    -- record on purpose: an address typed here must never attach this record to someone's login.
    INSERT INTO public.club_members (club_id, name, role, status, billing_exempt, is_pending_approval, join_kind, join_source)
    VALUES (ce.club_id, v_name, 'visitor', 'active', true, false, 'guest', 'event_guest')
    RETURNING id INTO v_member;
  END IF;
  INSERT INTO public.club_event_guest_contacts (guest_member_id, club_id, phone, email, added_by)
  VALUES (v_member, ce.club_id, NULLIF(v_phone, ''), NULLIF(v_email, ''), auth.uid())
  ON CONFLICT (guest_member_id) DO UPDATE
    SET phone = COALESCE(EXCLUDED.phone, public.club_event_guest_contacts.phone),
        email = COALESCE(EXCLUDED.email, public.club_event_guest_contacts.email);

  INSERT INTO public.club_event_guests (club_id, event_id, guest_member_id, guest_name, home_club_name, added_by)
  VALUES (ce.club_id, ce.id, v_member, v_name, 'Visitor', auth.uid())
  ON CONFLICT (event_id, guest_member_id) DO UPDATE SET guest_name = EXCLUDED.guest_name
  RETURNING id INTO v_id;

  INSERT INTO public.audit_events (club_id, actor_user_id, entity_type, entity_id, action, reason, before_data, after_data)
  VALUES (ce.club_id, auth.uid(), 'club_event', ce.id, 'event_visitor_added',
          'Organiser added a visitor who is not on SquashHub', '{}'::jsonb,
          jsonb_build_object('guest_member_id', v_member, 'name', v_name));
  RETURN jsonb_build_object('guest_id', v_id, 'member_id', v_member, 'name', v_name, 'club_name', 'Visitor');
END $function$;
REVOKE EXECUTE ON FUNCTION public.event_guest_add_new(uuid, text, text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.event_guest_add_new(uuid, text, text, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.event_guest_set_payer(_guest_id uuid, _member_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE g public.club_event_guests; pm public.club_members;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Please log in again'; END IF;
  SELECT * INTO g FROM public.club_event_guests WHERE id = _guest_id;
  IF g.id IS NULL THEN RAISE EXCEPTION 'Visiting player not found'; END IF;
  IF NOT public._event_guest_can_manage(g.event_id) THEN
    RAISE EXCEPTION 'Only the organiser or a club admin can choose who pays for a visiting player';
  END IF;
  IF _member_id IS NULL THEN
    UPDATE public.club_event_guests SET paid_by_member_id = NULL, paid_by_name = NULL WHERE id = g.id;
    RETURN jsonb_build_object('paid_by_member_id', NULL, 'paid_by_name', NULL);
  END IF;
  SELECT * INTO pm FROM public.club_members WHERE id = _member_id;
  IF pm.id IS NULL OR pm.status::text <> 'active' OR pm.id = g.guest_member_id
     OR NOT (pm.club_id = g.club_id
             OR EXISTS (SELECT 1 FROM public.club_event_guests o WHERE o.event_id = g.event_id AND o.guest_member_id = pm.id)) THEN
    RAISE EXCEPTION 'Choose one of the players invited to this event';
  END IF;
  UPDATE public.club_event_guests SET paid_by_member_id = pm.id, paid_by_name = pm.name WHERE id = g.id;
  RETURN jsonb_build_object('paid_by_member_id', pm.id, 'paid_by_name', pm.name);
END $function$;
REVOKE EXECUTE ON FUNCTION public.event_guest_set_payer(uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.event_guest_set_payer(uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.event_lights_settle(_instance_id uuid, _attended uuid[], _attended_guests uuid[] DEFAULT '{}'::uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  i public.club_event_instances; ce public.club_events;
  v_total numeric; v_active int; v_cents bigint; v_n int; v_base bigint; v_rem bigint;
  v_attended uuid[]; v_guests uuid[]; v_visitors uuid[] := '{}'; v_payers uuid[]; v_org uuid; v_org_user uuid; v_org_paid boolean := false;
  v_settlement uuid; v_guest_cents bigint := 0; v_amt bigint; r record; v_creator_shares boolean;
  v_pm public.club_members; v_mode text; v_member_payers uuid[] := '{}'; v_payer_label text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Please log in again'; END IF;
  SELECT * INTO i FROM public.club_event_instances WHERE id = _instance_id FOR UPDATE;
  IF i.id IS NULL THEN RAISE EXCEPTION 'Event day not found'; END IF;
  SELECT * INTO ce FROM public.club_events WHERE id = i.event_id;
  IF NOT (ce.created_by = auth.uid() OR public.is_club_admin(auth.uid(), ce.club_id) OR public.is_platform_admin(auth.uid())) THEN
    RAISE EXCEPTION 'Only the organiser or a club admin can confirm attendance';
  END IF;
  IF NOT public.chairman_financial_write_allowed(ce.club_id) THEN
    RAISE EXCEPTION 'The Chairman cannot post charges. Ask the Treasurer or another admin to submit the attendance.';
  END IF;
  IF ce.light_fee_split IS DISTINCT FROM 'attendees' THEN
    RAISE EXCEPTION 'This event does not share its light fees among the players';
  END IF;
  IF i.instance_date < DATE '2026-12-11' THEN RAISE EXCEPTION 'This event day is too old to share light fees for'; END IF;
  IF EXISTS (SELECT 1 FROM public.club_event_light_settlements st WHERE st.instance_id = i.id) THEN
    RAISE EXCEPTION 'The attendance for this event day was already submitted';
  END IF;
  IF ((i.instance_date + ce.end_time) AT TIME ZONE 'Africa/Johannesburg') > now() THEN
    RAISE EXCEPTION 'This event has not ended yet';
  END IF;
  SELECT COALESCE(SUM(s.fee_charged) FILTER (WHERE s.status = 'completed'), 0), COUNT(*) FILTER (WHERE s.status = 'active')
    INTO v_total, v_active FROM public._event_instance_light_sessions(i.id) s;
  IF v_active > 0 THEN RAISE EXCEPTION 'The court lights for this event are still on. Try again once they are off.'; END IF;

  v_creator_shares := COALESCE(ce.creator_shares_light_fees, true);

  SELECT COALESCE(array_agg(DISTINCT a), '{}') INTO v_attended FROM unnest(COALESCE(_attended, '{}'::uuid[])) a;
  IF EXISTS (
    SELECT 1 FROM unnest(v_attended) a
    WHERE NOT EXISTS (SELECT 1 FROM public._event_instance_invitees(i.id) v
                      JOIN public.club_members m ON m.id = v.club_member_id AND m.club_id = ce.club_id
                      WHERE v.club_member_id = a)
  ) THEN
    RAISE EXCEPTION 'Only players invited to this event can be ticked';
  END IF;

  SELECT COALESCE(array_agg(DISTINCT a), '{}') INTO v_guests FROM unnest(COALESCE(_attended_guests, '{}'::uuid[])) a;
  IF EXISTS (
    SELECT 1 FROM unnest(v_guests) a
    WHERE NOT EXISTS (SELECT 1 FROM public.club_event_guests g WHERE g.id = a AND g.event_id = ce.id)
  ) THEN
    RAISE EXCEPTION 'Only visiting players added to this event can be ticked';
  END IF;

  v_org := COALESCE(ce.booked_by_member_id,
    (SELECT m.id FROM public.club_members m WHERE m.club_id = ce.club_id AND m.user_id = ce.created_by AND m.status::text = 'active' ORDER BY m.joined_at LIMIT 1));
  SELECT m.user_id INTO v_org_user FROM public.club_members m WHERE m.id = v_org;

  IF NOT v_creator_shares AND v_org IS NOT NULL AND v_org = ANY (v_attended) THEN
    RAISE EXCEPTION 'The event creator does not share in this event''s light fees and cannot be ticked';
  END IF;

  SELECT COALESCE(array_agg(m.id), '{}') INTO v_visitors
  FROM public.club_members m WHERE m.id = ANY (v_attended) AND m.role::text = 'visitor' AND m.id IS DISTINCT FROM v_org;

  v_payers := ARRAY(SELECT a FROM unnest(v_attended) a WHERE NOT (a = ANY (v_visitors)));
  IF cardinality(v_attended) = 0 AND cardinality(v_guests) = 0 THEN
    IF NOT v_creator_shares THEN
      RAISE EXCEPTION 'Tick at least one player. The event creator does not share in this event''s light fees.';
    END IF;
    IF v_org IS NULL THEN
      RAISE EXCEPTION 'Nobody is ticked and the organiser has no member account at this club. Tick at least one player.';
    END IF;
    v_payers := ARRAY[v_org];
    v_attended := ARRAY[v_org];
    v_org_paid := true;
  END IF;
  IF (cardinality(v_guests) > 0 OR cardinality(v_visitors) > 0) AND v_org IS NULL THEN
    RAISE EXCEPTION 'The organiser has no member account at this club to carry the visiting players'' light fees. Untick the visiting players or ask a club admin.';
  END IF;

  v_cents := round(v_total * 100);
  v_n := cardinality(v_attended) + cardinality(v_guests);
  v_base := v_cents / v_n;
  v_rem := v_cents % v_n;

  UPDATE public.club_event_instances SET light_fee_total = v_total WHERE id = i.id;
  INSERT INTO public.club_event_light_settlements
    (club_id, event_id, instance_id, occurrence_date, total, attended_member_ids, payer_member_ids, organiser_paid, settled_by)
  VALUES (ce.club_id, ce.id, i.id, i.instance_date, v_total,
          CASE WHEN v_org_paid THEN '{}'::uuid[] ELSE v_attended END,
          CASE WHEN (cardinality(v_guests) > 0 OR cardinality(v_visitors) > 0) AND NOT (v_org = ANY (v_payers)) THEN v_payers || v_org ELSE v_payers END,
          v_org_paid, auth.uid())
  RETURNING id INTO v_settlement;

  IF v_cents > 0 THEN
    FOR r IN
      SELECT x.*, row_number() OVER (ORDER BY CASE WHEN x.kind = 0 THEN 0 ELSE 1 END, x.kind, x.name, x.id) AS rn FROM (
        SELECT CASE WHEN m.id = ANY (v_visitors) THEN 2 ELSE 0 END AS kind, m.id, m.name, m.user_id,
               CASE WHEN m.id = ANY (v_visitors) THEN COALESCE(NULLIF(btrim(m.home_club_name), ''), 'Visitor') END AS club_name,
               m.id AS guest_member_id, NULL::uuid AS paid_by
          FROM public.club_members m WHERE m.id = ANY (v_attended)
        UNION ALL
        SELECT 1, g.id, g.guest_name, NULL::uuid, g.home_club_name, g.guest_member_id, g.paid_by_member_id
          FROM public.club_event_guests g WHERE g.id = ANY (v_guests)
      ) x
    LOOP
      v_amt := v_base + CASE WHEN r.rn <= v_rem THEN 1 ELSE 0 END;
      v_mode := 'organiser'; v_pm := NULL;
      IF r.kind = 1 AND r.paid_by IS NOT NULL THEN
        -- The chosen payer must still be active and on this event (an invited member or another visiting player).
        SELECT pm.* INTO v_pm FROM public.club_members pm
        WHERE pm.id = r.paid_by AND pm.status::text = 'active' AND pm.id IS DISTINCT FROM v_org
          AND ((pm.club_id = ce.club_id AND EXISTS (SELECT 1 FROM public._event_instance_invitees(i.id) v WHERE v.club_member_id = pm.id))
            OR EXISTS (SELECT 1 FROM public.club_event_guests g2 WHERE g2.event_id = ce.id AND g2.guest_member_id = pm.id AND g2.id <> r.id));
        IF v_pm.id IS NOT NULL THEN
          v_mode := CASE WHEN v_pm.club_id = ce.club_id AND v_pm.role::text <> 'visitor' THEN 'member' ELSE 'visiting' END;
        END IF;
      END IF;
      IF v_mode = 'member' THEN
        INSERT INTO public.member_credit_transactions
          (user_id, club_id, club_member_id, amount, type, method, status, confirmed_at, description, reference)
        VALUES
          (v_pm.user_id, ce.club_id, v_pm.id, v_amt / 100.0, 'credit', 'system', 'confirmed', now(),
           'Court lights – ' || ce.title || ' (' || to_char(i.instance_date, 'DD Mon YYYY') || ') – for your guest ' || r.name,
           'event-lights:' || i.id::text);
        v_member_payers := v_member_payers || v_pm.id;
      ELSIF v_mode = 'visiting' THEN
        v_payer_label := COALESCE(
          (SELECT g2.home_club_name FROM public.club_event_guests g2 WHERE g2.event_id = ce.id AND g2.guest_member_id = v_pm.id LIMIT 1),
          NULLIF(btrim(v_pm.home_club_name), ''), 'Visitor');
        v_guest_cents := v_guest_cents + v_amt;
        INSERT INTO public.member_credit_transactions
          (user_id, club_id, club_member_id, amount, type, method, status, confirmed_at, description, reference)
        VALUES
          (v_org_user, ce.club_id, v_org, v_amt / 100.0, 'credit', 'system', 'confirmed', now(),
           'Court lights – ' || ce.title || ' (' || to_char(i.instance_date, 'DD Mon YYYY') || ') – for '
              || r.name || ' (' || r.club_name || '), on the balance of ' || v_pm.name,
           'event-lights:' || i.id::text);
        INSERT INTO public.club_event_light_guest_shares
          (club_id, event_id, instance_id, settlement_id, guest_id, guest_member_id, guest_name, home_club_name, for_guest_name, occurrence_date, amount, charged_to_member_id)
        VALUES (ce.club_id, ce.id, i.id, v_settlement, r.id, v_pm.id, v_pm.name, v_payer_label, r.name, i.instance_date, v_amt / 100.0, v_org);
      ELSIF r.kind = 0 THEN
        INSERT INTO public.member_credit_transactions
          (user_id, club_id, club_member_id, amount, type, method, status, confirmed_at, description, reference)
        VALUES
          (r.user_id, ce.club_id, r.id, v_amt / 100.0, 'credit', 'system', 'confirmed', now(),
           'Court lights – ' || ce.title || ' (' || to_char(i.instance_date, 'DD Mon YYYY') || ')'
             || CASE WHEN v_org_paid THEN ' – organiser' ELSE ' – shared by ' || v_n END,
           'event-lights:' || i.id::text);
      ELSE
        v_guest_cents := v_guest_cents + v_amt;
        INSERT INTO public.member_credit_transactions
          (user_id, club_id, club_member_id, amount, type, method, status, confirmed_at, description, reference)
        VALUES
          (v_org_user, ce.club_id, v_org, v_amt / 100.0, 'credit', 'system', 'confirmed', now(),
           'Court lights – ' || ce.title || ' (' || to_char(i.instance_date, 'DD Mon YYYY') || ') – for '
              || r.name || ' (' || CASE WHEN r.kind = 2 THEN 'visitor' ELSE r.club_name END || ')',
           'event-lights:' || i.id::text);
        INSERT INTO public.club_event_light_guest_shares
          (club_id, event_id, instance_id, settlement_id, guest_id, guest_member_id, guest_name, home_club_name, occurrence_date, amount, charged_to_member_id)
        VALUES (ce.club_id, ce.id, i.id, v_settlement, CASE WHEN r.kind = 1 THEN r.id END, r.guest_member_id, r.name, r.club_name, i.instance_date, v_amt / 100.0, v_org);
      END IF;
    END LOOP;
    IF cardinality(v_member_payers) > 0 THEN
      UPDATE public.club_event_light_settlements st
         SET payer_member_ids = st.payer_member_ids || ARRAY(SELECT DISTINCT x FROM unnest(v_member_payers) x WHERE NOT (x = ANY (st.payer_member_ids)))
       WHERE st.id = v_settlement;
    END IF;
  END IF;

  INSERT INTO public.audit_events (club_id, actor_user_id, entity_type, entity_id, action, reason, before_data, after_data)
  VALUES (ce.club_id, auth.uid(), 'club_event_instance', i.id, 'event_light_fees_settled',
          'Organiser confirmed final attendance', '{}'::jsonb,
          jsonb_build_object('total', v_total, 'payers', v_n, 'organiser_paid', v_org_paid, 'creator_shares', v_creator_shares,
                             'visiting_players', cardinality(v_guests) + cardinality(v_visitors), 'visiting_total', v_guest_cents / 100.0));
  RETURN jsonb_build_object('ok', true, 'total', v_total, 'payers', v_n, 'organiser_paid', v_org_paid,
                            'visiting_players', cardinality(v_guests) + cardinality(v_visitors), 'visiting_total', v_guest_cents / 100.0);
END $function$;

CREATE OR REPLACE FUNCTION public.event_guest_ledger(_event_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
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
           s.occurrence_date AS day, s.amount, me.title || COALESCE(' – for ' || s.for_guest_name, '') AS label, NULL::text AS method, NULL::text AS note, s.created_at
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
    SELECT g.guest_member_id AS gm, g.guest_name AS name, g.home_club_name AS club, g.paid_by_name AS paid_by
    FROM public.club_event_guests g WHERE g.event_id = ce.id
    UNION
    SELECT DISTINCT ON (l.gm) l.gm, l.name, l.club, NULL::text FROM lines l
    WHERE l.gm NOT IN (SELECT g.guest_member_id FROM public.club_event_guests g WHERE g.event_id = ce.id)
    ORDER BY 1
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'guest_member_id', p.gm, 'name', p.name, 'club_name', p.club, 'paid_by_name', p.paid_by,
      'lines', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', l.id, 'kind', l.kind, 'date', l.day, 'amount', l.amount,
                 'label', l.label, 'method', l.method, 'note', l.note) ORDER BY l.day, l.created_at)
               FROM lines l WHERE l.gm = p.gm), '[]'::jsonb)
    ) ORDER BY p.name), '[]'::jsonb)
  INTO v_players FROM people p;
  RETURN jsonb_build_object('organiser', true, 'can_edit', v_is_owner, 'players', v_players);
END $function$;

CREATE OR REPLACE FUNCTION public.event_guest_pay_view(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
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
    SELECT s.id, 'share'::text AS kind, s.occurrence_date AS day, s.amount, e.title || COALESCE(' – for ' || s.for_guest_name, '') AS label, NULL::text AS method, s.created_at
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

CREATE OR REPLACE FUNCTION public.event_lights_attendance(_instance_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE i public.club_event_instances; ce public.club_events; v_total numeric; v_active int; v_members jsonb; v_guests jsonb; v_org uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Please log in again'; END IF;
  SELECT * INTO i FROM public.club_event_instances WHERE id = _instance_id;
  IF i.id IS NULL THEN RAISE EXCEPTION 'Event day not found'; END IF;
  SELECT * INTO ce FROM public.club_events WHERE id = i.event_id;
  IF NOT (ce.created_by = auth.uid() OR public.is_club_admin(auth.uid(), ce.club_id) OR public.is_platform_admin(auth.uid())) THEN
    RAISE EXCEPTION 'Only the organiser or a club admin can confirm attendance';
  END IF;
  SELECT COALESCE(SUM(s.fee_charged) FILTER (WHERE s.status = 'completed'), 0), COUNT(*) FILTER (WHERE s.status = 'active')
    INTO v_total, v_active FROM public._event_instance_light_sessions(i.id) s;
  v_org := COALESCE(ce.booked_by_member_id,
    (SELECT m.id FROM public.club_members m WHERE m.club_id = ce.club_id AND m.user_id = ce.created_by AND m.status::text = 'active' ORDER BY m.joined_at LIMIT 1));
  SELECT COALESCE(jsonb_agg(jsonb_build_object('member_id', m.id, 'name', m.name, 'status', v.status, 'visitor', m.role::text = 'visitor') ORDER BY m.name), '[]'::jsonb)
    INTO v_members
  FROM public._event_instance_invitees(i.id) v
  JOIN public.club_members m ON m.id = v.club_member_id AND m.club_id = ce.club_id
  WHERE ce.creator_shares_light_fees OR m.id IS DISTINCT FROM v_org;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('guest_id', g.id, 'name', g.guest_name, 'club_name', g.home_club_name, 'paid_by_name', g.paid_by_name, 'status', COALESCE(r.status, 'invited')) ORDER BY g.guest_name, g.id), '[]'::jsonb)
    INTO v_guests
  FROM public.club_event_guests g
  LEFT JOIN public.club_event_guest_rsvps r ON r.guest_id = g.id AND r.instance_id = i.id
  WHERE g.event_id = ce.id;
  RETURN jsonb_build_object(
    'instance_id', i.id, 'event_id', ce.id, 'title', ce.title, 'date', i.instance_date,
    'total', v_total, 'lights_on', v_active > 0,
    'settled', EXISTS (SELECT 1 FROM public.club_event_light_settlements st WHERE st.instance_id = i.id),
    'organiser_member_id', v_org,
    'organiser_name', (SELECT name FROM public.club_members WHERE id = v_org),
    'creator_shares', ce.creator_shares_light_fees,
    'members', v_members,
    'guests', v_guests);
END $function$;

CREATE OR REPLACE FUNCTION public.event_guest_invite_status(_event_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE e public.club_events%ROWTYPE; i public.club_event_instances%ROWTYPE; v jsonb;
BEGIN
  IF NOT public._event_guest_can_manage(_event_id) THEN RAISE EXCEPTION 'Only the organiser or a club admin can invite visiting players'; END IF;
  SELECT * INTO e FROM public.club_events WHERE id = _event_id;
  SELECT * INTO i FROM public.club_event_instances
   WHERE event_id = e.id AND status = 'scheduled' AND e.status = 'active'
     AND (instance_date + e.start_time) AT TIME ZONE 'Africa/Johannesburg' > now()
   ORDER BY instance_date LIMIT 1;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('guest_id', g.id, 'name', g.guest_name, 'club_name', g.home_club_name,
      'has_email', EXISTS (SELECT 1 FROM public.club_members m WHERE m.id = g.guest_member_id AND m.status::text = 'active' AND NULLIF(btrim(m.email), '') IS NOT NULL)
        OR EXISTS (SELECT 1 FROM public.club_event_guest_contacts c WHERE c.guest_member_id = g.guest_member_id AND NULLIF(btrim(c.email), '') IS NOT NULL),
      'status', r.status, 'invited_at', r.invited_at) ORDER BY g.guest_name, g.id), '[]'::jsonb)
    INTO v
  FROM public.club_event_guests g
  LEFT JOIN public.club_event_guest_rsvps r ON r.guest_id = g.id AND r.instance_id = i.id
  WHERE g.event_id = e.id;
  RETURN jsonb_build_object('event_id', e.id, 'club_id', e.club_id, 'title', e.title, 'instance_id', i.id, 'instance_date', i.instance_date,
    'start_time', e.start_time, 'guests', v);
END $function$;

CREATE OR REPLACE FUNCTION public.issue_event_guest_invitation_link(p_guest_id uuid, p_instance_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE g public.club_event_guests%ROWTYPE; e public.club_events%ROWTYPE; i public.club_event_instances%ROWTYPE;
  c public.clubs%ROWTYPE; v_email text; t text; expiry timestamptz; s text;
BEGIN
  SELECT * INTO g FROM public.club_event_guests WHERE id = p_guest_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invitation unavailable'; END IF;
  SELECT * INTO e FROM public.club_events WHERE id = g.event_id AND club_id = g.club_id AND status = 'active';
  IF NOT FOUND THEN RAISE EXCEPTION 'Invitation unavailable'; END IF;
  SELECT * INTO i FROM public.club_event_instances WHERE id = p_instance_id AND event_id = e.id AND status = 'scheduled';
  IF NOT FOUND THEN RAISE EXCEPTION 'Invitation unavailable'; END IF;
  expiry := (i.instance_date + e.start_time) AT TIME ZONE 'Africa/Johannesburg';
  IF expiry <= now() THEN RAISE EXCEPTION 'Invitation closed'; END IF;
  SELECT NULLIF(btrim(m.email), '') INTO v_email FROM public.club_members m
   WHERE m.id = g.guest_member_id AND m.status::text = 'active';
  IF v_email IS NULL THEN
    SELECT NULLIF(btrim(c.email), '') INTO v_email FROM public.club_event_guest_contacts c WHERE c.guest_member_id = g.guest_member_id;
  END IF;
  IF v_email IS NULL THEN RETURN jsonb_build_object('state', 'no_email'); END IF;
  INSERT INTO public.club_event_guest_rsvps (guest_id, instance_id, invited_at) VALUES (g.id, i.id, now())
    ON CONFLICT (guest_id, instance_id) DO UPDATE SET invited_at = now()
    RETURNING status INTO s;
  SELECT * INTO c FROM public.clubs WHERE id = e.club_id;
  t := encode(sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text, 'UTF8')), 'hex');
  INSERT INTO public.event_invitation_links (token_hash, club_id, event_id, instance_id, club_member_id, guest_id, expires_at)
    VALUES (encode(sha256(convert_to(t, 'UTF8')), 'hex'), e.club_id, e.id, i.id, g.guest_member_id, g.id, expiry);
  RETURN jsonb_build_object('state', 'ok', 'token', t, 'subdomain', c.subdomain, 'email', v_email, 'name', g.guest_name,
    'title', e.title, 'instance_date', i.instance_date, 'start_time', e.start_time, 'club_name', c.name, 'club_id', c.id, 'status', s);
END $function$;

