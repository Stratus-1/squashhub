-- "End game": a member finishes a game that is on. The booking then ends at that moment, so later times are free again.
-- It is not cancelled and stays in both players' history. No new columns.

-- Only an ordinary game booked in SquashHub: GoBook, tournament, event, league and maintenance bookings keep their own rules.
CREATE OR REPLACE FUNCTION public._booking_can_be_ended(_b public.bookings)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $$
  SELECT COALESCE(_b.status, 'active') = 'active' AND COALESCE(_b.source, 'squashhub') = 'squashhub'
     AND _b.external_id IS NULL AND _b.event_id IS NULL AND COALESCE(_b.booking_type, 'match') = 'match'
     AND NOT EXISTS (SELECT 1 FROM public.club_champs_matches m WHERE m.booking_id = _b.id)
$$;
REVOKE ALL ON FUNCTION public._booking_can_be_ended(public.bookings) FROM PUBLIC, anon, authenticated;

-- The rules for making or moving a booking also run when only its end time changes. They would refuse the partner who
-- ends the game, or a player who owes money. end_booking_game alone skips them, for its one update. Each trigger keeps
-- its own definition; a migration that makes one of these again must keep this condition.
DO $$
DECLARE t record;
BEGIN
  FOR t IN
    SELECT tgname, pg_get_triggerdef(oid) AS def FROM pg_trigger
     WHERE tgrelid = 'public.bookings'::regclass AND tgqual IS NULL AND tgname IN (
       'prevent_booking_participant_overlaps_trigger', 'trg_enforce_no_back_to_back_booking', 'trg_enforce_peak_booking_cap',
       'trg_guard_player_double_booking', 'trg_guard_scheduled_championship_booking', 'trg_prevent_overlapping_bookings',
       'zz_enforce_booking_credit_allowance')
  LOOP
    EXECUTE format('DROP TRIGGER %I ON public.bookings', t.tgname);
    EXECUTE replace(t.def, ' FOR EACH ROW EXECUTE ', ' FOR EACH ROW WHEN (COALESCE(current_setting(''app.ending_game'', true), '''') <> ''1'') EXECUTE ');
  END LOOP;

  -- An old limit let bookings end only on the hour or half hour. Where it still exists, it now holds for the start only.
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.bookings'::regclass AND conname = 'bookings_time_boundaries') THEN
    ALTER TABLE public.bookings DROP CONSTRAINT bookings_time_boundaries;
    ALTER TABLE public.bookings ADD CONSTRAINT bookings_time_boundaries
      CHECK (end_time > start_time AND EXTRACT(minute FROM start_time) IN (0, 30));
  END IF;
END $$;

-- Without _confirm it changes nothing and only says what ending the game costs the person asking.
CREATE OR REPLACE FUNCTION public.end_booking_game(_booking_id uuid, _confirm boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
DECLARE
  b public.bookings; cl public.clubs; l record; s jsonb;
  v_uid uuid := auth.uid();
  v_now timestamp := (now() AT TIME ZONE 'Africa/Johannesburg');
  v_booker boolean; v_opponent boolean; v_shared boolean;
  v_no_show boolean := false; v_penalty numeric := 0; v_rate numeric := 0;
BEGIN
  SELECT * INTO b FROM public.bookings WHERE id = _booking_id FOR UPDATE;
  IF b.id IS NULL THEN RAISE EXCEPTION 'Booking not found'; END IF;
  v_booker := COALESCE(b.user_id = v_uid, false)
    OR EXISTS (SELECT 1 FROM public.club_members m WHERE m.id = b.club_member_id AND m.user_id = v_uid);
  v_opponent := COALESCE(b.opponent_id = v_uid, false)
    OR EXISTS (SELECT 1 FROM public.club_members m WHERE m.id = b.opponent_member_id AND m.user_id = v_uid);
  IF v_uid IS NULL OR NOT (v_booker OR v_opponent) THEN
    RAISE EXCEPTION 'Only the players can end this game' USING ERRCODE = '42501';
  END IF;
  IF NOT public._booking_can_be_ended(b) THEN RAISE EXCEPTION 'This booking can''t be ended here'; END IF;
  IF v_now < b.date + b.start_time THEN RAISE EXCEPTION 'This game has not started yet'; END IF;
  -- Tapped twice, or by both players: the first one ended it.
  IF v_now >= b.date + b.end_time THEN RETURN jsonb_build_object('ended', true, 'already', true); END IF;

  -- The lights as they are charged now: shared lights cost each player half, at their own rate.
  SELECT id, started_at, user_id, fee_per_hour, opponent_fee_per_hour INTO l
    FROM public.light_sessions WHERE booking_id = b.id AND status = 'active' ORDER BY started_at DESC LIMIT 1;
  v_shared := b.light_fee_split = 'shared' AND b.opponent_member_id IS NOT NULL;
  IF l.id IS NOT NULL THEN
    v_rate := CASE
      WHEN v_booker THEN COALESCE(l.fee_per_hour, 0)
      WHEN v_shared THEN COALESCE(l.opponent_fee_per_hour, l.fee_per_hour, 0)
      ELSE 0 END / CASE WHEN v_shared THEN 2 ELSE 1 END;
  END IF;

  -- Where the club checks that players arrive, a game ended before anyone was seen is a no-show, with the club's own
  -- penalty: the same conditions as process_booking_no_shows, which only looks at bookings that are still on.
  SELECT * INTO cl FROM public.clubs WHERE id = b.club_id;
  cl := public._club_booking_rules(cl, b.club_member_id);
  v_no_show := b.no_show_at IS NULL
    AND (COALESCE(cl.arrival_lights_off, true) OR COALESCE(cl.arrival_release_slot, true))
    AND public._booking_arrival_checked(b)
    AND NOT EXISTS (SELECT 1 FROM public.booking_arrivals a WHERE a.booking_id = b.id)
    AND NOT EXISTS (
      SELECT 1 FROM public.courts c JOIN public.club_iot_device_health h ON h.club_id = c.club_id AND h.device_id = c.relay_device_id
       WHERE c.id = b.court_id AND h.online = false);
  IF v_no_show THEN
    s := public.booking_peak_late_status(b.id);
    IF public._arrival_penalty_applies(cl.arrival_penalty_scope, (s->>'penalties_active')::boolean, (s->>'peak')::boolean, cl.peak_no_show_fee)
       AND NOT EXISTS (SELECT 1 FROM public.booking_penalties p WHERE p.booking_id = b.id) THEN
      v_penalty := cl.peak_no_show_fee;
    END IF;
  END IF;

  IF _confirm THEN
    PERFORM set_config('app.ending_game', '1', true);
    UPDATE public.bookings
       SET end_time = LEAST(b.end_time, GREATEST(b.start_time + interval '1 minute', date_trunc('minute', v_now)::time)),
           lights_requested = false,
           no_show_at = CASE WHEN v_no_show THEN now() ELSE no_show_at END
     WHERE id = b.id;
    PERFORM set_config('app.ending_game', '', true);
    IF v_penalty > 0 THEN
      PERFORM public._post_booking_penalty(b, 'no_show', v_penalty, 'Game ended before anyone was seen at the club');
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'ended', _confirm, 'no_show', v_no_show, 'penalty', v_penalty, 'penalty_is_mine', v_booker,
    'light_session_id', l.id, 'lights_since', l.started_at, 'lights_per_hour', round(v_rate, 4), 'lights_shared', v_shared,
    'may_switch_off', COALESCE(l.user_id = v_uid, false));
END $$;
REVOKE ALL ON FUNCTION public.end_booking_game(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.end_booking_game(uuid, boolean) TO authenticated;

-- Unchanged except for the check that the game has not started.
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

  -- A game that has started is ended, not cancelled: it stays on the record and the lights are paid for.
  IF NOT v_admin AND (b.date + b.start_time) <= (now() AT TIME ZONE 'Africa/Johannesburg') AND public._booking_can_be_ended(b) THEN
    RAISE EXCEPTION 'This game has already started and can no longer be cancelled. End the game instead';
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
  IF (v_booking.date + v_booking.start_time) <= (now() AT TIME ZONE 'Africa/Johannesburg')
    AND public._booking_can_be_ended(v_booking) AND v_uid IS NOT NULL
    AND NOT COALESCE(public.can_manage_club_bookings(v_uid, v_booking.club_id), false) THEN
    RETURN jsonb_build_object('canCancel', false, 'lateWindow', false, 'penaltyFee', 0,
      'reason', 'This game has already started and can no longer be cancelled. End it in SquashHub instead');
  END IF;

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
