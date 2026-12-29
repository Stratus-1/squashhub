-- Player app: a named visitor when changing a booking, and End game for the member's own game.
--
-- Functions only: no table, column, row, setting or web function is changed.
-- Applies after 20261229100000_mobile_booking_shared_light_fee.sql (it carries that file's
-- shared light-fee rule forward unchanged).
--
-- 1. mobile_booking_update gains p_guest_name text DEFAULT NULL as its last argument, matching
--    mobile_booking_create. The 12-argument function is dropped first so that a call without
--    the new argument resolves to exactly one function; such calls behave as before.
--      * p_guest_name omitted / NULL, no opponent member: the saved name stays as it is.
--      * p_guest_name given: trimmed, cut to 80 characters, checked by the existing
--        mobile_booking_assert_ready visitor argument and saved; '' removes the visitor.
--      * an opponent member chosen: the visitor name is cleared.
--      * a saved fixture label (league / round / "A — B") is never touched, as before.
--    Every other check and value is the function as it stood.
--
-- 2. mobile_player_end_booking_game only calls the existing end_booking_game as the member's
--    own login. It writes nothing itself and takes no fee from the caller.

DROP FUNCTION IF EXISTS public.mobile_booking_update(text, uuid, uuid, uuid, integer, date, time without time zone, integer, uuid, boolean, boolean, text);

CREATE OR REPLACE FUNCTION public.mobile_booking_update(p_sync_secret text, p_club_id uuid, p_member_id uuid, p_booking_id uuid, p_court_id integer, p_date date, p_start_time time without time zone, p_duration_minutes integer, p_opponent_member_id uuid DEFAULT NULL::uuid, p_is_friendly boolean DEFAULT true, p_lights_requested boolean DEFAULT false, p_light_fee_split text DEFAULT 'booker'::text, p_guest_name text DEFAULT NULL::text)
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
  v_label boolean;
  v_guest_name text;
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

  -- The saved name is a fixture label (the same test mobile_booking_assert_ready uses to leave
  -- such bookings out of the limits): it is not a visitor and is never changed here.
  v_label := v_existing.guest_name IS NOT NULL
    AND (v_existing.guest_name ~* '\mleague\M' OR v_existing.guest_name ~* '\mround\s*\d' OR v_existing.guest_name LIKE '% — %');

  v_guest_name := CASE
    WHEN v_label THEN v_existing.guest_name
    WHEN p_opponent_member_id IS NOT NULL THEN NULL
    WHEN p_guest_name IS NULL THEN v_existing.guest_name
    ELSE NULLIF(left(btrim(p_guest_name), 80), '')
  END;

  -- NULL lets the readiness check read the saved name itself, exactly as it did before this
  -- argument existed; otherwise it is given the name that will be saved ('' = no visitor).
  v_ready := public.mobile_booking_assert_ready(
    p_sync_secret,
    p_club_id,
    p_member_id,
    p_court_id,
    p_date,
    p_start_time,
    p_duration_minutes,
    p_opponent_member_id,
    p_booking_id,
    CASE WHEN v_label OR (p_guest_name IS NULL AND p_opponent_member_id IS NULL) THEN NULL
         ELSE COALESCE(v_guest_name, '') END
  );

  UPDATE public.bookings
  SET
    court_id = p_court_id,
    date = p_date,
    start_time = p_start_time,
    end_time = (v_ready->>'endTime')::time,
    opponent_id = NULLIF(v_ready->>'opponentUserId', '')::uuid,
    opponent_member_id = p_opponent_member_id,
    guest_name = v_guest_name,
    is_friendly = COALESCE(p_is_friendly, true),
    lights_requested = COALESCE(p_lights_requested, false),
    light_fee_split = CASE WHEN p_light_fee_split IN ('split','shared') AND p_opponent_member_id IS NOT NULL THEN 'shared' ELSE 'booker' END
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

-- Same callers as the function it replaces.
REVOKE ALL ON FUNCTION public.mobile_booking_update(text, uuid, uuid, uuid, integer, date, time without time zone, integer, uuid, boolean, boolean, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mobile_booking_update(text, uuid, uuid, uuid, integer, date, time without time zone, integer, uuid, boolean, boolean, text, text) TO anon, authenticated, service_role;

-- 2. End game from the Player app: the member's own login, the existing function, nothing else.
CREATE OR REPLACE FUNCTION public.mobile_player_end_booking_game(
  p_sync_secret text, p_account_user_id uuid, p_club_id uuid, p_member_id uuid,
  p_booking_id uuid, p_confirm boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_prev_sub text := current_setting('request.jwt.claim.sub', true);
  v_prev_claims text := current_setting('request.jwt.claims', true);
  v_result jsonb;
BEGIN
  IF NOT public.mobile_internal_secret_ok(p_sync_secret) THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;
  IF p_account_user_id IS NULL OR p_club_id IS NULL OR p_member_id IS NULL OR p_booking_id IS NULL THEN
    RAISE EXCEPTION 'Active club membership required' USING ERRCODE = '42501';
  END IF;

  -- The selected member is an active member of the selected club and is this login's own.
  IF NOT EXISTS (
    SELECT 1 FROM public.club_members m
    WHERE m.id = p_member_id AND m.club_id = p_club_id AND m.status = 'active'
      AND m.user_id = p_account_user_id) THEN
    RAISE EXCEPTION 'Only the member''s own login can end this game' USING ERRCODE = '42501';
  END IF;

  -- The booking is at the selected club and the selected member is one of its two players
  -- (rows saved without a member fall back to the login). end_booking_game repeats its own
  -- player check under the login below; this only narrows it to the selected club and member.
  IF NOT EXISTS (
    SELECT 1 FROM public.bookings b
    WHERE b.id = p_booking_id AND b.club_id = p_club_id
      AND (b.club_member_id = p_member_id
        OR b.opponent_member_id = p_member_id
        OR (b.club_member_id IS NULL AND b.user_id = p_account_user_id)
        OR (b.opponent_member_id IS NULL AND b.opponent_id = p_account_user_id))) THEN
    RAISE EXCEPTION 'Booking not found at this club' USING ERRCODE = '42501';
  END IF;

  -- Transaction-local: auth.uid() inside end_booking_game is the verified account.
  PERFORM set_config('request.jwt.claim.sub', p_account_user_id::text, true);
  PERFORM set_config('request.jwt.claims',
    jsonb_build_object('sub', p_account_user_id, 'role', 'authenticated')::text, true);

  v_result := public.end_booking_game(p_booking_id, COALESCE(p_confirm, false));

  PERFORM set_config('request.jwt.claim.sub', COALESCE(v_prev_sub, ''), true);
  PERFORM set_config('request.jwt.claims', COALESCE(v_prev_claims, ''), true);

  RETURN v_result;
END;
$function$;

REVOKE ALL ON FUNCTION public.mobile_player_end_booking_game(text, uuid, uuid, uuid, uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mobile_player_end_booking_game(text, uuid, uuid, uuid, uuid, boolean) TO anon, service_role;
