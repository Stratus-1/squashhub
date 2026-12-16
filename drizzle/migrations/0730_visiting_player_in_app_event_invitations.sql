CREATE OR REPLACE FUNCTION public.my_event_invitations(_member_id uuid, _event_id uuid DEFAULT NULL, _instance_id uuid DEFAULT NULL)
RETURNS TABLE(event_id uuid, instance_id uuid, club_id uuid, club_name text, title text, description text, event_date date, start_time time, end_time time, status text, invitation_member_id uuid, guest_id uuid, can_reply boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE me public.club_members;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Please log in again'; END IF;
  SELECT * INTO me FROM public.club_members m WHERE m.id = _member_id;
  IF me.id IS NULL OR NOT (me.user_id = auth.uid() OR public.is_platform_admin(auth.uid())) THEN RAISE EXCEPTION 'Invitation not available'; END IF;
  RETURN QUERY
  WITH identities AS (
    SELECT m.id FROM public.club_members m WHERE m.id = me.id OR (me.person_id IS NOT NULL AND m.person_id = me.person_id)
  ), invitations AS (
    SELECT r.event_id, r.club_member_id AS member_id, NULL::uuid AS gid, r.status AS series_status
    FROM public.club_event_rsvps r WHERE r.club_member_id IN (SELECT id FROM identities) AND r.status <> 'left'
    UNION ALL
    SELECT g.event_id, g.guest_member_id, g.id, 'invited'::text FROM public.club_event_guests g WHERE g.guest_member_id IN (SELECT id FROM identities)
  )
  SELECT e.id, i.id, e.club_id, c.name, e.title, e.description, COALESCE(i.instance_date,e.start_date), e.start_time, e.end_time,
    CASE WHEN v.gid IS NOT NULL THEN COALESCE(gr.status,'invited') WHEN e.recurrence = 'once' THEN v.series_status ELSE COALESCE(ir.status,'invited') END,
    v.member_id,v.gid, COALESCE(me.user_id = auth.uid(), false)
  FROM invitations v JOIN public.club_events e ON e.id = v.event_id JOIN public.clubs c ON c.id=e.club_id
  LEFT JOIN LATERAL (
    SELECT ci.id,ci.instance_date FROM public.club_event_instances ci
    WHERE ci.event_id=e.id AND ci.status='scheduled' AND (_instance_id IS NULL OR ci.id=_instance_id)
      AND (ci.instance_date+e.start_time) AT TIME ZONE 'Africa/Johannesburg' > now()
    ORDER BY ci.instance_date,ci.id LIMIT 1
  ) i ON e.recurrence <> 'once' OR v.gid IS NOT NULL
  LEFT JOIN public.club_event_instance_rsvps ir ON ir.instance_id=i.id AND ir.club_member_id=v.member_id AND v.gid IS NULL
  LEFT JOIN public.club_event_guest_rsvps gr ON gr.instance_id=i.id AND gr.guest_id=v.gid
  WHERE e.status='active' AND (_event_id IS NULL OR e.id=_event_id)
    AND ((e.recurrence='once' AND v.gid IS NULL AND _instance_id IS NULL AND (e.start_date+e.start_time) AT TIME ZONE 'Africa/Johannesburg' > now()) OR i.id IS NOT NULL)
    AND COALESCE(ir.status,'invited') <> 'left'
  ORDER BY COALESCE(i.instance_date,e.start_date),e.start_time,e.id;
END $$;
REVOKE ALL ON FUNCTION public.my_event_invitations(uuid,uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.my_event_invitations(uuid,uuid,uuid) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.my_event_invitation_reply(_member_id uuid,_event_id uuid,_instance_id uuid,_status text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v record;
BEGIN
  IF _status NOT IN ('confirmed','declined') OR _status IS NULL THEN RAISE EXCEPTION 'Choose Confirm or Decline'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.club_members m WHERE m.id=_member_id AND m.user_id=auth.uid()) THEN RAISE EXCEPTION 'Only the invited player can reply'; END IF;
  -- Lock the event and addressed occurrence, so closure cannot race the reply.
  PERFORM 1 FROM public.club_events WHERE id=_event_id FOR UPDATE;
  IF _instance_id IS NOT NULL THEN PERFORM 1 FROM public.club_event_instances WHERE id=_instance_id AND event_id=_event_id FOR UPDATE; END IF;
  SELECT * INTO v FROM public.my_event_invitations(_member_id,_event_id,_instance_id) x
    WHERE x.instance_id IS NOT DISTINCT FROM _instance_id ORDER BY x.guest_id NULLS FIRST LIMIT 1;
  IF NOT FOUND OR NOT v.can_reply THEN RAISE EXCEPTION 'Invitation closed or unavailable'; END IF;
  IF v.guest_id IS NOT NULL THEN
    INSERT INTO public.club_event_guest_rsvps(guest_id,instance_id,status) VALUES(v.guest_id,v.instance_id,_status)
    ON CONFLICT(guest_id,instance_id) DO UPDATE SET status=EXCLUDED.status,updated_at=now();
  ELSIF v.instance_id IS NOT NULL THEN
    INSERT INTO public.club_event_instance_rsvps(instance_id,club_member_id,status) VALUES(v.instance_id,v.invitation_member_id,_status)
    ON CONFLICT(instance_id,club_member_id) DO UPDATE SET status=EXCLUDED.status,updated_at=now();
  ELSE
    UPDATE public.club_event_rsvps SET status=_status,updated_at=now() WHERE event_id=v.event_id AND club_member_id=v.invitation_member_id;
  END IF;
  RETURN jsonb_build_object('status',_status,'event_id',v.event_id,'instance_id',v.instance_id,'invitation_member_id',v.invitation_member_id);
END $$;
REVOKE ALL ON FUNCTION public.my_event_invitation_reply(uuid,uuid,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.my_event_invitation_reply(uuid,uuid,uuid,text) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.notify_event_guest_in_app_invitation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE g public.club_event_guests; e public.club_events; i public.club_event_instances; m public.club_members;
BEGIN
  IF NEW.invited_at IS NULL OR (TG_OP='UPDATE' AND OLD.invited_at IS NOT NULL) THEN RETURN NEW; END IF;
  SELECT * INTO g FROM public.club_event_guests WHERE id=NEW.guest_id;
  SELECT * INTO e FROM public.club_events WHERE id=g.event_id;
  SELECT * INTO i FROM public.club_event_instances WHERE id=NEW.instance_id AND event_id=e.id;
  SELECT * INTO m FROM public.club_members WHERE id=g.guest_member_id;
  IF m.user_id IS NULL OR i.id IS NULL OR e.status<>'active' THEN RETURN NEW; END IF;
  INSERT INTO public.notifications(user_id,club_member_id,title,message,type,url,data)
  VALUES(m.user_id,m.id,'Invitation — '||e.title,'You are invited to '||e.title||' on '||i.instance_date::text||'. Please confirm or decline.','booking',
    '/events/'||e.id::text||'?instance='||i.id::text,
    jsonb_build_object('event_id',e.id,'instance_id',i.id,'event_guest_member_id',m.id,'club_id',e.club_id,'suppress_email','true'));
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.notify_event_guest_in_app_invitation() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER event_guest_in_app_invitation AFTER INSERT OR UPDATE OF invited_at ON public.club_event_guest_rsvps
FOR EACH ROW EXECUTE FUNCTION public.notify_event_guest_in_app_invitation();