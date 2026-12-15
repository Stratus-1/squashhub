DO $migration$
DECLARE
  v_definition text;
  v_anchor text;
  v_replacement text;
BEGIN
  v_definition := pg_get_functiondef('public.mobile_booking_row_payload(public.bookings)'::regprocedure);
  v_anchor := '''external_id'', p_booking.external_id,';
  v_replacement := v_anchor || E'\n    ''gobook_sync_status'', p_booking.gobook_sync_status,\n    ''gobook_sync_error'', p_booking.gobook_sync_error,';
  IF strpos(v_definition, v_anchor) = 0 OR strpos(v_definition, '''gobook_sync_status''') > 0 THEN
    RAISE EXCEPTION 'Unexpected mobile_booking_row_payload definition; sync payload patch not applied';
  END IF;
  EXECUTE replace(v_definition, v_anchor, v_replacement);

  v_definition := pg_get_functiondef('public.mobile_player_home_payload_base(text,uuid,uuid,date,date)'::regprocedure);
  v_anchor := '''external_id'',b.external_id,';
  v_replacement := v_anchor || '''gobook_sync_status'',b.gobook_sync_status,''gobook_sync_error'',b.gobook_sync_error,';
  IF strpos(v_definition, v_anchor) = 0 OR strpos(v_definition, '''gobook_sync_status''') > 0 THEN
    RAISE EXCEPTION 'Unexpected mobile_player_home_payload_base definition; sync payload patch not applied';
  END IF;
  EXECUTE replace(v_definition, v_anchor, v_replacement);
END;
$migration$;