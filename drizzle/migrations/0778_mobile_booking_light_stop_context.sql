-- Booking detail for the Player app also reports whether the booking's own light session may be
-- stopped over Bluetooth. Corrected from the first submission: the COALESCE( ( ... ), false) was
-- missing its closing parenthesis (42601), and a booking the player cancelled while it was running
-- keeps the stop only for that exact club / member / booking / session / relay, with no other
-- booking, light session or championship game using the court.
CREATE OR REPLACE FUNCTION public.mobile_booking_detail_payload(
  p_sync_secret text,
  p_club_id uuid,
  p_member_id uuid,
  p_booking_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_booking public.bookings%ROWTYPE;
  v_session public.light_sessions%ROWTYPE;
  v_court public.courts%ROWTYPE;
  v_now timestamptz := now();
  v_local_now timestamp without time zone := timezone('Africa/Johannesburg', now());
  v_can_stop_offline boolean := false;
  v_reason text := 'no_active_booking_light_session';
BEGIN
  IF NOT public.mobile_internal_secret_ok(p_sync_secret) THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
    AND club_id = p_club_id
    AND (club_member_id = p_member_id OR opponent_member_id = p_member_id)
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking was not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_court
  FROM public.courts
  WHERE id = v_booking.court_id
    AND club_id = p_club_id;

  SELECT * INTO v_session
  FROM public.light_sessions
  WHERE booking_id = p_booking_id
    AND club_id = p_club_id
    AND court_id = v_booking.court_id
    AND status = 'active'
  ORDER BY started_at DESC
  LIMIT 1;

  IF FOUND THEN
    v_reason := 'shared_or_not_booking_owner';
    v_can_stop_offline := COALESCE((
      -- A booking the player has just cancelled keeps this stop while its own light
      -- session is still open (the club relay could not be reached to switch it off).
      COALESCE(v_booking.status, 'active') IN ('active', 'cancelled')
      AND v_booking.club_member_id = p_member_id
      AND v_booking.user_id = v_session.user_id
      AND EXISTS (
        SELECT 1
        FROM public.club_members cm
        WHERE cm.id = p_member_id
          AND cm.club_id = p_club_id
          AND cm.user_id = v_session.user_id
      )
      AND v_booking.date = v_local_now::date
      AND v_booking.start_time <= v_local_now::time
      AND v_booking.end_time > v_local_now::time
      AND v_court.relay_device_id IS NOT NULL
      AND NULLIF(trim(v_court.relay_ble_mac), '') IS NOT NULL
      AND NOT EXISTS (
        SELECT 1
        FROM public.bookings peer
        WHERE peer.club_id = p_club_id
          AND peer.court_id = v_booking.court_id
          AND peer.id <> v_booking.id
          AND COALESCE(peer.status, 'active') = 'active'
          AND peer.date = v_local_now::date
          AND peer.start_time <= v_local_now::time
          AND peer.end_time > v_local_now::time
      )
      AND NOT EXISTS (
        SELECT 1
        FROM public.light_sessions peer_session
        WHERE peer_session.club_id = p_club_id
          AND peer_session.court_id = v_booking.court_id
          AND peer_session.id <> v_session.id
          AND peer_session.status = 'active'
      )
      AND NOT EXISTS (
        SELECT 1
        FROM public.club_champs_matches match
        WHERE match.court_id = v_booking.court_id
          AND match.scheduled_date = v_local_now::date
          AND lower(COALESCE(match.status, 'scheduled')) NOT IN ('completed', 'forfeited', 'walkover', 'cancelled')
          AND match.scheduled_time <= v_local_now::time
          AND match.scheduled_time + interval '30 minutes' > v_local_now::time
      )), false);

    IF v_can_stop_offline THEN
      v_reason := CASE WHEN COALESCE(v_booking.status, 'active') = 'cancelled'
        THEN 'validated_cancelled_booking_stop' ELSE 'validated_single_booking_use' END;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'booking', public.mobile_booking_row_payload(v_booking) || jsonb_build_object(
      'light_stop', CASE WHEN v_session.id IS NULL THEN NULL ELSE jsonb_build_object(
        'session_id', v_session.id,
        'booking_id', v_booking.id,
        'club_id', p_club_id,
        'member_id', v_booking.club_member_id,
        'relay_device_id', v_court.relay_device_id,
        'relay_mac', v_court.relay_ble_mac,
        'relay_channel', COALESCE(v_court.relay_channel, 0),
        'validated_at', v_now,
        'can_stop_offline', v_can_stop_offline,
        'reason', v_reason
      ) END
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.mobile_booking_detail_payload(text, uuid, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mobile_booking_detail_payload(text, uuid, uuid, uuid) TO anon, authenticated, service_role;
