ALTER TABLE public.club_event_instances ADD COLUMN released_court_ids integer[] NOT NULL DEFAULT '{}';
CREATE OR REPLACE FUNCTION public.event_court_release_options(_event_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e public.club_events%ROWTYPE; result jsonb;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Please log in again' USING ERRCODE='42501'; END IF;
 SELECT * INTO e FROM public.club_events WHERE id=_event_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Event not found'; END IF;
 IF NOT (e.created_by=auth.uid() OR public.is_club_admin(auth.uid(),e.club_id) OR public.is_platform_admin(auth.uid())) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',i.id,'instance_date',i.instance_date,'bookings',coalesce((SELECT jsonb_agg(jsonb_build_object('id',b.id,'court_id',b.court_id,'court_name',c.name,'start_time',b.start_time,'end_time',b.end_time) ORDER BY c.name,b.start_time) FROM public.bookings b JOIN public.courts c ON c.id=b.court_id AND c.club_id=e.club_id WHERE b.event_id=e.id AND b.club_id=e.club_id AND b.date=i.instance_date AND b.status='active' AND (b.date+b.start_time) AT TIME ZONE 'Africa/Johannesburg' > now() AND NOT EXISTS(SELECT 1 FROM public.light_sessions s WHERE s.booking_id=b.id AND s.status='active')), '[]'::jsonb)) ORDER BY i.instance_date),'[]'::jsonb) INTO result FROM public.club_event_instances i WHERE i.event_id=e.id AND i.status='scheduled' AND (i.instance_date+e.end_time) AT TIME ZONE 'Africa/Johannesburg' > now();
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.event_court_release_options(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.event_court_release_options(uuid) TO authenticated,service_role;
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
 -- An event court is reserved for the occurrence: release all its slots, never part of a court's window.
 IF EXISTS(SELECT 1 FROM public.bookings b WHERE b.event_id=e.id AND b.club_id=e.club_id AND b.date=i.instance_date AND b.status='active' AND b.court_id=ANY(ids) AND NOT(b.id=ANY(_booking_ids))) THEN RAISE EXCEPTION 'Select all slots for each court you release'; END IF;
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
CREATE OR REPLACE FUNCTION public.guard_event_released_court() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
 IF NEW.status='active' AND NEW.event_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.club_event_instances i WHERE i.event_id=NEW.event_id AND i.instance_date=NEW.date AND NEW.court_id=ANY(i.released_court_ids)) THEN RAISE EXCEPTION 'This court was released for this event date'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_event_released_court() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER guard_event_released_court BEFORE INSERT OR UPDATE OF status,court_id,date,event_id ON public.bookings FOR EACH ROW EXECUTE FUNCTION public.guard_event_released_court();