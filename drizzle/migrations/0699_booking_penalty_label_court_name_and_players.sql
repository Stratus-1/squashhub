CREATE OR REPLACE FUNCTION public._post_booking_penalty(_b bookings, _kind text, _amount numeric, _reason text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_fee uuid; v_ref uuid; v_label text; v_pen uuid; v_court text; v_players text;
BEGIN
  IF _amount > 0 AND _b.club_member_id IS NOT NULL THEN
    -- The court's own name, never its record number.
    SELECT NULLIF(trim(name), '') INTO v_court FROM public.courts WHERE id = _b.court_id;
    -- A no-show names the players who were booked on the court.
    IF _kind = 'no_show' THEN
      SELECT string_agg(n, ' & ' ORDER BY ord) INTO v_players FROM (
        SELECT 1 AS ord, NULLIF(trim(name), '') AS n FROM public.club_members WHERE id = _b.club_member_id
        UNION ALL
        SELECT 2, NULLIF(trim(name), '') FROM public.club_members WHERE id = _b.opponent_member_id
        UNION ALL
        SELECT 3, NULLIF(trim(_b.guest_name), '') WHERE _b.opponent_member_id IS NULL
      ) x WHERE n IS NOT NULL;
    END IF;
    v_label := CASE _kind WHEN 'no_show' THEN 'Peak no-show penalty' ELSE 'Peak late-cancellation penalty' END
      || ' – ' || to_char(_b.date, 'DD Mon YYYY') || ' ' || to_char(_b.start_time, 'HH24:MI') || ' ' || COALESCE(v_court, 'court')
      || COALESCE(' – ' || v_players, '');
    INSERT INTO public.club_member_fee_payments(club_member_id, fee_type, fee_label, amount, paid, season_year)
    VALUES (_b.club_member_id, 'booking_penalty', v_label, _amount, false, EXTRACT(year FROM _b.date)::int)
    RETURNING id INTO v_fee;
    SELECT journal_ref INTO v_ref FROM public.club_journal_entries WHERE fee_payment_id = v_fee ORDER BY created_at DESC LIMIT 1;
    IF v_ref IS NOT NULL THEN
      INSERT INTO public.ledger_audit_log(club_id, journal_ref, action, actor_user_id, after_json, note)
      VALUES (_b.club_id, v_ref, 'create', auth.uid(), jsonb_build_object('booking_id', _b.id, 'kind', _kind, 'amount', _amount), _reason);
    END IF;
  END IF;
  INSERT INTO public.booking_penalties(club_id, booking_id, club_member_id, kind, amount, status, fee_payment_id, journal_ref, reason, actor_user_id, booking_date, booking_start, court_id)
  VALUES (_b.club_id, _b.id, _b.club_member_id, _kind, COALESCE(_amount,0), 'charged', v_fee, v_ref, _reason, auth.uid(), _b.date, _b.start_time, _b.court_id)
  RETURNING id INTO v_pen;
  RETURN v_pen;
END $function$;