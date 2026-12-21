CREATE OR REPLACE FUNCTION public.event_release_courts(_instance_id uuid,_booking_ids uuid[]) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e public.club_events%ROWTYPE; i public.club_event_instances%ROWTYPE; b public.bookings%ROWTYPE; ids integer[] := '{}'; n integer:=0; expected integer; old_context text;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Please log in again' USING ERRCODE='42501'; END IF;
 SELECT * INTO i FROM public.club_event_instances WHERE id=_instance_id FOR UPDATE;
 IF NOT FOUND OR i.status<>'scheduled' THEN RAISE EXCEPTION 'This event date is not scheduled'; END IF;
 SELECT * INTO e FROM public.club_events WHERE id=i.event_id FOR UPDATE;
 IF NOT (e.created_by=auth.uid() OR public.is_club_admin(auth.uid(),e.club_id) OR public.is_platform_admin(auth.uid())) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE='42501'; END IF;
 SELECT count(DISTINCT x) INTO expected FROM unnest(_booking_ids) x;
 IF expected=0 OR expected>100 THEN RAISE EXCEPTION 'Choose the court bookings to release'; END IF;
 FOR b IN SELECT * FROM public.bookings WHERE id=ANY(_booking_ids) ORDER BY id FOR UPDATE LOOP
  IF b.event_id IS DISTINCT FROM e.id OR b.club_id IS DISTINCT FROM e.club_id OR b.date<>i.instance_date OR b.status<>'active' THEN RAISE EXCEPTION 'The selected court booking has changed; reopen Change courts'; END IF;
  IF (b.date+b.start_time) AT TIME ZONE 'Africa/Johannesburg' <= clock_timestamp() THEN RAISE EXCEPTION 'A court can only be released before its booking starts'; END IF;
  IF EXISTS(SELECT 1 FROM public.light_sessions s WHERE s.booking_id=b.id AND s.status='active') THEN RAISE EXCEPTION 'This court has lights running and cannot be released here'; END IF;
  ids:=array_append(ids,b.court_id); n:=n+1;
 END LOOP;
 IF n<>expected THEN RAISE EXCEPTION 'The selected court booking has changed; reopen Change courts'; END IF;
 IF EXISTS(SELECT 1 FROM public.bookings remaining WHERE remaining.event_id=e.id AND remaining.club_id=e.club_id AND remaining.date=i.instance_date AND remaining.status='active' AND remaining.court_id=ANY(ids) AND NOT(remaining.id=ANY(_booking_ids))) THEN RAISE EXCEPTION 'Select all slots for each court you release'; END IF;
 old_context:=current_setting('app.cancel_checked',true);
 PERFORM set_config('app.cancel_checked','1',true);
 UPDATE public.bookings SET status='cancelled' WHERE id=ANY(_booking_ids);
 PERFORM set_config('app.cancel_checked',coalesce(old_context,''),true);
 UPDATE public.club_event_instances SET released_court_ids=ARRAY(SELECT DISTINCT x FROM unnest(i.released_court_ids||ids) x ORDER BY x) WHERE id=i.id;
 INSERT INTO public.audit_events(club_id,actor_user_id,entity_type,entity_id,action,before_data,after_data) VALUES(e.club_id,auth.uid(),'club_event_instance',i.id,'event_courts_released',jsonb_build_object('booking_ids',_booking_ids),jsonb_build_object('court_ids',ids,'date',i.instance_date));
 RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.event_release_courts(uuid,uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.event_release_courts(uuid,uuid[]) TO authenticated,service_role;