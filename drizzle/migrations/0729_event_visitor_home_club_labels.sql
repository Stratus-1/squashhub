CREATE OR REPLACE FUNCTION public._event_guest_statement_shares(_club uuid, _organiser uuid)
 RETURNS TABLE(id uuid, guest_member_id uuid, guest_name text, home_club_name text,
               occurrence_date date, amount numeric, label text, created_at timestamptz)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT t.id, vm.id, vm.name, COALESCE(NULLIF(btrim(vm.home_club_name), ''), 'Visitor'::text),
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
               m.id AS guest_member_id
          FROM public.club_members m WHERE m.id = ANY (v_attended)
        UNION ALL
        SELECT 1, g.id, g.guest_name, NULL::uuid, g.home_club_name, g.guest_member_id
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
              || r.name || ' (' || CASE WHEN r.kind = 2 THEN 'visitor' ELSE r.club_name END || ')',
           'event-lights:' || i.id::text);
        INSERT INTO public.club_event_light_guest_shares
          (club_id, event_id, instance_id, settlement_id, guest_id, guest_member_id, guest_name, home_club_name, occurrence_date, amount, charged_to_member_id)
        VALUES (ce.club_id, ce.id, i.id, v_settlement, CASE WHEN r.kind = 1 THEN r.id END, r.guest_member_id, r.name, r.club_name, i.instance_date, v_amt / 100.0, v_org);
      END IF;
    END LOOP;
  END IF;

  INSERT INTO public.audit_events (club_id, actor_user_id, entity_type, entity_id, action, reason, before_data, after_data)
  VALUES (ce.club_id, auth.uid(), 'club_event_instance', i.id, 'event_light_fees_settled',
          'Organiser confirmed final attendance', '{}'::jsonb,
          jsonb_build_object('total', v_total, 'payers', v_n, 'organiser_paid', v_org_paid, 'creator_shares', v_creator_shares,
                             'visiting_players', cardinality(v_guests) + cardinality(v_visitors), 'visiting_total', v_guest_cents / 100.0));
  RETURN jsonb_build_object('ok', true, 'total', v_total, 'payers', v_n, 'organiser_paid', v_org_paid,
                            'visiting_players', cardinality(v_guests) + cardinality(v_visitors), 'visiting_total', v_guest_cents / 100.0);
END $function$;