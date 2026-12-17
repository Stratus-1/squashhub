CREATE OR REPLACE FUNCTION public.my_event_invitation_reply(_member_id uuid, _event_id uuid, _instance_id uuid, _status text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v record;
BEGIN
  IF _status NOT IN ('confirmed','declined') OR _status IS NULL THEN RAISE EXCEPTION 'Choose Confirm or Decline'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.club_members m WHERE m.id=_member_id AND m.user_id=auth.uid()) THEN RAISE EXCEPTION 'Only the invited player can reply'; END IF;
  -- Lock the event and addressed occurrence, so closure cannot race the reply.
  PERFORM 1 FROM public.club_events WHERE id=_event_id FOR UPDATE;
  IF _instance_id IS NOT NULL THEN PERFORM 1 FROM public.club_event_instances WHERE id=_instance_id AND event_id=_event_id FOR UPDATE; END IF;
  -- The selected profile's own invitation wins over another profile of the same person.
  SELECT * INTO v FROM public.my_event_invitations(_member_id,_event_id,_instance_id) x
    WHERE x.instance_id IS NOT DISTINCT FROM _instance_id
    ORDER BY (x.invitation_member_id = _member_id) DESC, x.guest_id NULLS FIRST, x.invitation_member_id LIMIT 1;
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
END $function$;