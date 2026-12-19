CREATE OR REPLACE FUNCTION public._court_qr_change_booking(_token uuid, _booking_id uuid)
RETURNS public.bookings LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ctx record; b public.bookings;
BEGIN
  SELECT * INTO ctx FROM public._court_qr_booking_ctx(_token);
  SELECT * INTO b FROM public.bookings WHERE id = _booking_id FOR UPDATE;
  IF b.id IS NULL OR b.club_id IS DISTINCT FROM ctx.o_club OR NOT
     (COALESCE(b.club_member_id = ctx.o_member,false) OR COALESCE(b.opponent_member_id = ctx.o_member,false)) THEN
    RAISE EXCEPTION 'That booking is not yours';
  END IF;
  IF COALESCE(b.status,'active') <> 'active' OR b.event_id IS NOT NULL OR b.challenge_id IS NOT NULL
     OR b.ops_purpose IS NOT NULL OR b.external_id IS NOT NULL OR COALESCE(b.source,'squashhub') <> 'squashhub'
     OR COALESCE(b.booking_type,'match') <> 'match'
     OR EXISTS (SELECT 1 FROM public.club_champs_matches x WHERE x.booking_id=b.id) THEN
    RAISE EXCEPTION 'Only ordinary SquashHub court bookings can change court here';
  END IF;
  IF b.date + b.end_time <= now() AT TIME ZONE 'Africa/Johannesburg' THEN RAISE EXCEPTION 'This booking has already ended'; END IF;
  IF EXISTS (SELECT 1 FROM public.light_sessions s WHERE s.booking_id=b.id AND s.status='active'
       AND (s.court_id IS DISTINCT FROM b.court_id OR s.manual_by_member_id IS NOT NULL)) THEN
    RAISE EXCEPTION 'Please wait for the previous light change to finish, or ask the club about manually operated lights';
  END IF;
  RETURN b;
END $$;
REVOKE ALL ON FUNCTION public._court_qr_change_booking(uuid,uuid) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public._court_qr_check_target(b public.bookings, _court_id integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE secret text; c public.courts; slot integer; minutes integer; part integer;
BEGIN
  SELECT * INTO c FROM public.courts WHERE id=_court_id AND club_id=b.club_id AND COALESCE(is_external,false)=false FOR UPDATE;
  IF c.id IS NULL OR c.id=b.court_id THEN RAISE EXCEPTION 'Choose another court at your club'; END IF;
  IF EXISTS (SELECT 1 FROM public.light_sessions s WHERE s.court_id=c.id AND s.status='active') THEN
    RAISE EXCEPTION 'This court still has lights in use. Choose another court';
  END IF;
  IF b.lights_requested AND EXISTS (SELECT 1 FROM public.clubs WHERE id=b.club_id AND lights_integration_enabled)
     AND NULLIF(btrim(c.relay_device_id),'') IS NULL THEN RAISE EXCEPTION 'Automatic lights are not configured on this court'; END IF;
  SELECT s.value INTO secret FROM public.app_settings s
    WHERE s.key IN ('squashhub_mobile_internal_secret','mobile_private_internal_secret','lights_private_internal_secret')
      AND length(s.value)>=32 ORDER BY s.key LIMIT 1;
  IF secret IS NULL THEN RAISE EXCEPTION 'Court changes are not available from this page yet'; END IF;
  SELECT COALESCE(booking_slot_minutes,30) INTO slot FROM public.clubs WHERE id=b.club_id;
  minutes := extract(epoch FROM (b.end_time-b.start_time))::integer / 60;
  IF minutes<=0 OR slot<=0 OR minutes % slot <> 0 THEN RAISE EXCEPTION 'Ask the club to change this booking'; END IF;
  FOR part IN 0..(minutes/slot-1) LOOP
    PERFORM public.mobile_booking_assert_ready(secret,b.club_id,b.club_member_id,c.id,b.date,
      (b.start_time+make_interval(mins=>part*slot))::time,slot,b.opponent_member_id,b.id,b.guest_name);
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public._court_qr_check_target(public.bookings,integer) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.court_qr_booking_change_options(_token uuid, _booking_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b public.bookings; c record; targets jsonb := '[]'::jsonb;
BEGIN
  b := public._court_qr_change_booking(_token,_booking_id);
  FOR c IN SELECT id,name FROM public.courts WHERE club_id=b.club_id AND id<>b.court_id AND COALESCE(is_external,false)=false ORDER BY id LOOP
    BEGIN
      PERFORM public._court_qr_check_target(b,c.id);
      targets := targets || jsonb_build_array(jsonb_build_object('id',c.id,'name',c.name));
    EXCEPTION WHEN OTHERS THEN
      IF SQLSTATE NOT IN ('P0001','22023','23514','42501','P0002') THEN RAISE; END IF;
    END;
  END LOOP;
  RETURN jsonb_build_object('courts',targets,'courtId',b.court_id);
END $$;

CREATE OR REPLACE FUNCTION public.court_qr_booking_change_court(_token uuid, _booking_id uuid, _court_id integer, _from_court_id integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b public.bookings; ctx record;
BEGIN
  b := public._court_qr_change_booking(_token,_booking_id);
  IF b.court_id IS DISTINCT FROM _from_court_id THEN RAISE EXCEPTION 'This booking has changed. Please reload and try again'; END IF;
  PERFORM public._court_qr_check_target(b,_court_id);
  SELECT * INTO ctx FROM public._court_qr_booking_ctx(_token);
  UPDATE public.bookings SET court_id=_court_id WHERE id=b.id;
  INSERT INTO public.audit_events(club_id,actor_user_id,actor_label,entity_type,entity_id,action,reason,before_data,after_data)
  VALUES(b.club_id,NULL,ctx.o_name || ' (court QR sign-in)','booking',b.id,'court_qr_booking_court_changed',
    'Court changed from the court QR page; date, time and players unchanged',
    jsonb_build_object('court_id',b.court_id,'date',b.date,'start_time',b.start_time,'end_time',b.end_time),
    jsonb_build_object('court_id',_court_id,'date',b.date,'start_time',b.start_time,'end_time',b.end_time));
  RETURN jsonb_build_object('ok',true,'lightsRequested',b.lights_requested);
END $$;
REVOKE ALL ON FUNCTION public.court_qr_booking_change_options(uuid,uuid),public.court_qr_booking_change_court(uuid,uuid,integer,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.court_qr_booking_change_options(uuid,uuid),public.court_qr_booking_change_court(uuid,uuid,integer,integer) TO anon,authenticated,service_role;