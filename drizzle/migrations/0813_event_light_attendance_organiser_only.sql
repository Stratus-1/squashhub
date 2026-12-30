-- Willem, 28 Dec 2026: only the event organiser or a Super Admin may see and submit
-- the post-event "Confirm who played" light-fee attendance. Other club admins are excluded.

CREATE OR REPLACE FUNCTION public.event_lights_pending(_club_id uuid)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'instance_id', i.id, 'event_id', ce.id, 'title', ce.title, 'date', i.instance_date,
           'total', t.total, 'lights_on', t.active > 0) ORDER BY i.instance_date), '[]'::jsonb)
  FROM public.club_events ce
  JOIN public.club_event_instances i ON i.event_id = ce.id
  CROSS JOIN LATERAL (
    SELECT COALESCE(SUM(s.fee_charged) FILTER (WHERE s.status = 'completed'), 0) AS total,
           COUNT(*) FILTER (WHERE s.status = 'active') AS active
    FROM public._event_instance_light_sessions(i.id) s
  ) t
  WHERE auth.uid() IS NOT NULL
    AND ce.club_id = _club_id
    AND ce.light_fee_split = 'attendees'
    AND i.instance_date >= DATE '2026-12-11'
    AND ((i.instance_date + ce.end_time) AT TIME ZONE 'Africa/Johannesburg') <= now()
    AND (ce.created_by = auth.uid() OR public.is_platform_admin(auth.uid()))
    AND NOT EXISTS (SELECT 1 FROM public.club_event_light_settlements st WHERE st.instance_id = i.id)
    AND t.total > 0
$function$;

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
  IF NOT (ce.created_by = auth.uid() OR public.is_platform_admin(auth.uid())) THEN
    RAISE EXCEPTION 'Only the organiser or a Super Admin can confirm attendance';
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
  v_pm public.club_members; v_mode text; v_member_payers uuid[] := '{}'; v_payer_label text; v_payer_id uuid; v_payer_name text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Please log in again'; END IF;
  SELECT * INTO i FROM public.club_event_instances WHERE id = _instance_id FOR UPDATE;
  IF i.id IS NULL THEN RAISE EXCEPTION 'Event day not found'; END IF;
  SELECT * INTO ce FROM public.club_events WHERE id = i.event_id;
  IF NOT (ce.created_by = auth.uid() OR public.is_platform_admin(auth.uid())) THEN
    RAISE EXCEPTION 'Only the organiser or a Super Admin can confirm attendance';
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
      v_mode := 'organiser'; v_pm := NULL; v_payer_id := NULL; v_payer_name := NULL; v_payer_label := NULL;
      IF r.kind = 1 AND r.paid_by IS NOT NULL AND r.paid_by IS DISTINCT FROM v_org THEN
        -- The chosen payer must still be on this event: another visiting player, or an invited club member.
        SELECT g2.guest_member_id, g2.guest_name, g2.home_club_name INTO v_payer_id, v_payer_name, v_payer_label
        FROM public.club_event_guests g2 WHERE g2.event_id = ce.id AND g2.guest_member_id = r.paid_by AND g2.id <> r.id LIMIT 1;
        IF v_payer_id IS NOT NULL THEN
          v_mode := 'visiting';
        ELSE
          SELECT pm.* INTO v_pm FROM public.club_members pm
          WHERE pm.id = r.paid_by AND pm.status::text = 'active' AND pm.club_id = ce.club_id
            AND EXISTS (SELECT 1 FROM public._event_instance_invitees(i.id) v WHERE v.club_member_id = pm.id);
          IF v_pm.id IS NOT NULL AND v_pm.role::text <> 'visitor' THEN
            v_mode := 'member';
          ELSIF v_pm.id IS NOT NULL THEN
            v_mode := 'visiting'; v_payer_id := v_pm.id; v_payer_name := v_pm.name;
            v_payer_label := COALESCE(NULLIF(btrim(v_pm.home_club_name), ''), 'Visitor');
          END IF;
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
        v_guest_cents := v_guest_cents + v_amt;
        INSERT INTO public.member_credit_transactions
          (user_id, club_id, club_member_id, amount, type, method, status, confirmed_at, description, reference)
        VALUES
          (v_org_user, ce.club_id, v_org, v_amt / 100.0, 'credit', 'system', 'confirmed', now(),
           'Court lights – ' || ce.title || ' (' || to_char(i.instance_date, 'DD Mon YYYY') || ') – for '
              || r.name || ' (' || r.club_name || '), on the balance of ' || v_payer_name,
           'event-lights:' || i.id::text);
        INSERT INTO public.club_event_light_guest_shares
          (club_id, event_id, instance_id, settlement_id, guest_id, guest_member_id, guest_name, home_club_name, for_guest_name, occurrence_date, amount, charged_to_member_id)
        VALUES (ce.club_id, ce.id, i.id, v_settlement, r.id, v_payer_id, v_payer_name, v_payer_label, r.name, i.instance_date, v_amt / 100.0, v_org);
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

REVOKE ALL ON FUNCTION public.event_lights_pending(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.event_lights_pending(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.event_lights_attendance(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.event_lights_attendance(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.event_lights_settle(uuid, uuid[], uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.event_lights_settle(uuid, uuid[], uuid[]) TO authenticated, service_role;
