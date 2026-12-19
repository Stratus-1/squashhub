-- A booking whose game has already finished can no longer be cancelled from any app screen.
-- The court QR page already refused this; the web and Player app paths now refuse it too.

CREATE OR REPLACE FUNCTION public.cancel_booking_checked(_booking_id uuid, _reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
DECLARE b public.bookings; s jsonb; v_admin boolean; v_owner boolean; v_fee numeric := 0; v_kind text := NULL;
BEGIN
  SELECT * INTO b FROM public.bookings WHERE id = _booking_id;
  IF b.id IS NULL THEN RAISE EXCEPTION 'Booking not found'; END IF;
  IF b.status = 'cancelled' THEN RETURN jsonb_build_object('ok', true, 'already', true); END IF;
  v_admin := public.can_manage_club_bookings(auth.uid(), b.club_id);
  v_owner := b.user_id = auth.uid() OR EXISTS (SELECT 1 FROM public.club_members cm WHERE cm.id = b.club_member_id AND cm.user_id = auth.uid());
  IF NOT v_admin AND NOT v_owner THEN RAISE EXCEPTION 'Not authorised to cancel this booking'; END IF;

  -- A game that has already finished stays on the record: it can no longer be cancelled.
  IF (b.date + b.end_time) <= (now() AT TIME ZONE 'Africa/Johannesburg') THEN
    RAISE EXCEPTION 'This booking has already ended and can no longer be cancelled';
  END IF;

  s := public.booking_peak_late_status(_booking_id);
  IF (s->>'restrict_enabled')::boolean AND (s->>'peak')::boolean AND (s->>'in_late_window')::boolean THEN
    IF v_admin THEN
      IF COALESCE(trim(_reason), '') = '' THEN RAISE EXCEPTION 'A reason is required to cancel inside the late-cancellation window'; END IF;
      v_kind := 'admin_late_cancel';
    ELSIF (s->>'started')::boolean THEN
      RAISE EXCEPTION 'This peak booking has already started and can no longer be cancelled';
    ELSIF (s->>'penalties_active')::boolean AND (s->>'late_cancel_allowed')::boolean THEN
      v_kind := 'late_cancel'; v_fee := (s->>'late_cancel_fee')::numeric;
    ELSE
      RAISE EXCEPTION 'Peak bookings can''t be cancelled once the previous slot has started. Please contact the club.';
    END IF;
  END IF;

  PERFORM set_config('app.cancel_checked', '1', true);
  UPDATE public.bookings SET status = 'cancelled' WHERE id = _booking_id;

  IF v_kind = 'admin_late_cancel' THEN
    INSERT INTO public.booking_penalties(club_id, booking_id, club_member_id, kind, amount, status, reason, actor_user_id, booking_date, booking_start, court_id, waived_by, waived_at, waive_reason)
    VALUES (b.club_id, b.id, b.club_member_id, 'admin_late_cancel', 0, 'waived', _reason, auth.uid(), b.date, b.start_time, b.court_id, auth.uid(), now(), _reason)
    ON CONFLICT (booking_id) DO NOTHING;
  ELSIF v_kind = 'late_cancel' THEN
    IF NOT EXISTS (SELECT 1 FROM public.booking_penalties WHERE booking_id = b.id) THEN
      PERFORM public._post_booking_penalty(b, 'late_cancel', v_fee, COALESCE(_reason, 'Member cancelled inside late window'));
    END IF;
  END IF;
  RETURN jsonb_build_object('ok', true, 'penalty', v_kind, 'fee', v_fee);
END $$;

CREATE OR REPLACE FUNCTION public.mobile_booking_cancel(p_sync_secret text, p_club_id uuid, p_member_id uuid, p_booking_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
DECLARE
  v_booking public.bookings%ROWTYPE;
  v_match_id text;
BEGIN
  IF NOT public.mobile_internal_secret_ok(p_sync_secret) THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
    AND club_id = p_club_id
    AND club_member_id = p_member_id
    AND COALESCE(status, 'active') = 'active'
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking cannot be cancelled from this account' USING ERRCODE = '42501';
  END IF;

  -- A game that has already finished stays on the record: it can no longer be cancelled.
  IF (v_booking.date + v_booking.end_time) <= (now() AT TIME ZONE 'Africa/Johannesburg') THEN
    RAISE EXCEPTION 'This booking has already ended and can no longer be cancelled';
  END IF;

  IF COALESCE(v_booking.source, 'squashhub') = 'club_event'
    AND COALESCE(v_booking.external_id, '') LIKE 'champ:%'
    AND COALESCE(v_booking.external_id, '') LIKE '%:match:%' THEN
    v_match_id := split_part(v_booking.external_id, ':match:', 2);
    IF v_match_id <> '' THEN
      BEGIN
        PERFORM public.unschedule_champ_match(v_match_id::uuid);
      EXCEPTION WHEN OTHERS THEN
        UPDATE public.bookings SET status = 'cancelled' WHERE id = p_booking_id;
      END;
    ELSE
      UPDATE public.bookings SET status = 'cancelled' WHERE id = p_booking_id;
    END IF;
  ELSE
    UPDATE public.bookings SET status = 'cancelled' WHERE id = p_booking_id;
  END IF;

  RETURN jsonb_build_object('bookingId', p_booking_id, 'status', 'cancelled');
END;
$$;
