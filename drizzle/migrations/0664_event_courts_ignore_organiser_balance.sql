CREATE OR REPLACE FUNCTION public.enforce_booking_credit_allowance()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_club uuid; v_buffer numeric; v_member uuid; g record; v_actor uuid:=auth.uid(); v_courts_admin boolean;
BEGIN
 IF NEW.status IS DISTINCT FROM 'active' THEN RETURN NEW; END IF;
 SELECT club_id INTO v_club FROM public.courts WHERE id=NEW.court_id;
 IF NEW.club_id IS DISTINCT FROM v_club THEN RAISE EXCEPTION 'Booking club mismatch' USING ERRCODE='42501'; END IF;
 v_member:=NEW.club_member_id;
 IF v_member IS NULL AND NEW.user_id IS NOT NULL THEN SELECT id INTO v_member FROM public.club_members WHERE user_id=NEW.user_id AND club_id=v_club ORDER BY joined_at DESC LIMIT 1; END IF;
 IF v_member IS NOT NULL THEN
  PERFORM 1 FROM public.club_members WHERE id=v_member AND club_id=v_club FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Booking member club mismatch' USING ERRCODE='42501'; END IF;
 END IF;
 IF v_actor IS NULL THEN RETURN NEW; END IF;
 IF public.has_role(v_actor,'admin'::public.app_role) THEN RETURN NEW; END IF;
 v_courts_admin:=public.is_club_admin_or_permitted(v_actor,v_club,'courts') OR (NEW.booked_by_member_id IS NOT NULL AND public.is_member_owner(NEW.booked_by_member_id) AND public.can_book_for_members(v_actor,v_club));

 -- Fixture-bound tournament booking authority; never trust a client flag.
 IF NOT v_courts_admin THEN
  SELECT EXISTS (
   SELECT 1 FROM public.club_champs_matches m
   JOIN public.club_champs c ON c.id=m.champ_id
   WHERE NEW.source='club_event'
    AND NEW.external_id='champ:'||m.champ_id::text||':match:'||m.id::text
    AND NEW.club_member_id=m.player_a_member_id
    AND NEW.opponent_member_id=m.player_b_member_id
    AND NEW.user_id IS NOT DISTINCT FROM (SELECT cm.user_id FROM public.club_members cm WHERE cm.id=m.player_a_member_id)
    AND c.club_id=v_club
    AND NOT coalesce(m.is_bye,false)
    AND m.status NOT IN ('completed','forfeited','walkover','cancelled')
    AND (public.is_member_owner(m.player_a_member_id) OR public.is_member_owner(m.player_b_member_id)
      OR public.is_member_owner(m.partner_a_member_id) OR public.is_member_owner(m.partner_b_member_id)
      OR public.is_club_admin_or_permitted(v_actor,c.club_id,'champs.setup'))
  ) INTO v_courts_admin;
 END IF;
 -- Restoring a released ownerless reservation is not a personal booking.
 IF TG_OP='UPDATE' AND OLD.status='cancelled' AND NEW.status='active'
  AND NEW.user_id IS NULL AND NEW.club_member_id IS NULL
  AND NEW.opponent_id IS NULL AND NEW.opponent_member_id IS NULL
  AND btrim(coalesce(OLD.external_booker_name,'')) ILIKE 'club championship%'
  AND (to_jsonb(NEW)-'status'-'ops_note')=(to_jsonb(OLD)-'status'-'ops_note')
  AND EXISTS (
   SELECT 1 FROM public.club_champs_matches m JOIN public.club_champs c ON c.id=m.champ_id
   JOIN public.bookings b ON b.id=m.booking_id
   WHERE c.club_id=v_club AND b.club_id=v_club AND b.status='active'
    AND OLD.ops_note LIKE '%Released for tournament match '||m.id::text||'%'
    AND NOT (b.court_id=NEW.court_id AND b.date=NEW.date AND b.start_time<NEW.end_time AND b.end_time>NEW.start_time)
    AND (public.is_member_owner(m.player_a_member_id) OR public.is_member_owner(m.player_b_member_id)
      OR public.is_member_owner(m.partner_a_member_id) OR public.is_member_owner(m.partner_b_member_id)
      OR public.is_club_admin_or_permitted(v_actor,c.club_id,'champs.setup'))
  ) THEN RETURN NEW; END IF;
 IF NOT v_courts_admin AND (NEW.user_id IS DISTINCT FROM v_actor OR (v_member IS NOT NULL AND NOT public.can_book_linked_member(v_club,v_member))) THEN RAISE EXCEPTION 'Booking member ownership mismatch' USING ERRCODE='42501'; END IF;
 IF v_member IS NULL THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' THEN IF NEW.club_member_id IS NOT DISTINCT FROM OLD.club_member_id AND NEW.user_id IS NOT DISTINCT FROM OLD.user_id AND NEW.court_id IS NOT DISTINCT FROM OLD.court_id AND NEW.date IS NOT DISTINCT FROM OLD.date AND NEW.start_time IS NOT DISTINCT FROM OLD.start_time AND NEW.end_time IS NOT DISTINCT FROM OLD.end_time AND OLD.status='active' THEN RETURN NEW; END IF; END IF;
 -- Events always go ahead: the organiser's balance never stops the courts of
 -- his own active event. Proven from the saved event (its organiser, courts,
 -- days and times), never from a client flag; ownership checks above still apply.
 IF NEW.source='club_event' AND NEW.event_id IS NOT NULL AND EXISTS (
   SELECT 1 FROM public.club_events e
   JOIN public.club_event_instances i ON i.event_id=e.id
   JOIN public.club_event_courts ec ON ec.event_id=e.id
   WHERE e.id=NEW.event_id AND e.club_id=v_club AND e.created_by=v_actor AND e.status='active'
    AND i.instance_date=NEW.date AND i.status IS DISTINCT FROM 'cancelled'
    AND ec.court_id=NEW.court_id
    AND NEW.start_time>=e.start_time AND NEW.end_time<=e.end_time
  ) THEN RETURN NEW; END IF;
 SELECT min_booking_balance INTO v_buffer FROM public.clubs WHERE id=v_club;
 IF v_buffer IS NULL THEN RETURN NEW; END IF;
 -- Members with free court lights need no light-fee buffer; their account must still be within its allowance.
 IF public.member_free_lights(v_member) THEN RETURN NEW; END IF;
 SELECT * INTO g FROM public.member_account_gate(v_member,0);
 IF round(g.current_owing-g.allowance+v_buffer,2)>0 THEN RAISE EXCEPTION 'Top up R% before booking a court',round(g.current_owing-g.allowance+v_buffer,2) USING ERRCODE='P0001'; END IF;
 RETURN NEW;
END $function$;