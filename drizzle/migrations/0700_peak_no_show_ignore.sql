ALTER TABLE public.booking_penalties DROP CONSTRAINT booking_penalties_status_check;
ALTER TABLE public.booking_penalties ADD CONSTRAINT booking_penalties_status_check
  CHECK (status = ANY (ARRAY['charged'::text, 'waived'::text, 'ignored'::text]));

-- An admin checked a possible no-show and decided it was not one: recorded with no charge.
CREATE OR REPLACE FUNCTION public.admin_ignore_booking_no_show(_booking_id uuid, _note text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE b public.bookings; v_pen uuid;
BEGIN
  SELECT * INTO b FROM public.bookings WHERE id = _booking_id;
  IF b.id IS NULL THEN RAISE EXCEPTION 'Booking not found'; END IF;
  IF NOT public.is_club_admin(auth.uid(), b.club_id) THEN RAISE EXCEPTION 'Not authorised'; END IF;
  IF EXISTS (SELECT 1 FROM public.booking_penalties WHERE booking_id = b.id) THEN
    RETURN jsonb_build_object('ok', true, 'already', true);
  END IF;
  INSERT INTO public.booking_penalties(club_id, booking_id, club_member_id, kind, amount, status, reason, actor_user_id, booking_date, booking_start, court_id)
  VALUES (b.club_id, b.id, b.club_member_id, 'no_show', 0, 'ignored', COALESCE(NULLIF(trim(_note), ''), 'Checked by admin: not a no-show'), auth.uid(), b.date, b.start_time, b.court_id)
  RETURNING id INTO v_pen;
  RETURN jsonb_build_object('ok', true, 'penalty_id', v_pen);
END $function$;

-- Undo an Ignore: the booking returns to the list of possible no-shows. Never touches a charge.
CREATE OR REPLACE FUNCTION public.admin_restore_ignored_no_show(_penalty_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE p public.booking_penalties;
BEGIN
  SELECT * INTO p FROM public.booking_penalties WHERE id = _penalty_id;
  IF p.id IS NULL THEN RAISE EXCEPTION 'Record not found'; END IF;
  IF NOT public.is_club_admin(auth.uid(), p.club_id) THEN RAISE EXCEPTION 'Not authorised'; END IF;
  IF p.status <> 'ignored' OR p.fee_payment_id IS NOT NULL THEN RAISE EXCEPTION 'Only an ignored no-show can be put back'; END IF;
  DELETE FROM public.booking_penalties WHERE id = p.id AND status = 'ignored';
  RETURN jsonb_build_object('ok', true);
END $function$;

REVOKE ALL ON FUNCTION public.admin_ignore_booking_no_show(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_restore_ignored_no_show(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_ignore_booking_no_show(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_restore_ignored_no_show(uuid) TO authenticated, service_role;