CREATE TABLE public.club_event_light_settlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES public.club_events(id) ON DELETE CASCADE,
  instance_id uuid NOT NULL UNIQUE REFERENCES public.club_event_instances(id) ON DELETE CASCADE,
  occurrence_date date NOT NULL,
  total numeric NOT NULL DEFAULT 0,
  attended_member_ids uuid[] NOT NULL DEFAULT '{}',
  payer_member_ids uuid[] NOT NULL DEFAULT '{}',
  organiser_paid boolean NOT NULL DEFAULT false,
  settled_by uuid,
  settled_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX club_event_light_settlements_event_idx ON public.club_event_light_settlements (event_id);
REVOKE ALL ON public.club_event_light_settlements FROM PUBLIC, anon;
GRANT SELECT ON public.club_event_light_settlements TO authenticated;
GRANT ALL ON public.club_event_light_settlements TO service_role;
ALTER TABLE public.club_event_light_settlements ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Organisers and admins can view event light settlements"
  ON public.club_event_light_settlements FOR SELECT TO authenticated
  USING (
    public.is_club_admin((select auth.uid()), club_id)
    OR public.is_platform_admin((select auth.uid()))
    OR EXISTS (SELECT 1 FROM public.club_events ce WHERE ce.id = event_id AND ce.created_by = (select auth.uid()))
  );

-- Which split, if any, an event gives a booking. The booking must belong to the event.
CREATE OR REPLACE FUNCTION public.booking_event_light_split(_booking_id uuid)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT ce.light_fee_split
  FROM public.bookings b
  JOIN public.club_events ce ON ce.club_id = b.club_id AND ce.status = 'active'
  WHERE b.id = _booking_id
    AND ce.light_fee_split IN ('attendees', 'none')
    AND (
      b.event_id = ce.id
      OR (b.event_id IS NULL AND b.source = 'club_event' AND b.start_time = ce.start_time
          AND EXISTS (SELECT 1 FROM public.club_event_courts c WHERE c.event_id = ce.id AND c.court_id = b.court_id)
          AND EXISTS (SELECT 1 FROM public.club_event_instances i WHERE i.event_id = ce.id AND i.instance_date = b.date))
    )
  ORDER BY (b.event_id IS NOT NULL) DESC
  LIMIT 1
$function$;
REVOKE ALL ON FUNCTION public.booking_event_light_split(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.booking_event_light_split(uuid) TO service_role;

-- Every court-light session of one event day (all courts), except lights an admin switched on by hand.
CREATE OR REPLACE FUNCTION public._event_instance_light_sessions(_instance_id uuid)
RETURNS SETOF public.light_sessions
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT s.*
  FROM public.club_event_instances i
  JOIN public.club_events ce ON ce.id = i.event_id
  JOIN public.bookings b ON b.club_id = ce.club_id AND b.date = i.instance_date
    AND (b.event_id = ce.id
         OR (b.event_id IS NULL AND b.source = 'club_event' AND b.start_time = ce.start_time
             AND EXISTS (SELECT 1 FROM public.club_event_courts c WHERE c.event_id = ce.id AND c.court_id = b.court_id)))
  JOIN public.light_sessions s ON s.booking_id = b.id
  WHERE i.id = _instance_id AND s.manual_by_member_id IS NULL
$function$;
REVOKE ALL ON FUNCTION public._event_instance_light_sessions(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._event_instance_light_sessions(uuid) TO service_role;

-- Members who may be ticked for one event day: everyone invited to that day or to the series.
CREATE OR REPLACE FUNCTION public._event_instance_invitees(_instance_id uuid)
RETURNS TABLE (club_member_id uuid, status text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT r.club_member_id, r.status FROM public.club_event_instance_rsvps r WHERE r.instance_id = _instance_id
  UNION ALL
  SELECT r.club_member_id, 'invited'::text
  FROM public.club_event_instances i
  JOIN public.club_event_rsvps r ON r.event_id = i.event_id
  WHERE i.id = _instance_id
    AND NOT EXISTS (SELECT 1 FROM public.club_event_instance_rsvps x WHERE x.instance_id = i.id AND x.club_member_id = r.club_member_id)
$function$;
REVOKE ALL ON FUNCTION public._event_instance_invitees(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._event_instance_invitees(uuid) TO service_role;

-- Event days waiting for the organiser to confirm attendance.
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
    AND (ce.created_by = auth.uid() OR public.is_club_admin(auth.uid(), ce.club_id) OR public.is_platform_admin(auth.uid()))
    AND NOT EXISTS (SELECT 1 FROM public.club_event_light_settlements st WHERE st.instance_id = i.id)
    AND t.total > 0
$function$;
REVOKE ALL ON FUNCTION public.event_lights_pending(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.event_lights_pending(uuid) TO authenticated, service_role;

-- The attendance list for one event day.
CREATE OR REPLACE FUNCTION public.event_lights_attendance(_instance_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE i public.club_event_instances; ce public.club_events; v_total numeric; v_active int; v_members jsonb; v_org uuid;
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
  v_org := COALESCE(ce.booked_by_member_id,
    (SELECT m.id FROM public.club_members m WHERE m.club_id = ce.club_id AND m.user_id = ce.created_by AND m.status::text = 'active' ORDER BY m.created_at LIMIT 1));
  RETURN jsonb_build_object(
    'instance_id', i.id, 'event_id', ce.id, 'title', ce.title, 'date', i.instance_date,
    'total', v_total, 'lights_on', v_active > 0,
    'settled', EXISTS (SELECT 1 FROM public.club_event_light_settlements st WHERE st.instance_id = i.id),
    'organiser_member_id', v_org,
    'organiser_name', (SELECT name FROM public.club_members WHERE id = v_org),
    'members', v_members);
END $function$;
REVOKE ALL ON FUNCTION public.event_lights_attendance(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.event_lights_attendance(uuid) TO authenticated, service_role;

-- Submit the final attendance: the day's total is shared among the ticked players; with nobody ticked the organiser pays.
CREATE OR REPLACE FUNCTION public.event_lights_settle(_instance_id uuid, _attended uuid[])
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  i public.club_event_instances; ce public.club_events;
  v_total numeric; v_active int; v_cents bigint; v_n int; v_base bigint; v_rem bigint;
  v_attended uuid[]; v_payers uuid[]; v_org uuid; v_org_paid boolean := false; r record;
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

  v_payers := v_attended;
  IF cardinality(v_payers) = 0 THEN
    v_org := COALESCE(ce.booked_by_member_id,
      (SELECT m.id FROM public.club_members m WHERE m.club_id = ce.club_id AND m.user_id = ce.created_by AND m.status::text = 'active' ORDER BY m.created_at LIMIT 1));
    IF v_org IS NULL THEN
      RAISE EXCEPTION 'Nobody is ticked and the organiser has no member account at this club. Tick at least one player.';
    END IF;
    v_payers := ARRAY[v_org];
    v_org_paid := true;
  END IF;

  v_cents := round(v_total * 100);
  v_n := cardinality(v_payers);
  v_base := v_cents / v_n;
  v_rem := v_cents % v_n;

  IF v_cents > 0 THEN
    FOR r IN
      SELECT m.id, m.user_id, row_number() OVER (ORDER BY m.name, m.id) AS rn
      FROM public.club_members m WHERE m.id = ANY (v_payers)
    LOOP
      INSERT INTO public.member_credit_transactions
        (user_id, club_id, club_member_id, amount, type, method, status, confirmed_at, description, reference)
      VALUES
        (r.user_id, ce.club_id, r.id, (v_base + CASE WHEN r.rn <= v_rem THEN 1 ELSE 0 END) / 100.0,
         'credit', 'system', 'confirmed', now(),
         'Court lights – ' || ce.title || ' (' || to_char(i.instance_date, 'DD Mon YYYY') || ')'
           || CASE WHEN v_org_paid THEN ' – organiser' ELSE ' – shared by ' || v_n END,
         'event-lights:' || i.id::text);
    END LOOP;
  END IF;

  UPDATE public.club_event_instances SET light_fee_total = v_total WHERE id = i.id;
  INSERT INTO public.club_event_light_settlements
    (club_id, event_id, instance_id, occurrence_date, total, attended_member_ids, payer_member_ids, organiser_paid, settled_by)
  VALUES (ce.club_id, ce.id, i.id, i.instance_date, v_total, v_attended, v_payers, v_org_paid, auth.uid());
  INSERT INTO public.audit_events (club_id, actor_user_id, entity_type, entity_id, action, reason, before_data, after_data)
  VALUES (ce.club_id, auth.uid(), 'club_event_instance', i.id, 'event_light_fees_settled',
          'Organiser confirmed final attendance', '{}'::jsonb,
          jsonb_build_object('total', v_total, 'payers', v_n, 'organiser_paid', v_org_paid));
  RETURN jsonb_build_object('ok', true, 'total', v_total, 'payers', v_n, 'organiser_paid', v_org_paid);
END $function$;
REVOKE ALL ON FUNCTION public.event_lights_settle(uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.event_lights_settle(uuid, uuid[]) TO authenticated, service_role;

-- The old automatic split at lights-off is retired: shares are charged only when attendance is submitted.
CREATE OR REPLACE FUNCTION public.split_event_light_fees()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  RETURN NEW;
END $function$;