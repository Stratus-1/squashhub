-- Player app: cancelling follows the club's booking rules, and slot-open notices are reachable.
-- Nothing is copied: the late-cancel decision stays in cancel_booking_checked() and the notice rules
-- stay in slot_watch_set() / slot_watch_list(). The Firebase Player API has no end-user JWT, so the
-- member's own login is asserted for the duration of the delegated call (same pattern as 0717).

CREATE OR REPLACE FUNCTION public.mobile_booking_cancel(p_sync_secret text, p_club_id uuid, p_member_id uuid, p_booking_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
DECLARE
  v_booking public.bookings%ROWTYPE;
  v_match_id text;
  v_uid uuid;
  v_prev_sub text := current_setting('request.jwt.claim.sub', true);
  v_prev_claims text := current_setting('request.jwt.claims', true);
  v_res jsonb := '{}'::jsonb;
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
    v_uid := COALESCE((SELECT cm.user_id FROM public.club_members cm WHERE cm.id = p_member_id), v_booking.user_id);
    IF v_uid IS NULL THEN
      UPDATE public.bookings SET status = 'cancelled' WHERE id = p_booking_id;
    ELSE
      -- The club's late-cancel rule (refusal or penalty) is decided by the shared web rule.
      PERFORM set_config('request.jwt.claim.sub', v_uid::text, true);
      PERFORM set_config('request.jwt.claims',
        jsonb_build_object('sub', v_uid, 'role', 'authenticated')::text, true);
      v_res := public.cancel_booking_checked(p_booking_id, 'Cancelled inside the late window (Player app)');
      PERFORM set_config('request.jwt.claim.sub', COALESCE(v_prev_sub, ''), true);
      PERFORM set_config('request.jwt.claims', COALESCE(v_prev_claims, ''), true);
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'bookingId', p_booking_id,
    'status', 'cancelled',
    'penalty', v_res->'penalty',
    'fee', COALESCE((v_res->>'fee')::numeric, 0)
  );
END;
$$;

-- What cancelling would do right now, so the app can show a penalty before the member confirms.
CREATE OR REPLACE FUNCTION public.mobile_booking_cancel_preview(p_sync_secret text, p_club_id uuid, p_member_id uuid, p_booking_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $$
DECLARE
  v_booking public.bookings%ROWTYPE;
  v_uid uuid;
  v_admin boolean := false;
  v_late boolean := false;
  s jsonb;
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

  IF (v_booking.date + v_booking.end_time) <= (now() AT TIME ZONE 'Africa/Johannesburg') THEN
    RETURN jsonb_build_object('canCancel', false, 'lateWindow', false, 'penaltyFee', 0,
      'reason', 'This booking has already ended and can no longer be cancelled');
  END IF;

  IF COALESCE(v_booking.source, 'squashhub') = 'club_event'
    AND COALESCE(v_booking.external_id, '') LIKE 'champ:%'
    AND COALESCE(v_booking.external_id, '') LIKE '%:match:%' THEN
    RETURN jsonb_build_object('canCancel', true, 'lateWindow', false, 'penaltyFee', 0, 'reason', NULL);
  END IF;

  v_uid := COALESCE((SELECT cm.user_id FROM public.club_members cm WHERE cm.id = p_member_id), v_booking.user_id);
  s := public.booking_peak_late_status(p_booking_id);
  v_late := COALESCE((s->>'restrict_enabled')::boolean, false)
        AND COALESCE((s->>'peak')::boolean, false)
        AND COALESCE((s->>'in_late_window')::boolean, false);

  IF NOT v_late OR v_uid IS NULL THEN
    RETURN jsonb_build_object('canCancel', true, 'lateWindow', false, 'penaltyFee', 0, 'reason', NULL);
  END IF;

  v_admin := COALESCE(public.can_manage_club_bookings(v_uid, v_booking.club_id), false);
  IF v_admin THEN
    RETURN jsonb_build_object('canCancel', true, 'lateWindow', true, 'penaltyFee', 0, 'reason', NULL);
  ELSIF COALESCE((s->>'started')::boolean, false) THEN
    RETURN jsonb_build_object('canCancel', false, 'lateWindow', true, 'penaltyFee', 0,
      'reason', 'This peak booking has already started and can no longer be cancelled');
  ELSIF COALESCE((s->>'penalties_active')::boolean, false) AND COALESCE((s->>'late_cancel_allowed')::boolean, false) THEN
    RETURN jsonb_build_object('canCancel', true, 'lateWindow', true,
      'penaltyFee', COALESCE((s->>'late_cancel_fee')::numeric, 0), 'reason', NULL);
  END IF;
  RETURN jsonb_build_object('canCancel', false, 'lateWindow', true, 'penaltyFee', 0,
    'reason', 'Peak bookings can''t be cancelled once the previous slot has started. Please contact the club.');
END;
$$;

REVOKE ALL ON FUNCTION public.mobile_booking_cancel_preview(text, uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mobile_booking_cancel_preview(text, uuid, uuid, uuid) TO anon, service_role;

-- "Tell me when this slot opens": switch the member's own request on or off.
CREATE OR REPLACE FUNCTION public.mobile_slot_watch_set(
  p_sync_secret text, p_account_user_id uuid, p_club_id uuid, p_member_id uuid,
  p_court_id integer, p_date date, p_start time, p_end time, p_on boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 VOLATILE SECURITY DEFINER
 SET search_path TO 'public'
AS $$
DECLARE
  v_prev_sub text := current_setting('request.jwt.claim.sub', true);
  v_prev_claims text := current_setting('request.jwt.claims', true);
  v_on boolean;
BEGIN
  IF NOT public.mobile_internal_secret_ok(p_sync_secret) THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;
  IF p_account_user_id IS NULL OR p_club_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.club_members m
    WHERE m.id = p_member_id AND m.club_id = p_club_id AND m.status = 'active'
      AND m.user_id = p_account_user_id
  ) THEN
    RAISE EXCEPTION 'Active club membership required' USING ERRCODE = '42501';
  END IF;

  PERFORM set_config('request.jwt.claim.sub', p_account_user_id::text, true);
  PERFORM set_config('request.jwt.claims',
    jsonb_build_object('sub', p_account_user_id, 'role', 'authenticated')::text, true);

  v_on := public.slot_watch_set(p_member_id, p_court_id, p_date, p_start, p_end, p_on);

  PERFORM set_config('request.jwt.claim.sub', COALESCE(v_prev_sub, ''), true);
  PERFORM set_config('request.jwt.claims', COALESCE(v_prev_claims, ''), true);

  RETURN jsonb_build_object('watching', COALESCE(v_on, false));
END;
$$;

-- How many members are waiting per booked slot on a day (numbers only, never names).
CREATE OR REPLACE FUNCTION public.mobile_slot_watch_list(
  p_sync_secret text, p_account_user_id uuid, p_club_id uuid, p_member_id uuid, p_date date)
 RETURNS jsonb
 LANGUAGE plpgsql
 VOLATILE SECURITY DEFINER
 SET search_path TO 'public'
AS $$
DECLARE
  v_prev_sub text := current_setting('request.jwt.claim.sub', true);
  v_prev_claims text := current_setting('request.jwt.claims', true);
  v_rows jsonb;
BEGIN
  IF NOT public.mobile_internal_secret_ok(p_sync_secret) THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;
  IF p_account_user_id IS NULL OR p_club_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.club_members m
    WHERE m.id = p_member_id AND m.club_id = p_club_id AND m.status = 'active'
      AND m.user_id = p_account_user_id
  ) THEN
    RAISE EXCEPTION 'Active club membership required' USING ERRCODE = '42501';
  END IF;

  PERFORM set_config('request.jwt.claim.sub', p_account_user_id::text, true);
  PERFORM set_config('request.jwt.claims',
    jsonb_build_object('sub', p_account_user_id, 'role', 'authenticated')::text, true);

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'courtId', l.court_id,
           'startTime', to_char(l.start_time, 'HH24:MI'),
           'endTime', to_char(l.end_time, 'HH24:MI'),
           'waiting', l.waiting,
           'mine', COALESCE(l.mine, false)) ORDER BY l.court_id, l.start_time), '[]'::jsonb)
    INTO v_rows
    FROM public.slot_watch_list(p_club_id, p_date, p_member_id) l;

  PERFORM set_config('request.jwt.claim.sub', COALESCE(v_prev_sub, ''), true);
  PERFORM set_config('request.jwt.claims', COALESCE(v_prev_claims, ''), true);

  RETURN v_rows;
END;
$$;

REVOKE ALL ON FUNCTION public.mobile_slot_watch_set(text, uuid, uuid, uuid, integer, date, time, time, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mobile_slot_watch_set(text, uuid, uuid, uuid, integer, date, time, time, boolean) TO anon, service_role;
REVOKE ALL ON FUNCTION public.mobile_slot_watch_list(text, uuid, uuid, uuid, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mobile_slot_watch_list(text, uuid, uuid, uuid, date) TO anon, service_role;