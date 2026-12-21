CREATE OR REPLACE FUNCTION public.event_invitations_remove(_event_id uuid, _member_ids uuid[])
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_event public.club_events%ROWTYPE;
  v_today date := (now() AT TIME ZONE 'Africa/Johannesburg')::date;
  v_count integer := 0;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Please log in again' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_event FROM public.club_events WHERE id = _event_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Event not found'; END IF;
  IF NOT (v_event.created_by = auth.uid()
          OR public.is_club_admin(auth.uid(), v_event.club_id)
          OR public.is_platform_admin(auth.uid())) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  IF _member_ids IS NULL OR cardinality(_member_ids) = 0 THEN RETURN 0; END IF;

  -- Today's and later event days only: past attendance and its light-fee history stay.
  DELETE FROM public.club_event_instance_rsvps ir
   USING public.club_event_instances ci
   WHERE ir.instance_id = ci.id AND ci.event_id = _event_id
     AND ci.instance_date >= v_today
     AND ir.club_member_id = ANY(_member_ids);

  DELETE FROM public.club_event_rsvps r
   WHERE r.event_id = _event_id AND r.club_member_id = ANY(_member_ids);
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END $$;
REVOKE ALL ON FUNCTION public.event_invitations_remove(uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.event_invitations_remove(uuid, uuid[]) TO authenticated, service_role;