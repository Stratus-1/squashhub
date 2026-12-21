CREATE OR REPLACE FUNCTION public.event_court_release_options(_event_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e public.club_events%ROWTYPE; result jsonb;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Please log in again' USING ERRCODE='42501'; END IF;
 SELECT * INTO e FROM public.club_events WHERE id=_event_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Event not found'; END IF;
 IF NOT (e.created_by=auth.uid() OR public.is_club_admin(auth.uid(),e.club_id) OR public.is_platform_admin(auth.uid())) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',i.id,'instance_date',i.instance_date,'bookings',coalesce((SELECT jsonb_agg(jsonb_build_object('id',b.id,'court_id',b.court_id,'court_name',c.name,'start_time',b.start_time,'end_time',b.end_time) ORDER BY c.name,b.start_time) FROM public.bookings b JOIN public.courts c ON c.id=b.court_id AND c.club_id=e.club_id WHERE b.event_id=e.id AND b.club_id=e.club_id AND b.date=i.instance_date AND b.status='active' AND (b.date+b.start_time) AT TIME ZONE 'Africa/Johannesburg' > now() AND NOT EXISTS(SELECT 1 FROM public.light_sessions s WHERE s.booking_id=b.id AND s.status='active')), '[]'::jsonb),'released_courts',coalesce((SELECT jsonb_agg(jsonb_build_object('court_id',c.id,'court_name',c.name) ORDER BY c.name) FROM public.courts c WHERE c.club_id=e.club_id AND c.id=ANY(i.released_court_ids)), '[]'::jsonb)) ORDER BY i.instance_date),'[]'::jsonb) INTO result FROM public.club_event_instances i WHERE i.event_id=e.id AND i.status='scheduled' AND (i.instance_date+e.end_time) AT TIME ZONE 'Africa/Johannesburg' > now();
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.event_court_release_options(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.event_court_release_options(uuid) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.event_restore_court(_instance_id uuid,_court_id integer) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e public.club_events%ROWTYPE; i public.club_event_instances%ROWTYPE; v_booking public.bookings%ROWTYPE; v_ids uuid[]; v_count integer:=0;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Please log in again' USING ERRCODE='42501'; END IF;
 SELECT * INTO i FROM public.club_event_instances WHERE id=_instance_id FOR UPDATE;
 IF NOT FOUND OR i.status<>'scheduled' THEN RAISE EXCEPTION 'This event date is not scheduled'; END IF;
 SELECT * INTO e FROM public.club_events WHERE id=i.event_id FOR UPDATE;
 IF NOT (e.created_by=auth.uid() OR public.is_club_admin(auth.uid(),e.club_id) OR public.is_platform_admin(auth.uid())) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE='42501'; END IF;
 IF NOT (_court_id=ANY(i.released_court_ids)) THEN RAISE EXCEPTION 'This court is not released for this date'; END IF;
 PERFORM 1 FROM public.courts WHERE id=_court_id AND club_id=e.club_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Court not found at this club'; END IF;
 -- Restore only bookings recorded by the latest release of this court, not arbitrary cancelled bookings.
 SELECT ARRAY(SELECT x::uuid FROM jsonb_array_elements_text(a.before_data->'booking_ids') x) INTO v_ids FROM public.audit_events a WHERE a.club_id=e.club_id AND a.entity_id=i.id AND a.action='event_courts_released' AND (a.after_data->'court_ids') @> jsonb_build_array(_court_id) ORDER BY a.created_at DESC,a.id DESC LIMIT 1;
 IF v_ids IS NULL OR cardinality(v_ids)=0 THEN RAISE EXCEPTION 'The original released bookings could not be found'; END IF;
 FOR v_booking IN SELECT * FROM public.bookings WHERE id=ANY(v_ids) AND court_id=_court_id ORDER BY id FOR UPDATE LOOP
  IF v_booking.event_id IS DISTINCT FROM e.id OR v_booking.club_id IS DISTINCT FROM e.club_id OR v_booking.date<>i.instance_date OR v_booking.status<>'cancelled' THEN RAISE EXCEPTION 'The original court booking has changed; close and try again'; END IF;
  IF (v_booking.date+v_booking.start_time) AT TIME ZONE 'Africa/Johannesburg' <= clock_timestamp() THEN RAISE EXCEPTION 'A court can only be added back before its booking starts'; END IF;
  IF EXISTS(SELECT 1 FROM public.bookings occupied WHERE occupied.club_id=e.club_id AND occupied.court_id=_court_id AND occupied.date=i.instance_date AND occupied.status='active' AND occupied.start_time<v_booking.end_time AND occupied.end_time>v_booking.start_time) THEN RAISE EXCEPTION 'This court is already booked for that time'; END IF;
  IF EXISTS(SELECT 1 FROM public.light_sessions s JOIN public.bookings lit ON lit.id=s.booking_id WHERE lit.club_id=e.club_id AND lit.court_id=_court_id AND s.status='active') THEN RAISE EXCEPTION 'This court has lights running and cannot be added here'; END IF;
  v_count:=v_count+1;
 END LOOP;
 IF v_count=0 OR EXISTS(SELECT 1 FROM unnest(v_ids) original_id WHERE NOT EXISTS(SELECT 1 FROM public.bookings b WHERE b.id=original_id)) THEN RAISE EXCEPTION 'The original released bookings could not be found'; END IF;
 UPDATE public.club_event_instances SET released_court_ids=array_remove(released_court_ids,_court_id) WHERE id=i.id;
 UPDATE public.bookings SET status='active' WHERE id=ANY(v_ids) AND court_id=_court_id;
 INSERT INTO public.audit_events(club_id,actor_user_id,entity_type,entity_id,action,before_data,after_data) VALUES(e.club_id,auth.uid(),'club_event_instance',i.id,'event_court_restored',jsonb_build_object('court_id',_court_id),jsonb_build_object('court_id',_court_id,'date',i.instance_date,'booking_ids',v_ids));
 RETURN v_count;
END $$;
REVOKE ALL ON FUNCTION public.event_restore_court(uuid,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.event_restore_court(uuid,integer) TO authenticated,service_role;