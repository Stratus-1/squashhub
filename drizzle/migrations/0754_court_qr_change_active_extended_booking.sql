CREATE OR REPLACE FUNCTION public._court_qr_check_target(b public.bookings, _court_id integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE secret text; c public.courts; slot integer; minutes integer; part integer; part_start time;
BEGIN
  SELECT * INTO c FROM public.courts WHERE id=_court_id AND club_id=b.club_id AND COALESCE(is_external,false)=false FOR UPDATE;
  IF c.id IS NULL OR c.id=b.court_id THEN RAISE EXCEPTION 'Choose another court at your club'; END IF;
  IF EXISTS (SELECT 1 FROM public.light_sessions s WHERE s.court_id=c.id AND s.status='active') THEN
    RAISE EXCEPTION 'This court still has lights in use. Choose another court';
  END IF;
  IF b.lights_requested AND EXISTS (SELECT 1 FROM public.clubs WHERE id=b.club_id AND lights_integration_enabled)
     AND NULLIF(btrim(c.relay_device_id),'') IS NULL THEN RAISE EXCEPTION 'Automatic lights are not configured on this court'; END IF;
  IF EXISTS (SELECT 1 FROM public.bookings x WHERE x.club_id=b.club_id AND x.court_id=c.id AND x.id<>b.id
      AND x.date=b.date AND COALESCE(x.status,'active')='active' AND x.start_time<b.end_time AND x.end_time>b.start_time) THEN
    RAISE EXCEPTION 'Court already booked for part of this booking';
  END IF;
  SELECT s.value INTO secret FROM public.app_settings s
    WHERE s.key IN ('squashhub_mobile_internal_secret','mobile_private_internal_secret','lights_private_internal_secret')
      AND length(s.value)>=32 ORDER BY s.key LIMIT 1;
  IF secret IS NULL THEN RAISE EXCEPTION 'Court changes are not available from this page yet'; END IF;
  SELECT COALESCE(booking_slot_minutes,30) INTO slot FROM public.clubs WHERE id=b.club_id;
  minutes := extract(epoch FROM (b.end_time-b.start_time))::integer / 60;
  IF minutes<=0 OR slot<=0 OR minutes % slot <> 0 THEN RAISE EXCEPTION 'Ask the club to change this booking'; END IF;
  FOR part IN 0..(minutes/slot-1) LOOP
    part_start := (b.start_time+make_interval(mins=>part*slot))::time;
    IF b.date + part_start + make_interval(mins=>slot) <= now() AT TIME ZONE 'Africa/Johannesburg' THEN CONTINUE; END IF;
    PERFORM public.mobile_booking_assert_ready(secret,b.club_id,b.club_member_id,c.id,b.date,
      part_start,slot,b.opponent_member_id,b.id,b.guest_name);
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public._court_qr_check_target(public.bookings,integer) FROM PUBLIC,anon,authenticated;