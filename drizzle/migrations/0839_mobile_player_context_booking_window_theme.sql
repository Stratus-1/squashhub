CREATE OR REPLACE FUNCTION public.mobile_player_club_context(p_sync_secret text, p_club_id uuid, p_member_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_club public.clubs%ROWTYPE;
BEGIN
  IF NOT public.mobile_internal_secret_ok(p_sync_secret) THEN RAISE EXCEPTION 'Unauthorized' USING ERRCODE='42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.club_members WHERE id=p_member_id AND club_id=p_club_id) THEN RAISE EXCEPTION 'Member does not belong to selected club' USING ERRCODE='42501'; END IF;
  SELECT * INTO v_club FROM public.clubs WHERE id=p_club_id LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Club not found' USING ERRCODE='P0002'; END IF;
  v_club := public._club_booking_rules(v_club, p_member_id);
  RETURN jsonb_build_object(
    'club', jsonb_build_object('id',v_club.id,'name',v_club.name,'logo_url',v_club.logo_url,'subdomain',v_club.subdomain,
      'tenant_type',v_club.tenant_type,'honesty_bar_enabled',COALESCE(v_club.honesty_bar_enabled,false),
      'booking_slot_minutes',v_club.booking_slot_minutes,'booking_open_time',v_club.booking_open_time,'booking_last_slot_time',v_club.booking_last_slot_time,
      'booking_days_ahead',v_club.booking_days_ahead,
      'peak_weekday_start',v_club.peak_weekday_start,'peak_weekday_end',v_club.peak_weekday_end,'peak_weekend_start',v_club.peak_weekend_start,'peak_weekend_end',v_club.peak_weekend_end,
      'peak_day_overrides',v_club.peak_day_overrides,'max_bookings_per_day',v_club.max_bookings_per_day,'max_peak_bookings_per_day',v_club.max_peak_bookings_per_day,'peak_limit_off_same_day',COALESCE(v_club.peak_limit_off_same_day, false),'booking_limit_off_same_day',COALESCE(v_club.booking_limit_off_same_day, false),
      'block_back_to_back_bookings',COALESCE(v_club.block_back_to_back_bookings,false),'allow_solo_bookings',COALESCE(v_club.allow_solo_bookings,true),
      'require_visitor_for_member_booking',COALESCE(v_club.require_visitor_for_member_booking,false),'visitors_can_book',COALESCE(v_club.visitors_can_book,false),
      'visitor_booking_fee',COALESCE(v_club.visitor_booking_fee,0),'participation_active',COALESCE(v_club.participation_active,false),
      'door_geofence_enabled',v_club.door_geofence_enabled,
      'door_latitude',v_club.door_latitude,
      'door_longitude',v_club.door_longitude,
      'door_geofence_radius_m',v_club.door_geofence_radius_m,
      'door_button_near_only',v_club.door_button_near_only,
      'currency_symbol',COALESCE(v_club.currency_symbol,'R'),'theme',v_club.theme),
    'features',jsonb_build_object(
      'bookings',public.club_has_capability(p_club_id,'bookings'),
      'bar',public.club_has_capability(p_club_id,'bar') AND COALESCE(v_club.honesty_bar_enabled,false),
      'events',public.club_has_capability(p_club_id,'events'),
      'leagues',public.club_has_capability(p_club_id,'leagues'),
      'tournaments',public.club_has_capability(p_club_id,'tournaments'),
      'association',COALESCE(v_club.tenant_type,'club')='association'));
END; $function$