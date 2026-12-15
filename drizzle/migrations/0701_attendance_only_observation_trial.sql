ALTER TABLE public.clubs ADD COLUMN attendance_observation_started_at timestamptz, ADD COLUMN attendance_observation_until timestamptz;
GRANT SELECT (attendance_observation_started_at, attendance_observation_until) ON public.clubs TO authenticated;
CREATE OR REPLACE FUNCTION public._booking_observation_enabled(_b public.bookings) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT COALESCE(_b.status='active' AND _b.source='squashhub' AND _b.booking_type='match' AND _b.event_id IS NULL AND _b.club_member_id IS NOT NULL
 AND NOT EXISTS(SELECT 1 FROM public.club_champs_matches m WHERE m.booking_id=_b.id)
 AND EXISTS(SELECT 1 FROM public.clubs cl WHERE cl.id=_b.club_id AND cl.lights_integration_enabled
 AND cl.geo_latitude IS NOT NULL AND cl.geo_longitude IS NOT NULL AND cl.geo_radius_m>0
 AND cl.attendance_observation_started_at IS NOT NULL AND cl.attendance_observation_until IS NOT NULL
 AND (_b.date+_b.start_time) >= (cl.attendance_observation_started_at AT TIME ZONE 'Africa/Johannesburg')
 AND (_b.date+_b.start_time) < (cl.attendance_observation_until AT TIME ZONE 'Africa/Johannesburg')),false);
$$;
REVOKE ALL ON FUNCTION public._booking_observation_enabled(public.bookings) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.my_observation_bookings() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT COALESCE(jsonb_agg(jsonb_build_object('booking_id',b.id,'club_id',b.club_id,'court_name',c.name,'date',b.date,'start_time',b.start_time,'end_time',b.end_time,'grace_minutes',10,'latitude',cl.geo_latitude,'longitude',cl.geo_longitude,'radius_m',cl.geo_radius_m,'attendance_only',true,'arrived',EXISTS(SELECT 1 FROM public.booking_arrivals a WHERE a.booking_id=b.id)) ORDER BY b.start_time),'[]'::jsonb)
 FROM public.bookings b JOIN public.courts c ON c.id=b.court_id JOIN public.clubs cl ON cl.id=b.club_id
 WHERE auth.uid() IS NOT NULL AND b.date=(now() AT TIME ZONE 'Africa/Johannesburg')::date
 AND (now() AT TIME ZONE 'Africa/Johannesburg') < b.date+b.end_time
 AND now()>=cl.attendance_observation_started_at AND now()<cl.attendance_observation_until
 AND public._booking_observation_enabled(b)
 AND NOT public._booking_arrival_checked(b)
 AND EXISTS(SELECT 1 FROM public.club_members m WHERE m.club_id=b.club_id AND m.status='active' AND m.user_id=auth.uid() AND m.id IN(b.club_member_id,b.opponent_member_id));
$$;
REVOKE ALL ON FUNCTION public.my_observation_bookings() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.my_observation_bookings() TO authenticated;
CREATE OR REPLACE FUNCTION public.record_booking_observation(_booking_id uuid,_latitude double precision,_longitude double precision,_accuracy_m double precision,_manual boolean DEFAULT false) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE b public.bookings; cl public.clubs; v_member uuid; v_dist double precision; v_now timestamp := now() AT TIME ZONE 'Africa/Johannesburg';
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Please log in again'; END IF;
 SELECT * INTO b FROM public.bookings WHERE id=_booking_id FOR UPDATE;
 SELECT m.id INTO v_member FROM public.club_members m WHERE m.club_id=b.club_id AND m.status='active' AND m.user_id=auth.uid() AND m.id IN(b.club_member_id,b.opponent_member_id) ORDER BY (m.id=b.club_member_id) DESC LIMIT 1;
 IF v_member IS NULL THEN RAISE EXCEPTION 'Only the players of this booking can record attendance'; END IF;
 SELECT * INTO cl FROM public.clubs WHERE id=b.club_id;
 IF NOT public._booking_observation_enabled(b) OR public._booking_arrival_checked(b) OR now()<cl.attendance_observation_started_at OR now()>=cl.attendance_observation_until THEN RETURN jsonb_build_object('ok',false,'reason','not_required'); END IF;
 IF v_now < b.date+b.start_time+interval '10 minutes' OR v_now >= b.date+b.end_time THEN RETURN jsonb_build_object('ok',false,'reason','outside_time'); END IF;
 IF EXISTS(SELECT 1 FROM public.booking_arrivals a WHERE a.booking_id=b.id) THEN RETURN jsonb_build_object('ok',true,'already',true); END IF;
 IF _latitude IS NULL OR _longitude IS NULL OR NOT (_latitude BETWEEN -90 AND 90) OR NOT (_longitude BETWEEN -180 AND 180) THEN RETURN jsonb_build_object('ok',false,'reason','no_position'); END IF;
 v_dist := public._geo_distance_m(_latitude,_longitude,cl.geo_latitude,cl.geo_longitude);
 IF _accuracy_m IS NULL OR _accuracy_m<=0 OR _accuracy_m>GREATEST(100,cl.geo_radius_m) THEN RETURN jsonb_build_object('ok',false,'reason','inaccurate'); END IF;
 IF v_dist>cl.geo_radius_m+LEAST(_accuracy_m,cl.geo_radius_m*0.5) THEN RETURN jsonb_build_object('ok',false,'reason','too_far','distance_m',round(v_dist)); END IF;
 INSERT INTO public.booking_arrivals(club_id,booking_id,club_member_id,user_id,source,distance_m,accuracy_m,recorded_by) VALUES(b.club_id,b.id,v_member,auth.uid(),CASE WHEN _manual THEN 'manual' ELSE 'geofence' END,round(v_dist)::int,round(_accuracy_m)::int,auth.uid());
 RETURN jsonb_build_object('ok',true);
END;
$$;
REVOKE ALL ON FUNCTION public.record_booking_observation(uuid,double precision,double precision,double precision,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.record_booking_observation(uuid,double precision,double precision,double precision,boolean) TO authenticated;