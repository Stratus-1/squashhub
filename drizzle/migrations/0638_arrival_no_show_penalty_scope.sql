ALTER TABLE public.clubs
  ADD COLUMN IF NOT EXISTS arrival_penalty_scope text NOT NULL DEFAULT 'peak'
  CHECK (arrival_penalty_scope IN ('none','peak','any'));

COMMENT ON COLUMN public.clubs.arrival_penalty_scope IS
  'Arrival check no-show penalty: none, peak (peak-time bookings only) or any (any time). Amount and on/off come from peak_no_show_fee / peak_penalties_enabled.';

CREATE OR REPLACE FUNCTION public._arrival_penalty_applies(_scope text, _penalties_active boolean, _peak boolean, _fee numeric)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $$
  SELECT COALESCE(_scope, 'peak') <> 'none'
     AND COALESCE(_penalties_active, false)
     AND COALESCE(_fee, 0) > 0
     AND (COALESCE(_scope, 'peak') = 'any' OR COALESCE(_peak, false))
$$;

CREATE OR REPLACE FUNCTION public.process_booking_no_shows()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  b public.bookings; cl public.clubs; s jsonb;
  v_now timestamp := (now() AT TIME ZONE 'Africa/Johannesburg');
  v_from timestamp; v_grace int; v_done int := 0; v_released int := 0; v_court text;
BEGIN
  FOR b IN
    SELECT bk.* FROM public.bookings bk
      JOIN public.courts c ON c.id = bk.court_id
     WHERE c.arrival_check_enabled AND bk.status = 'active' AND bk.no_show_at IS NULL
       AND bk.date = v_now::date
       AND v_now >= (bk.date + bk.start_time) AND v_now < (bk.date + bk.end_time)
     FOR UPDATE OF bk SKIP LOCKED
  LOOP
    BEGIN
      SELECT * INTO cl FROM public.clubs WHERE id = b.club_id;
      v_grace := LEAST(60, GREATEST(1, COALESCE(cl.arrival_grace_minutes, 10)));
      -- A booking made after the start (for example taking over a released slot) is given the full wait from when it was made.
      v_from := GREATEST(b.date + b.start_time, (b.created_at AT TIME ZONE 'Africa/Johannesburg'));
      CONTINUE WHEN v_now < v_from + make_interval(mins => v_grace);
      CONTINUE WHEN NOT public._booking_arrival_checked(b);
      CONTINUE WHEN EXISTS (SELECT 1 FROM public.booking_arrivals a WHERE a.booking_id = b.id);
      -- No trustworthy information while the court's lights relay is offline.
      CONTINUE WHEN EXISTS (
        SELECT 1 FROM public.courts c JOIN public.club_iot_device_health h ON h.club_id = c.club_id AND h.device_id = c.relay_device_id
         WHERE c.id = b.court_id AND h.online = false);
      -- Nothing to do when the club switched off both the lights-off and the release step.
      CONTINUE WHEN NOT (COALESCE(cl.arrival_lights_off, true) OR COALESCE(cl.arrival_release_slot, true));

      s := public.booking_peak_late_status(b.id);

      UPDATE public.bookings
         SET no_show_at = now(),
             no_show_grace_minutes = v_grace,
             no_show_lights_off_at = CASE WHEN cl.arrival_lights_off OR cl.arrival_release_slot THEN now() END,
             released_at = CASE WHEN cl.arrival_release_slot THEN now() END,
             released_reason = CASE WHEN cl.arrival_release_slot THEN 'no_show' END,
             status = CASE WHEN cl.arrival_release_slot THEN 'cancelled' ELSE status END
       WHERE id = b.id;
      v_done := v_done + 1;

      -- The club's no-show penalty, once per booking: amount and on/off from the penalties settings,
      -- peak-only or any time from the club's arrival-check choice.
      IF public._arrival_penalty_applies(cl.arrival_penalty_scope, (s->>'penalties_active')::boolean, (s->>'peak')::boolean, cl.peak_no_show_fee)
         AND NOT EXISTS (SELECT 1 FROM public.booking_penalties p WHERE p.booking_id = b.id) THEN
        PERFORM public._post_booking_penalty(b, 'no_show', cl.peak_no_show_fee,
          'Nobody arrived within ' || v_grace || ' minutes'
            || CASE WHEN cl.arrival_release_slot THEN ' (automatic release)' ELSE ' (lights switched off)' END);
      END IF;

      IF cl.arrival_release_slot THEN
        v_released := v_released + 1;
      ELSIF cl.arrival_lights_off THEN
        SELECT name INTO v_court FROM public.courts WHERE id = b.court_id;
        INSERT INTO public.notifications (club_member_id, user_id, title, message, type, url)
        SELECT m.id, m.user_id, 'Court lights switched off',
               'The lights on ' || COALESCE(v_court, 'your court') || ' were switched off at ' || to_char(v_now, 'HH24:MI')
                 || ' because nobody had arrived. You can switch them on again from your booking.',
               'booking', '/bookings?date=' || b.date::text
          FROM public.club_members m
         WHERE m.id IN (b.club_member_id, b.opponent_member_id) AND m.user_id IS NOT NULL;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'process_booking_no_shows: booking % skipped: %', b.id, SQLERRM;
    END;
  END LOOP;
  RETURN jsonb_build_object('processed', v_done, 'released', v_released);
END $function$;