DO $migration$
DECLARE d text;
BEGIN
 d := pg_get_functiondef('public.court_qr_booking_book(uuid,integer,date,time without time zone,uuid)'::regprocedure);
 d := replace(d, '_opponent_member_id uuid DEFAULT NULL::uuid)', '_opponent_member_id uuid, _share_light_fees boolean)');
 IF position('_share_light_fees boolean' in d)=0 THEN RAISE EXCEPTION 'Booking signature changed'; END IF;
 IF position('_opponent_member_id, true, false, ''booker'', NULL' in d)=0 THEN RAISE EXCEPTION 'Booking writer changed'; END IF;
 d := replace(d, '_opponent_member_id, true, false, ''booker'', NULL', '_opponent_member_id, true, false, CASE WHEN _opponent_member_id IS NOT NULL AND COALESCE(_share_light_fees, true) THEN ''split'' ELSE ''booker'' END, NULL');
 d := replace(d, '''date'', _date, ''start_time'', _start_time)', '''date'', _date, ''start_time'', _start_time, ''light_fee_split'', CASE WHEN _opponent_member_id IS NOT NULL AND COALESCE(_share_light_fees, true) THEN ''split'' ELSE ''booker'' END)');
 EXECUTE d;
 d := pg_get_functiondef('public.court_qr_booking_day(uuid,date)'::regprocedure);
 IF position('RETURN public.mobile_booking_availability' in d)=0 THEN RAISE EXCEPTION 'Day response changed'; END IF;
 d := replace(d, 'RETURN public.mobile_booking_availability', 'RETURN jsonb_build_object(''rules'', (SELECT jsonb_build_object(''soloAllowed'', COALESCE((public._club_booking_rules(c, ctx.o_member)).allow_solo_bookings, true) AND NOT COALESCE((public._club_booking_rules(c, ctx.o_member)).require_visitor_for_member_booking, false)) FROM public.clubs c WHERE c.id = ctx.o_club)) || public.mobile_booking_availability');
 EXECUTE d;
END $migration$;
REVOKE ALL ON FUNCTION public.court_qr_booking_book(uuid,integer,date,time without time zone,uuid,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.court_qr_booking_book(uuid,integer,date,time without time zone,uuid,boolean) TO anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.court_qr_booking_book(_token uuid, _court_id integer, _date date, _start_time time without time zone, _opponent_member_id uuid DEFAULT NULL::uuid)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO public AS $function$
 SELECT public.court_qr_booking_book(_token,_court_id,_date,_start_time,_opponent_member_id,true);
$function$;