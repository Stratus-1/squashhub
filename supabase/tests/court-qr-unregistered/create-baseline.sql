CREATE OR REPLACE FUNCTION public.mobile_booking_create(p_sync_secret text, p_club_id uuid, p_member_id uuid, p_court_id integer, p_date date, p_start_time time without time zone, p_duration_minutes integer, p_opponent_member_id uuid DEFAULT NULL::uuid, p_is_friendly boolean DEFAULT true, p_lights_requested boolean DEFAULT false, p_light_fee_split text DEFAULT 'booker'::text, p_guest_name text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_ready jsonb; v_booking public.bookings%ROWTYPE; v_guest_name text; v_gobook boolean; v_gobook_api boolean;
BEGIN
  v_guest_name := NULLIF(left(btrim(COALESCE(p_guest_name, '')), 80), '');
  v_ready := public.mobile_booking_assert_ready(p_sync_secret,p_club_id,p_member_id,p_court_id,p_date,p_start_time,p_duration_minutes,p_opponent_member_id,NULL,v_guest_name);
  -- GoBook is the booking authority at these clubs. With the GoBook API the
  -- booking is saved as "not synced" and sent to GoBook by the retry worker;
  -- without it the booking cannot reach GoBook, so it is refused.
  SELECT COALESCE(NULLIF(c.external_booking_provider,''), CASE WHEN c.uses_gobook THEN 'gobook' END) = 'gobook',
         COALESCE(c.gobook_api_enabled, false)
    INTO v_gobook, v_gobook_api FROM public.clubs c WHERE c.id = p_club_id;
  IF COALESCE(v_gobook, false) AND NOT COALESCE(v_gobook_api, false) THEN
    RAISE EXCEPTION 'This club books its courts through GoBook. Please make this booking on the SquashHub website or on GoBook, so that it is placed on GoBook.' USING ERRCODE = 'check_violation';
  END IF;
  INSERT INTO public.bookings (club_id,court_id,user_id,club_member_id,date,start_time,end_time,opponent_id,opponent_member_id,guest_name,is_friendly,lights_requested,light_fee_split,source,status,gobook_sync_status,gobook_sync_next_at)
  VALUES (p_club_id,p_court_id,NULLIF(v_ready->>'memberUserId','')::uuid,p_member_id,p_date,p_start_time,(v_ready->>'endTime')::time,
    NULLIF(v_ready->>'opponentUserId','')::uuid,p_opponent_member_id,v_guest_name,COALESCE(p_is_friendly,true),COALESCE(p_lights_requested,false),
    CASE WHEN p_light_fee_split='split' THEN 'split' ELSE 'booker' END,'squashhub','active',
    CASE WHEN COALESCE(v_gobook, false) THEN 'pending' END, CASE WHEN COALESCE(v_gobook, false) THEN now() END)
  RETURNING * INTO v_booking;
  -- SMS / WhatsApp confirmation per the club's Booking rules; never blocks the booking.
  PERFORM public.wake_booking_confirmation(v_booking.id);
  RETURN jsonb_build_object('bookingId',v_booking.id,'status','created','booking',public.mobile_booking_row_payload(v_booking),'balance',v_ready->'balance',
    'gobookSync', v_booking.gobook_sync_status);
END;
$function$;
