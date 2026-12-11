CREATE TABLE public.club_event_guest_rsvps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  guest_id uuid NOT NULL REFERENCES public.club_event_guests(id) ON DELETE CASCADE,
  instance_id uuid NOT NULL REFERENCES public.club_event_instances(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'invited' CHECK (status IN ('invited','confirmed','declined')),
  invited_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (guest_id, instance_id)
);
CREATE INDEX club_event_guest_rsvps_instance_idx ON public.club_event_guest_rsvps (instance_id);
GRANT SELECT ON public.club_event_guest_rsvps TO authenticated;
GRANT ALL ON public.club_event_guest_rsvps TO service_role;
ALTER TABLE public.club_event_guest_rsvps ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Host club can view visiting player replies" ON public.club_event_guest_rsvps
  FOR SELECT TO authenticated USING (EXISTS (
    SELECT 1 FROM public.club_event_guests g WHERE g.id = club_event_guest_rsvps.guest_id
      AND (public.is_club_member((SELECT auth.uid()), g.club_id)
        OR public.is_club_admin((SELECT auth.uid()), g.club_id)
        OR public.is_platform_admin((SELECT auth.uid())))));

ALTER TABLE public.event_invitation_links ADD COLUMN guest_id uuid REFERENCES public.club_event_guests(id) ON DELETE CASCADE;
CREATE INDEX event_invitation_links_guest_idx ON public.event_invitation_links (guest_id) WHERE guest_id IS NOT NULL;

-- Server-only: issues a visiting player's private reply link for one event day.
CREATE OR REPLACE FUNCTION public.issue_event_guest_invitation_link(p_guest_id uuid, p_instance_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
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
END $$;
REVOKE ALL ON FUNCTION public.issue_event_guest_invitation_link(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.issue_event_guest_invitation_link(uuid, uuid) TO service_role;

-- Organiser view: who is visiting on the next event day and whether they replied. Never returns an email address.
CREATE OR REPLACE FUNCTION public.event_guest_invite_status(_event_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE e public.club_events%ROWTYPE; i public.club_event_instances%ROWTYPE; v jsonb;
BEGIN
  IF NOT public._event_guest_can_manage(_event_id) THEN RAISE EXCEPTION 'Only the organiser or a club admin can invite visiting players'; END IF;
  SELECT * INTO e FROM public.club_events WHERE id = _event_id;
  SELECT * INTO i FROM public.club_event_instances
   WHERE event_id = e.id AND status = 'scheduled' AND e.status = 'active'
     AND (instance_date + e.start_time) AT TIME ZONE 'Africa/Johannesburg' > now()
   ORDER BY instance_date LIMIT 1;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('guest_id', g.id, 'name', g.guest_name, 'club_name', g.home_club_name,
      'has_email', EXISTS (SELECT 1 FROM public.club_members m WHERE m.id = g.guest_member_id AND m.status::text = 'active' AND NULLIF(btrim(m.email), '') IS NOT NULL),
      'status', r.status, 'invited_at', r.invited_at) ORDER BY g.guest_name, g.id), '[]'::jsonb)
    INTO v
  FROM public.club_event_guests g
  LEFT JOIN public.club_event_guest_rsvps r ON r.guest_id = g.id AND r.instance_id = i.id
  WHERE g.event_id = e.id;
  RETURN jsonb_build_object('event_id', e.id, 'club_id', e.club_id, 'title', e.title, 'instance_id', i.id, 'instance_date', i.instance_date,
    'start_time', e.start_time, 'guests', v);
END $$;
REVOKE ALL ON FUNCTION public.event_guest_invite_status(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.event_guest_invite_status(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.event_invitation_reply(p_token text, p_subdomain text DEFAULT NULL::text, p_response text DEFAULT NULL::text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE l public.event_invitation_links%ROWTYPE; e public.club_events%ROWTYPE; i public.club_event_instances%ROWTYPE; c public.clubs%ROWTYPE; s text; closed boolean; event_date date; starts_at timestamptz;
BEGIN
IF p_token IS NULL OR p_token!~'^[a-f0-9]{64}$' OR (p_response IS NOT NULL AND p_response NOT IN ('confirmed','declined')) THEN RETURN jsonb_build_object('state','invalid'); END IF;
SELECT * INTO l FROM public.event_invitation_links WHERE token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex') FOR UPDATE;
IF NOT FOUND THEN RETURN jsonb_build_object('state','invalid'); END IF;
SELECT * INTO e FROM public.club_events WHERE id=l.event_id AND club_id=l.club_id;
IF NOT FOUND THEN RETURN jsonb_build_object('state','invalid'); END IF;
SELECT * INTO c FROM public.clubs WHERE id=l.club_id;
IF p_subdomain IS NOT NULL AND p_subdomain IS DISTINCT FROM c.subdomain THEN RETURN jsonb_build_object('state','invalid'); END IF;
IF l.guest_id IS NOT NULL THEN
  -- Visiting player from another club: the reply is kept per event day in its own table.
  IF l.instance_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.club_event_guests WHERE id=l.guest_id AND event_id=e.id) THEN RETURN jsonb_build_object('state','invalid'); END IF;
  SELECT * INTO i FROM public.club_event_instances WHERE id=l.instance_id AND event_id=e.id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('state','invalid'); END IF;
  SELECT status INTO s FROM public.club_event_guest_rsvps WHERE guest_id=l.guest_id AND instance_id=i.id FOR UPDATE;
  IF s IS NULL THEN RETURN jsonb_build_object('state','invalid'); END IF;
  event_date := i.instance_date;
  starts_at := (event_date+e.start_time) AT TIME ZONE 'Africa/Johannesburg';
  closed := l.expires_at<=now() OR starts_at<=now() OR e.status<>'active' OR i.status<>'scheduled';
  IF p_response IS NOT NULL AND NOT closed THEN
    UPDATE public.club_event_guest_rsvps SET status=p_response,updated_at=now() WHERE guest_id=l.guest_id AND instance_id=i.id;
    s := p_response;
  END IF;
  RETURN jsonb_build_object('state','ok','club_name',c.name,'title',e.title,'description',e.description,'instance_date',event_date,'start_time',e.start_time,'status',s,'locked',closed);
END IF;
IF NOT EXISTS(SELECT 1 FROM public.club_members WHERE id=l.club_member_id AND club_id=l.club_id) THEN RETURN jsonb_build_object('state','invalid'); END IF;
IF l.instance_id IS NOT NULL THEN
SELECT * INTO i FROM public.club_event_instances WHERE id=l.instance_id AND event_id=e.id FOR UPDATE;
IF NOT FOUND THEN RETURN jsonb_build_object('state','invalid'); END IF;
SELECT status INTO s FROM public.club_event_instance_rsvps WHERE instance_id=i.id AND club_member_id=l.club_member_id FOR UPDATE;
event_date := i.instance_date;
ELSE
IF e.recurrence<>'once' THEN RETURN jsonb_build_object('state','invalid'); END IF;
SELECT status INTO s FROM public.club_event_rsvps WHERE event_id=e.id AND club_member_id=l.club_member_id FOR UPDATE;
event_date := e.start_date; END IF;
IF s IS NULL OR s NOT IN ('invited','confirmed','declined') THEN RETURN jsonb_build_object('state','invalid'); END IF;
starts_at := (event_date+e.start_time) AT TIME ZONE 'Africa/Johannesburg';
closed := l.expires_at<=now() OR starts_at<=now() OR e.status<>'active' OR (i.id IS NOT NULL AND i.status<>'scheduled');
IF p_response IS NOT NULL AND NOT closed THEN
IF l.instance_id IS NOT NULL THEN UPDATE public.club_event_instance_rsvps SET status=p_response,updated_at=now() WHERE instance_id=l.instance_id AND club_member_id=l.club_member_id;
ELSE UPDATE public.club_event_rsvps SET status=p_response,updated_at=now() WHERE event_id=l.event_id AND club_member_id=l.club_member_id; END IF;
s := p_response; END IF;
RETURN jsonb_build_object('state','ok','club_name',c.name,'title',e.title,'description',e.description,'instance_date',event_date,'start_time',e.start_time,'status',s,'locked',closed);
END; $function$;

CREATE OR REPLACE FUNCTION public.event_lights_attendance(_instance_id uuid)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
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
  SELECT COALESCE(jsonb_agg(jsonb_build_object('guest_id', g.id, 'name', g.guest_name, 'club_name', g.home_club_name, 'status', COALESCE(r.status, 'invited')) ORDER BY g.guest_name, g.id), '[]'::jsonb)
    INTO v_guests
  FROM public.club_event_guests g
  LEFT JOIN public.club_event_guest_rsvps r ON r.guest_id = g.id AND r.instance_id = i.id
  WHERE g.event_id = ce.id;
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