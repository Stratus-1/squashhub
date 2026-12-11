CREATE TABLE public.club_event_guests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES public.club_events(id) ON DELETE CASCADE,
  guest_member_id uuid NOT NULL REFERENCES public.club_members(id) ON DELETE CASCADE,
  guest_name text NOT NULL,
  home_club_name text NOT NULL,
  added_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, guest_member_id)
);
CREATE INDEX club_event_guests_club_id_idx ON public.club_event_guests (club_id);
CREATE INDEX club_event_guests_guest_member_id_idx ON public.club_event_guests (guest_member_id);
GRANT SELECT ON public.club_event_guests TO authenticated;
GRANT ALL ON public.club_event_guests TO service_role;
ALTER TABLE public.club_event_guests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Host club can view event visiting players" ON public.club_event_guests
  FOR SELECT TO authenticated
  USING ((select public.is_club_member((select auth.uid()), club_id))
      OR (select public.is_club_admin((select auth.uid()), club_id))
      OR (select public.is_platform_admin((select auth.uid()))));

CREATE TABLE public.club_event_light_guest_shares (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES public.club_events(id) ON DELETE CASCADE,
  instance_id uuid NOT NULL REFERENCES public.club_event_instances(id) ON DELETE CASCADE,
  settlement_id uuid NOT NULL REFERENCES public.club_event_light_settlements(id) ON DELETE CASCADE,
  guest_id uuid REFERENCES public.club_event_guests(id) ON DELETE SET NULL,
  guest_name text NOT NULL,
  home_club_name text NOT NULL,
  occurrence_date date NOT NULL,
  amount numeric NOT NULL,
  charged_to_member_id uuid NOT NULL REFERENCES public.club_members(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX club_event_light_guest_shares_event_idx ON public.club_event_light_guest_shares (event_id, occurrence_date);
CREATE INDEX club_event_light_guest_shares_club_idx ON public.club_event_light_guest_shares (club_id);
CREATE INDEX club_event_light_guest_shares_instance_idx ON public.club_event_light_guest_shares (instance_id);
CREATE INDEX club_event_light_guest_shares_settlement_idx ON public.club_event_light_guest_shares (settlement_id);
CREATE INDEX club_event_light_guest_shares_guest_idx ON public.club_event_light_guest_shares (guest_id);
CREATE INDEX club_event_light_guest_shares_charged_idx ON public.club_event_light_guest_shares (charged_to_member_id);
GRANT SELECT ON public.club_event_light_guest_shares TO authenticated;
GRANT ALL ON public.club_event_light_guest_shares TO service_role;
ALTER TABLE public.club_event_light_guest_shares ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Organisers and admins can view visiting players light fees" ON public.club_event_light_guest_shares
  FOR SELECT TO authenticated
  USING ((select public.is_club_admin((select auth.uid()), club_id))
      OR (select public.is_platform_admin((select auth.uid())))
      OR EXISTS (SELECT 1 FROM public.club_events ce WHERE ce.id = club_event_light_guest_shares.event_id AND ce.created_by = (select auth.uid())));

-- Who may manage an event's visiting players.
CREATE OR REPLACE FUNCTION public._event_guest_can_manage(_event_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.club_events ce
    WHERE ce.id = _event_id
      AND (ce.created_by = auth.uid()
           OR public.is_club_admin_or_permitted(auth.uid(), ce.club_id, 'events')
           OR public.is_platform_admin(auth.uid())))
$$;
REVOKE ALL ON FUNCTION public._event_guest_can_manage(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._event_guest_can_manage(uuid) TO authenticated, service_role;

-- Name + club only, for people who may organise events at the host club.
CREATE OR REPLACE FUNCTION public.event_guest_search(_club_id uuid, _q text)
RETURNS TABLE(member_id uuid, name text, club_name text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_q text := btrim(COALESCE(_q, '')); v_like text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Please log in again'; END IF;
  IF NOT (public.is_platform_admin(auth.uid())
          OR public.is_club_admin_or_permitted(auth.uid(), _club_id, 'events')
          OR EXISTS (SELECT 1 FROM public.club_members me
                     WHERE me.club_id = _club_id AND me.user_id = auth.uid()
                       AND me.status::text = 'active' AND me.role::text <> 'visitor')) THEN
    RAISE EXCEPTION 'Only members of this club can look up players from other clubs';
  END IF;
  IF char_length(v_q) < 3 THEN RETURN; END IF;
  v_like := replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_');
  RETURN QUERY
    SELECT m.id, m.name, c.name
    FROM public.club_members m
    JOIN public.clubs c ON c.id = m.club_id
    WHERE m.club_id <> _club_id
      AND m.status::text = 'active'
      AND m.role::text <> 'visitor'
      AND COALESCE(m.billing_exempt, false) = false
      AND COALESCE(m.name, '') <> ''
      AND m.name ILIKE '%' || v_like || '%'
    ORDER BY (m.name ILIKE v_like || '%') DESC, m.name, c.name
    LIMIT 15;
END $$;
REVOKE ALL ON FUNCTION public.event_guest_search(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.event_guest_search(uuid, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.event_guest_add(_event_id uuid, _member_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE ce public.club_events; m public.club_members; v_club text; v_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Please log in again'; END IF;
  SELECT * INTO ce FROM public.club_events WHERE id = _event_id;
  IF ce.id IS NULL THEN RAISE EXCEPTION 'Event not found'; END IF;
  IF NOT public._event_guest_can_manage(_event_id) THEN
    RAISE EXCEPTION 'Only the organiser or a club admin can add players from other clubs';
  END IF;
  SELECT * INTO m FROM public.club_members WHERE id = _member_id;
  IF m.id IS NULL OR m.status::text <> 'active' OR m.role::text = 'visitor' THEN
    RAISE EXCEPTION 'That player is not an active member of a club on SquashHub';
  END IF;
  IF m.club_id = ce.club_id THEN
    RAISE EXCEPTION 'That player is a member of this club. Add him from the member list instead.';
  END IF;
  SELECT name INTO v_club FROM public.clubs WHERE id = m.club_id;
  INSERT INTO public.club_event_guests (club_id, event_id, guest_member_id, guest_name, home_club_name, added_by)
  VALUES (ce.club_id, ce.id, m.id, m.name, COALESCE(v_club, 'Other club'), auth.uid())
  ON CONFLICT (event_id, guest_member_id) DO UPDATE SET guest_name = EXCLUDED.guest_name, home_club_name = EXCLUDED.home_club_name
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('guest_id', v_id, 'member_id', m.id, 'name', m.name, 'club_name', COALESCE(v_club, 'Other club'));
END $$;
REVOKE ALL ON FUNCTION public.event_guest_add(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.event_guest_add(uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.event_guest_remove(_guest_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE g public.club_event_guests;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Please log in again'; END IF;
  SELECT * INTO g FROM public.club_event_guests WHERE id = _guest_id;
  IF g.id IS NULL THEN RETURN; END IF;
  IF NOT public._event_guest_can_manage(g.event_id) THEN
    RAISE EXCEPTION 'Only the organiser or a club admin can remove players from other clubs';
  END IF;
  DELETE FROM public.club_event_guests WHERE id = g.id;
END $$;
REVOKE ALL ON FUNCTION public.event_guest_remove(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.event_guest_remove(uuid) TO authenticated, service_role;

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
  SELECT COALESCE(jsonb_agg(jsonb_build_object('member_id', m.id, 'name', m.name, 'status', v.status) ORDER BY m.name), '[]'::jsonb)
    INTO v_members
  FROM public._event_instance_invitees(i.id) v
  JOIN public.club_members m ON m.id = v.club_member_id AND m.club_id = ce.club_id;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('guest_id', g.id, 'name', g.guest_name, 'club_name', g.home_club_name) ORDER BY g.guest_name, g.id), '[]'::jsonb)
    INTO v_guests
  FROM public.club_event_guests g WHERE g.event_id = ce.id;
  v_org := COALESCE(ce.booked_by_member_id,
    (SELECT m.id FROM public.club_members m WHERE m.club_id = ce.club_id AND m.user_id = ce.created_by AND m.status::text = 'active' ORDER BY m.joined_at LIMIT 1));
  RETURN jsonb_build_object(
    'instance_id', i.id, 'event_id', ce.id, 'title', ce.title, 'date', i.instance_date,
    'total', v_total, 'lights_on', v_active > 0,
    'settled', EXISTS (SELECT 1 FROM public.club_event_light_settlements st WHERE st.instance_id = i.id),
    'organiser_member_id', v_org,
    'organiser_name', (SELECT name FROM public.club_members WHERE id = v_org),
    'members', v_members,
    'guests', v_guests);
END $function$;

DROP FUNCTION IF EXISTS public.event_lights_settle(uuid, uuid[]);

CREATE OR REPLACE FUNCTION public.event_lights_settle(_instance_id uuid, _attended uuid[], _attended_guests uuid[] DEFAULT '{}'::uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  i public.club_event_instances; ce public.club_events;
  v_total numeric; v_active int; v_cents bigint; v_n int; v_base bigint; v_rem bigint;
  v_attended uuid[]; v_guests uuid[]; v_payers uuid[]; v_org uuid; v_org_user uuid; v_org_paid boolean := false;
  v_settlement uuid; v_guest_cents bigint := 0; v_amt bigint; r record;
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

  v_payers := v_attended;
  IF cardinality(v_attended) = 0 AND cardinality(v_guests) = 0 THEN
    IF v_org IS NULL THEN
      RAISE EXCEPTION 'Nobody is ticked and the organiser has no member account at this club. Tick at least one player.';
    END IF;
    v_payers := ARRAY[v_org];
    v_attended := ARRAY[v_org];
    v_org_paid := true;
  END IF;
  IF cardinality(v_guests) > 0 AND v_org IS NULL THEN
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
          CASE WHEN cardinality(v_guests) > 0 AND NOT (v_org = ANY (v_payers)) THEN v_payers || v_org ELSE v_payers END,
          v_org_paid, auth.uid())
  RETURNING id INTO v_settlement;

  IF v_cents > 0 THEN
    FOR r IN
      SELECT x.*, row_number() OVER (ORDER BY x.kind, x.name, x.id) AS rn FROM (
        SELECT 0 AS kind, m.id, m.name, m.user_id, NULL::text AS club_name
          FROM public.club_members m WHERE m.id = ANY (v_attended)
        UNION ALL
        SELECT 1, g.id, g.guest_name, NULL::uuid, g.home_club_name
          FROM public.club_event_guests g WHERE g.id = ANY (v_guests)
      ) x
    LOOP
      v_amt := v_base + CASE WHEN r.rn <= v_rem THEN 1 ELSE 0 END;
      IF r.kind = 0 THEN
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
             || r.name || ' (' || r.club_name || ')',
           'event-lights:' || i.id::text);
        INSERT INTO public.club_event_light_guest_shares
          (club_id, event_id, instance_id, settlement_id, guest_id, guest_name, home_club_name, occurrence_date, amount, charged_to_member_id)
        VALUES (ce.club_id, ce.id, i.id, v_settlement, r.id, r.name, r.club_name, i.instance_date, v_amt / 100.0, v_org);
      END IF;
    END LOOP;
  END IF;

  INSERT INTO public.audit_events (club_id, actor_user_id, entity_type, entity_id, action, reason, before_data, after_data)
  VALUES (ce.club_id, auth.uid(), 'club_event_instance', i.id, 'event_light_fees_settled',
          'Organiser confirmed final attendance', '{}'::jsonb,
          jsonb_build_object('total', v_total, 'payers', v_n, 'organiser_paid', v_org_paid,
                             'visiting_players', cardinality(v_guests), 'visiting_total', v_guest_cents / 100.0));
  RETURN jsonb_build_object('ok', true, 'total', v_total, 'payers', v_n, 'organiser_paid', v_org_paid,
                            'visiting_players', cardinality(v_guests), 'visiting_total', v_guest_cents / 100.0);
END $function$;
REVOKE ALL ON FUNCTION public.event_lights_settle(uuid, uuid[], uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.event_lights_settle(uuid, uuid[], uuid[]) TO authenticated, service_role;