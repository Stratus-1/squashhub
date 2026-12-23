CREATE OR REPLACE FUNCTION public.my_event_invitations(_member_id uuid, _event_id uuid DEFAULT NULL::uuid, _instance_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(event_id uuid, instance_id uuid, club_id uuid, club_name text, title text, description text, event_date date, start_time time without time zone, end_time time without time zone, status text, invitation_member_id uuid, guest_id uuid, can_reply boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE me public.club_members; v_full boolean;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Please log in again'; END IF;
  SELECT * INTO me FROM public.club_members m WHERE m.id = _member_id;
  IF me.id IS NULL THEN RAISE EXCEPTION 'Invitation not available'; END IF;
  -- The member himself and Super Admin see every invitation of the person, as before.
  v_full := COALESCE(me.user_id = auth.uid(), false) OR public.is_platform_admin(auth.uid());
  -- People who may inspect this club's members (view-as) read this profile's own-club invitations only; never reply.
  IF NOT v_full AND NOT (public.is_club_admin(auth.uid(), me.club_id) OR public.has_club_permission(auth.uid(), me.club_id, 'members.view')) THEN
    RAISE EXCEPTION 'Invitation not available';
  END IF;
  RETURN QUERY
  WITH identities AS (
    SELECT m.id FROM public.club_members m WHERE m.id = me.id OR (v_full AND me.person_id IS NOT NULL AND m.person_id = me.person_id)
  ), invitations AS (
    SELECT r.event_id, r.club_member_id AS member_id, NULL::uuid AS gid, r.status AS series_status
    FROM public.club_event_rsvps r WHERE r.club_member_id IN (SELECT id FROM identities) AND r.status <> 'left'
    UNION ALL
    SELECT g.event_id, g.guest_member_id, g.id, 'invited'::text FROM public.club_event_guests g WHERE g.guest_member_id IN (SELECT id FROM identities)
  )
  SELECT e.id, i.id, e.club_id, c.name, e.title, e.description, COALESCE(i.instance_date,e.start_date), e.start_time, e.end_time,
    CASE WHEN v.gid IS NOT NULL THEN COALESCE(gr.status,'invited') WHEN e.recurrence = 'once' THEN COALESCE(ir.status,v.series_status) ELSE COALESCE(ir.status,'invited') END,
    v.member_id,v.gid, COALESCE(me.user_id = auth.uid(), false)
  FROM invitations v JOIN public.club_events e ON e.id = v.event_id JOIN public.clubs c ON c.id=e.club_id
  LEFT JOIN LATERAL (
    SELECT ci.id,ci.instance_date FROM public.club_event_instances ci
    WHERE ci.event_id=e.id AND ci.status='scheduled' AND (_instance_id IS NULL OR ci.id=_instance_id)
      AND (ci.instance_date+e.start_time) AT TIME ZONE 'Africa/Johannesburg' > now()
    ORDER BY ci.instance_date,ci.id LIMIT 1
  ) i ON true
  LEFT JOIN public.club_event_instance_rsvps ir ON ir.instance_id=i.id AND ir.club_member_id=v.member_id AND v.gid IS NULL
  LEFT JOIN public.club_event_guest_rsvps gr ON gr.instance_id=i.id AND gr.guest_id=v.gid
  WHERE e.status='active' AND (_event_id IS NULL OR e.id=_event_id)
    AND (v_full OR e.club_id = me.club_id)
    AND (i.id IS NOT NULL OR (e.recurrence='once' AND v.gid IS NULL AND _instance_id IS NULL
      AND (e.start_date+e.start_time) AT TIME ZONE 'Africa/Johannesburg' > now()
      AND NOT EXISTS(SELECT 1 FROM public.club_event_instances x WHERE x.event_id=e.id)))
    AND COALESCE(ir.status,'invited') <> 'left'
  ORDER BY COALESCE(i.instance_date,e.start_date),e.start_time,e.id;
END $function$;