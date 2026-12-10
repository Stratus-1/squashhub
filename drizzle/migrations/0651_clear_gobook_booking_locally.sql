CREATE OR REPLACE FUNCTION public.clear_gobook_booking_locally(_booking_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  b public.bookings;
  v_start timestamptz;
  v_end timestamptz;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Please log in again'; END IF;
  SELECT * INTO b FROM public.bookings WHERE id = _booking_id FOR UPDATE;
  IF b.id IS NULL THEN RAISE EXCEPTION 'Booking not found'; END IF;
  IF b.club_id IS NULL OR NOT public.is_club_admin_or_permitted(auth.uid(), b.club_id, 'bookings_others') THEN
    RAISE EXCEPTION 'Not authorised to clear this booking';
  END IF;
  IF b.source IS DISTINCT FROM 'gobook' THEN RAISE EXCEPTION 'Only a GoBook booking can be cleared this way'; END IF;
  IF b.status = 'cancelled' THEN RETURN jsonb_build_object('ok', true, 'already', true); END IF;

  v_start := (b.date + b.start_time) AT TIME ZONE 'Africa/Johannesburg';
  v_end := (b.date + b.end_time) AT TIME ZONE 'Africa/Johannesburg';
  IF v_end <= now() THEN RAISE EXCEPTION 'This booking has already ended'; END IF;
  IF v_start - now() >= interval '1 hour' THEN
    RAISE EXCEPTION 'GoBook can still cancel this booking. Use Cancel instead.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.club_champs_matches m WHERE m.booking_id = b.id) THEN
    RAISE EXCEPTION 'This booking holds a tournament game. Move the game first.';
  END IF;

  PERFORM set_config('app.cancel_checked', '1', true);
  UPDATE public.bookings SET status = 'cancelled', released_reason = 'removed_by_admin' WHERE id = b.id;

  INSERT INTO public.audit_events (club_id, actor_user_id, entity_type, entity_id, action, reason, before_data, after_data)
  VALUES (b.club_id, auth.uid(), 'booking', b.id, 'gobook_booking_cleared_locally',
          'GoBook refuses changes within one hour of the start',
          jsonb_build_object('status', b.status, 'external_id', b.external_id, 'date', b.date, 'start_time', b.start_time, 'court_id', b.court_id),
          jsonb_build_object('status', 'cancelled', 'released_reason', 'removed_by_admin'));
  RETURN jsonb_build_object('ok', true);
END $function$;

REVOKE ALL ON FUNCTION public.clear_gobook_booking_locally(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clear_gobook_booking_locally(uuid) TO authenticated, service_role;