CREATE OR REPLACE FUNCTION public.set_gobook_booking_partner(_booking_id uuid, _partner_member_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  b public.bookings;
  p public.club_members;
  v_clash text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Please log in again'; END IF;
  SELECT * INTO b FROM public.bookings WHERE id = _booking_id FOR UPDATE;
  IF b.id IS NULL THEN RAISE EXCEPTION 'Booking not found'; END IF;
  IF b.source IS DISTINCT FROM 'gobook' OR b.club_id IS NULL THEN
    RAISE EXCEPTION 'Only a GoBook booking can be changed this way';
  END IF;
  IF NOT (
    b.user_id = auth.uid()
    OR (b.club_member_id IS NOT NULL AND public.is_member_owner(b.club_member_id))
    OR public.is_club_admin_or_permitted(auth.uid(), b.club_id, 'bookings_others')
  ) THEN
    RAISE EXCEPTION 'Only the member who made this booking can add a partner';
  END IF;
  IF b.status IS DISTINCT FROM 'active' THEN RAISE EXCEPTION 'This booking is no longer active'; END IF;
  IF ((b.date + b.end_time) AT TIME ZONE 'Africa/Johannesburg') <= now() THEN
    RAISE EXCEPTION 'This booking has already ended';
  END IF;
  IF EXISTS (SELECT 1 FROM public.club_champs_matches m WHERE m.booking_id = b.id) THEN
    RAISE EXCEPTION 'This booking holds a tournament game. Its players come from the draw.';
  END IF;

  IF _partner_member_id IS NOT NULL THEN
    SELECT * INTO p FROM public.club_members WHERE id = _partner_member_id AND club_id = b.club_id;
    IF p.id IS NULL OR p.status::text <> 'active' OR p.role::text = 'visitor' THEN
      RAISE EXCEPTION 'Choose an active club member as partner';
    END IF;
    IF p.id = b.club_member_id OR (p.user_id IS NOT NULL AND p.user_id = b.user_id AND b.club_member_id IS NULL) THEN
      RAISE EXCEPTION 'Choose a different member as partner';
    END IF;
    SELECT p.name INTO v_clash
    FROM public.bookings o
    WHERE o.id <> b.id AND o.status = 'active' AND o.date = b.date
      AND o.booking_type IS DISTINCT FROM 'ops'
      AND o.start_time < b.end_time AND o.end_time > b.start_time
      AND p.id IN (o.club_member_id, o.opponent_member_id)
    LIMIT 1;
    IF v_clash IS NOT NULL THEN
      RAISE EXCEPTION '% is already booked on another court at this time.', v_clash;
    END IF;
  END IF;

  UPDATE public.bookings
     SET opponent_member_id = _partner_member_id,
         opponent_id = CASE WHEN _partner_member_id IS NULL THEN NULL ELSE p.user_id END
   WHERE id = b.id;

  INSERT INTO public.audit_events (club_id, actor_user_id, entity_type, entity_id, action, reason, before_data, after_data)
  VALUES (b.club_id, auth.uid(), 'booking', b.id, 'gobook_booking_partner_set',
          'Partner set on a GoBook booking in SquashHub',
          jsonb_build_object('opponent_member_id', b.opponent_member_id),
          jsonb_build_object('opponent_member_id', _partner_member_id));
  RETURN jsonb_build_object('ok', true, 'partner_member_id', _partner_member_id);
END $function$;

REVOKE ALL ON FUNCTION public.set_gobook_booking_partner(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_gobook_booking_partner(uuid, uuid) TO authenticated, service_role;