CREATE OR REPLACE FUNCTION public.set_booking_opponent(_booking_id uuid, _opponent_member_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  b public.bookings;
  p public.club_members;
  v_booker text;
  v_court text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Please log in again'; END IF;
  SELECT * INTO b FROM public.bookings WHERE id = _booking_id FOR UPDATE;
  IF b.id IS NULL THEN RAISE EXCEPTION 'Booking not found'; END IF;
  IF b.club_id IS NULL OR COALESCE(b.source, 'squashhub') <> 'squashhub' THEN
    RAISE EXCEPTION 'The opponent on this booking cannot be changed here';
  END IF;
  IF NOT (
    b.user_id = auth.uid()
    OR (b.club_member_id IS NOT NULL AND public.is_member_owner(b.club_member_id))
    OR (b.booked_by_member_id IS NOT NULL AND public.is_member_owner(b.booked_by_member_id))
    OR public.is_club_admin_or_permitted(auth.uid(), b.club_id, 'bookings_others')
  ) THEN
    RAISE EXCEPTION 'Only the member who made this booking can change the opponent';
  END IF;
  IF b.status IS DISTINCT FROM 'active' THEN RAISE EXCEPTION 'This booking is no longer active'; END IF;
  IF ((b.date + b.end_time) AT TIME ZONE 'Africa/Johannesburg') <= now() THEN
    RAISE EXCEPTION 'This booking has already ended';
  END IF;
  IF COALESCE(b.booking_type, 'match') <> 'match' OR b.event_id IS NOT NULL THEN
    RAISE EXCEPTION 'The players on this booking come from the event or fixture';
  END IF;
  IF b.challenge_id IS NOT NULL THEN
    RAISE EXCEPTION 'This is a ladder challenge. Cancel the challenge to play someone else.';
  END IF;
  IF NULLIF(btrim(COALESCE(b.guest_name, '')), '') IS NOT NULL THEN
    RAISE EXCEPTION 'This booking has a visitor or guest. Cancel it and book again to change the player.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.club_champs_matches m WHERE m.booking_id = b.id) THEN
    RAISE EXCEPTION 'This booking holds a tournament game. Its players come from the draw.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.light_sessions s WHERE s.booking_id = b.id AND s.ended_at IS NOT NULL) THEN
    RAISE EXCEPTION 'The court-light fee for this booking has already been charged, so the opponent can no longer be changed.';
  END IF;

  IF _opponent_member_id IS NOT NULL THEN
    SELECT * INTO p FROM public.club_members WHERE id = _opponent_member_id AND club_id = b.club_id;
    IF p.id IS NULL OR p.status::text <> 'active' OR p.role::text = 'visitor' THEN
      RAISE EXCEPTION 'Choose an active club member as opponent';
    END IF;
    IF p.id = b.club_member_id OR (p.user_id IS NOT NULL AND p.user_id = b.user_id AND b.club_member_id IS NULL) THEN
      RAISE EXCEPTION 'Choose a different member as opponent';
    END IF;
  END IF;

  IF _opponent_member_id IS NOT DISTINCT FROM b.opponent_member_id THEN
    RETURN jsonb_build_object('ok', true, 'opponent_member_id', _opponent_member_id, 'unchanged', true);
  END IF;

  -- The booking's own guards (same-time bookings, peak limits, court age rule) run on this update.
  UPDATE public.bookings
     SET opponent_member_id = _opponent_member_id,
         opponent_id = CASE WHEN _opponent_member_id IS NULL THEN NULL ELSE p.user_id END
   WHERE id = b.id
   RETURNING * INTO b;

  IF _opponent_member_id IS NOT NULL THEN
    SELECT name INTO v_booker FROM public.club_members WHERE id = b.club_member_id;
    SELECT name INTO v_court FROM public.courts WHERE id = b.court_id;
    INSERT INTO public.notifications (club_member_id, user_id, title, message, type, url, data)
    VALUES (
      p.id,
      COALESCE(p.user_id, '00000000-0000-0000-0000-000000000000'),
      'Court booked with you',
      COALESCE(v_booker, 'A player') || ' booked ' || COALESCE(v_court, 'a court') || ' on ' || b.date::text || ' at ' || substring(b.start_time::text from 1 for 5),
      'booking',
      '/bookings?date=' || b.date::text,
      public.booking_notice_data(b)
    );
  END IF;

  INSERT INTO public.audit_events (club_id, actor_user_id, entity_type, entity_id, action, reason, before_data, after_data)
  SELECT b.club_id, auth.uid(), 'booking', b.id, 'booking_opponent_changed',
         'Opponent changed on a court booking',
         jsonb_build_object('opponent_member_id', o.opponent_member_id),
         jsonb_build_object('opponent_member_id', _opponent_member_id)
  FROM (SELECT (SELECT ae.after_data->>'opponent_member_id' FROM public.audit_events ae WHERE false) AS x, NULL::uuid AS opponent_member_id) o;

  RETURN jsonb_build_object('ok', true, 'opponent_member_id', _opponent_member_id);
END $function$;

REVOKE ALL ON FUNCTION public.set_booking_opponent(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_booking_opponent(uuid, uuid) TO authenticated, service_role;