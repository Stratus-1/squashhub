CREATE OR REPLACE FUNCTION public._club_shelly_attendance_capable(_club_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT EXISTS(SELECT 1 FROM public.clubs cl WHERE cl.id=_club_id AND (
 cl.shelly_integration_enabled
 OR (cl.lights_integration_enabled AND EXISTS(SELECT 1 FROM public.courts c WHERE c.club_id=cl.id AND nullif(trim(c.relay_device_id),'') IS NOT NULL))
 OR EXISTS(SELECT 1 FROM public.club_devices d WHERE d.club_id=cl.id AND d.enabled AND d.provider='shelly' AND d.category IN ('access','lights') AND nullif(trim(d.shelly_device_id),'') IS NOT NULL)
 ));
$$;
REVOKE ALL ON FUNCTION public._club_shelly_attendance_capable(uuid) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public._booking_observation_enabled(_b public.bookings) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT COALESCE(_b.status='active' AND _b.source='squashhub' AND _b.booking_type='match' AND _b.event_id IS NULL AND _b.club_member_id IS NOT NULL
 AND NOT EXISTS(SELECT 1 FROM public.club_champs_matches m WHERE m.booking_id=_b.id)
 AND public._club_shelly_attendance_capable(_b.club_id)
 AND EXISTS(SELECT 1 FROM public.clubs cl WHERE cl.id=_b.club_id
 AND cl.attendance_observation_started_at IS NOT NULL
 AND (_b.date+_b.start_time) >= (cl.attendance_observation_started_at AT TIME ZONE 'Africa/Johannesburg')
 AND (_b.date+_b.start_time) < (COALESCE(cl.attendance_observation_until,'infinity'::timestamptz) AT TIME ZONE 'Africa/Johannesburg')),false);
$$;
REVOKE ALL ON FUNCTION public._booking_observation_enabled(public.bookings) FROM PUBLIC,anon,authenticated;
DO $$ DECLARE original text; changed text; BEGIN
 original := pg_get_functiondef('public.my_observation_bookings()'::regprocedure);
 changed := replace(original,'now()<cl.attendance_observation_until','now()<COALESCE(cl.attendance_observation_until,''infinity''::timestamptz) AND cl.geo_latitude BETWEEN -90 AND 90 AND cl.geo_longitude BETWEEN -180 AND 180 AND cl.geo_radius_m>0');
 IF changed=original THEN RAISE EXCEPTION 'Observation reader did not match expected definition'; END IF;
 EXECUTE changed;
 original := pg_get_functiondef('public.record_booking_observation(uuid,double precision,double precision,double precision,boolean)'::regprocedure);
 changed := replace(original,'now()>=cl.attendance_observation_until','now()>=COALESCE(cl.attendance_observation_until,''infinity''::timestamptz)');
 IF changed=original THEN RAISE EXCEPTION 'Observation writer did not match expected definition'; END IF;
 original := changed;
 changed := replace(original,'IF _latitude IS NULL OR _longitude IS NULL','IF cl.geo_latitude IS NULL OR cl.geo_longitude IS NULL OR cl.geo_radius_m IS NULL OR cl.geo_radius_m<=0 OR NOT (cl.geo_latitude BETWEEN -90 AND 90) OR NOT (cl.geo_longitude BETWEEN -180 AND 180) OR _latitude IS NULL OR _longitude IS NULL');
 IF changed=original THEN RAISE EXCEPTION 'Observation location guard did not match expected definition'; END IF;
 EXECUTE changed;
END $$;
COMMENT ON COLUMN public.clubs.attendance_observation_until IS 'Attendance-only test end. NULL with a non-NULL start means until explicitly stopped; clear the start to stop an open-ended test.';