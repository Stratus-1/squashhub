-- Player app: moving a peak booking to another time inside the late-cancellation window follows the
-- same club rule as cancelling it (0770). Only this guard is added; the rest of the function is unchanged.

CREATE OR REPLACE FUNCTION public.mobile_booking_update(p_sync_secret text, p_club_id uuid, p_member_id uuid, p_booking_id uuid, p_court_id integer, p_date date, p_start_time time without time zone, p_duration_minutes integer, p_opponent_member_id uuid DEFAULT NULL::uuid, p_is_friendly boolean DEFAULT true, p_lights_requested boolean DEFAULT false, p_light_fee_split text DEFAULT 'booker'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_existing public.bookings%ROWTYPE;
  v_ready jsonb;
  v_booking public.bookings%ROWTYPE;
  v_uid uuid;
  v_late jsonb;
BEGIN
  IF NOT public.mobile_internal_secret_ok(p_sync_secret) THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_existing
  FROM public.bookings
  WHERE id = p_booking_id
    AND club_id = p_club_id
    AND club_member_id = p_member_id
    AND COALESCE(status, 'active') = 'active'
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking cannot be changed from this account' USING ERRCODE = '42501';
  END IF;

  IF COALESCE(v_existing.source, 'squashhub') <> 'squashhub' THEN
    RAISE EXCEPTION 'This external booking must be changed on the club booking system' USING ERRCODE = '42501';
  END IF;

  -- Moving a peak booking to another time inside the club's late-cancellation window gives up the
  -- slot exactly as a cancellation does, so it may not sidestep that rule. A court-only change at
  -- the same time is not affected. The decision comes from booking_peak_late_status(), as on the web.
  IF v_existing.date IS DISTINCT FROM p_date OR v_existing.start_time IS DISTINCT FROM p_start_time THEN
    v_late := public.booking_peak_late_status(p_booking_id);
    IF COALESCE((v_late->>'restrict_enabled')::boolean, false)
       AND COALESCE((v_late->>'peak')::boolean, false)
       AND COALESCE((v_late->>'in_late_window')::boolean, false) THEN
      v_uid := COALESCE((SELECT cm.user_id FROM public.club_members cm WHERE cm.id = p_member_id), v_existing.user_id);
      IF v_uid IS NULL OR NOT COALESCE(public.can_manage_club_bookings(v_uid, p_club_id), false) THEN
        IF COALESCE((v_late->>'started')::boolean, false) THEN
          RAISE EXCEPTION 'This peak booking has already started and can no longer be moved';
        ELSIF COALESCE((v_late->>'penalties_active')::boolean, false)
              AND COALESCE((v_late->>'late_cancel_allowed')::boolean, false) THEN
          RAISE EXCEPTION 'This peak booking is inside the late-cancellation window. Cancel it (the late-cancel penalty applies) and book the new slot.';
        ELSE
          RAISE EXCEPTION 'Peak bookings can''t be moved once the previous slot has started. Please contact the club.';
        END IF;
      END IF;
    END IF;
  END IF;

  v_ready := public.mobile_booking_assert_ready(
    p_sync_secret,
    p_club_id,
    p_member_id,
    p_court_id,
    p_date,
    p_start_time,
    p_duration_minutes,
    p_opponent_member_id,
    p_booking_id
  );

  UPDATE public.bookings
  SET
    court_id = p_court_id,
    date = p_date,
    start_time = p_start_time,
    end_time = (v_ready->>'endTime')::time,
    opponent_id = NULLIF(v_ready->>'opponentUserId', '')::uuid,
    opponent_member_id = p_opponent_member_id,
    is_friendly = COALESCE(p_is_friendly, true),
    lights_requested = COALESCE(p_lights_requested, false),
    light_fee_split = CASE WHEN p_light_fee_split = 'split' THEN 'split' ELSE 'booker' END
  WHERE id = p_booking_id
  RETURNING * INTO v_booking;

  RETURN jsonb_build_object(
    'bookingId', v_booking.id,
    'status', 'updated',
    'booking', public.mobile_booking_row_payload(v_booking),
    'balance', v_ready->'balance'
  );
END;
$function$;
