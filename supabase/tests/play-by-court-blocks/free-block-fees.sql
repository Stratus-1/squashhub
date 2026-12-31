-- The evidence is the organiser-owned hold consumed for this exact fixture,
-- not a client flag, a championship name or a player's ordinary booking.
CREATE OR REPLACE FUNCTION public.booking_uses_free_tournament_block(_booking_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT EXISTS (
  SELECT 1 FROM public.bookings b
  JOIN public.club_champs_matches m ON m.booking_id=b.id AND b.external_id='champ:'||m.champ_id::text||':match:'||m.id::text
  JOIN public.tournaments t ON t.id=m.champ_id AND t.club_id=b.club_id
  JOIN public.bookings h ON h.club_id=b.club_id AND h.court_id=b.court_id AND h.date=b.date
   AND h.source='club_event' AND h.status='cancelled'
   AND h.user_id IS NULL AND h.club_member_id IS NULL AND h.opponent_id IS NULL AND h.opponent_member_id IS NULL
   AND h.external_id LIKE 'sbs:'||coalesce(t.beta_lifecycle->'answers'->>'planId','NO_PLAN')||':player-block:%'
   AND h.start_time<=b.start_time AND h.end_time>=b.end_time
  WHERE b.id=_booking_id AND b.source='club_event'
 );
$$;
REVOKE ALL ON FUNCTION public.booking_uses_free_tournament_block(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.booking_uses_free_tournament_block(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.booking_light_fee_per_hour(_booking_id uuid, _payer_member_id uuid DEFAULT NULL::uuid)
 RETURNS numeric LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE b public.bookings; c public.clubs; r public.club_booking_category_rules; v_peak_start time; v_peak_end time;
BEGIN
 SELECT * INTO b FROM public.bookings WHERE id=_booking_id;
 IF b.id IS NULL THEN RETURN NULL; END IF;
 IF public.booking_uses_free_tournament_block(_booking_id) THEN RETURN 0; END IF;
 SELECT * INTO c FROM public.clubs WHERE id=b.club_id;
 r := public._booking_category_rule(COALESCE(_payer_member_id,b.club_member_id));
 SELECT w.peak_start,w.peak_end INTO v_peak_start,v_peak_end FROM public.club_peak_window(c,b.date) w;
 IF v_peak_start IS NOT NULL AND v_peak_end IS NOT NULL AND b.start_time>=v_peak_start AND b.start_time<v_peak_end THEN
  RETURN GREATEST(0,COALESCE(r.peak_light_fee_per_hour,c.light_fee_per_hour,0));
 END IF;
 RETURN GREATEST(0,COALESCE(r.normal_light_fee_per_hour,c.light_fee_per_hour,0));
END $$;
