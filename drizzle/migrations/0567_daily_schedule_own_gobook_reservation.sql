-- Daily schedule: a GoBook court reservation made in the tournament's own name (no member) holds the court FOR the tournament, so it must not block placing its games.
CREATE OR REPLACE FUNCTION public.champ_day_changes(p_tournament uuid, p_changes jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE t public.tournaments%ROWTYPE; m public.club_champs_matches%ROWTYPE; c jsonb; d date; tm time; cr integer; minutes integer; defaults jsonb;
BEGIN
 IF NOT public.can_manage_tournament(auth.uid(),p_tournament) THEN RAISE EXCEPTION 'Not allowed'; END IF;
 SELECT * INTO t FROM public.tournaments WHERE id=p_tournament FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Tournament not found'; END IF;
 IF jsonb_typeof(p_changes) <> 'array' OR jsonb_array_length(p_changes)=0 THEN RAISE EXCEPTION 'Choose games to change'; END IF;
 IF (SELECT count(*) FROM jsonb_array_elements(p_changes)) <> (SELECT count(DISTINCT x->>'id') FROM jsonb_array_elements(p_changes) x) THEN RAISE EXCEPTION 'Duplicate game'; END IF;
 minutes:=greatest(coalesce(t.match_duration_minutes,25),1);
 PERFORM 1 FROM public.club_champs_matches WHERE champ_id=p_tournament ORDER BY id FOR UPDATE;
 FOR c IN SELECT value FROM jsonb_array_elements(p_changes) LOOP
  SELECT * INTO m FROM public.club_champs_matches WHERE id=(c->>'id')::uuid AND champ_id=p_tournament;
  IF NOT FOUND THEN RAISE EXCEPTION 'Game not found in this tournament'; END IF;
  IF jsonb_build_object('date',m.scheduled_date,'time',CASE WHEN m.scheduled_time IS NULL THEN NULL ELSE to_char(m.scheduled_time,'HH24:MI') END,'courtId',m.court_id) IS DISTINCT FROM c->'expected' THEN RAISE EXCEPTION 'The schedule changed. Reload and try again'; END IF;
  IF coalesce(m.is_bye,false) OR m.winner_member_id IS NOT NULL OR coalesce(m.status,'') IN ('completed','in_progress','walkover','forfeit','void','walkover_void','cancelled') OR EXISTS(SELECT 1 FROM champ_marker_locks WHERE match_id=m.id AND heartbeat_at>now()-interval '2 minutes') OR EXISTS(SELECT 1 FROM champ_device_reservations WHERE match_id=m.id AND revoked_at IS NULL) THEN RAISE EXCEPTION 'Played or started games cannot be moved'; END IF;
 END LOOP;
 IF t.beta_lifecycle->'daily_schedule'->'defaults' IS NULL THEN
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'date',scheduled_date,'time',CASE WHEN scheduled_time IS NULL THEN NULL ELSE to_char(scheduled_time,'HH24:MI') END,'courtId',court_id)),'[]'::jsonb) INTO defaults FROM club_champs_matches WHERE champ_id=p_tournament;
  UPDATE tournaments SET beta_lifecycle=jsonb_set(coalesce(beta_lifecycle,'{}'),'{daily_schedule}',coalesce(beta_lifecycle->'daily_schedule','{}')||jsonb_build_object('defaults',defaults)) WHERE id=p_tournament;
 END IF;
 UPDATE club_champs_matches SET scheduled_date=NULL,scheduled_time=NULL,court_id=NULL WHERE champ_id=p_tournament AND id IN(SELECT (x->>'id')::uuid FROM jsonb_array_elements(p_changes) x);
 FOR c IN SELECT value FROM jsonb_array_elements(p_changes) LOOP
  d:=(c->>'date')::date; tm:=(c->>'time')::time; cr:=(c->>'courtId')::integer;
  IF d IS NOT NULL THEN
   IF tm IS NULL OR cr IS NULL THEN RAISE EXCEPTION 'Choose a time and court'; END IF;
   IF d+tm < timezone('Africa/Johannesburg',now()) THEN RAISE EXCEPTION 'Choose a future slot'; END IF;
   IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(t.beta_lifecycle->'format_plan'->'days','[]')) dp CROSS JOIN LATERAL jsonb_array_elements(coalesce(dp->'windows','[]')) w WHERE dp->>'date'=d::text AND dp->'courtIds' @> jsonb_build_array(cr::text) AND tm>=(w->>'from')::time AND tm+make_interval(mins=>minutes)<=(w->>'to')::time) AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(t.beta_lifecycle->'format_plan'->'days','[]')) dp CROSS JOIN LATERAL jsonb_array_elements(coalesce(dp->'windows','[]')) w WHERE dp->>'date'=d::text AND dp->'courtIds' @> jsonb_build_array(cr) AND tm>=(w->>'from')::time AND tm+make_interval(mins=>minutes)<=(w->>'to')::time) THEN RAISE EXCEPTION 'Slot is outside the saved courts and times'; END IF;
   PERFORM pg_advisory_xact_lock(hashtext(cr::text||':'||d::text));
   IF EXISTS(SELECT 1 FROM bookings b WHERE b.court_id=cr AND b.date=d AND b.status='active' AND b.start_time<tm+make_interval(mins=>minutes) AND b.end_time>tm AND NOT(coalesce(b.source,'')='club_event' AND b.club_id=t.club_id AND coalesce(b.external_id,'') LIKE 'sbs:'||coalesce(t.beta_lifecycle->'answers'->>'planId','NO_PLAN')||':%') AND NOT(coalesce(b.source,'')='gobook' AND b.club_id=t.club_id AND b.user_id IS NULL AND b.club_member_id IS NULL AND btrim(coalesce(t.name,''))<>'' AND lower(btrim(coalesce(b.external_booker_name,'')))=lower(btrim(t.name)))) THEN RAISE EXCEPTION 'Another court booking occupies this slot'; END IF;
  END IF;
  PERFORM public.champ_set_day_slot((c->>'id')::uuid,d,tm,cr);
 END LOOP;
 IF EXISTS(SELECT 1 FROM club_champs_matches a JOIN club_champs_matches b ON a.id<b.id AND a.scheduled_date=b.scheduled_date AND a.scheduled_time<b.scheduled_time+make_interval(mins=>minutes) AND b.scheduled_time<a.scheduled_time+make_interval(mins=>minutes) WHERE a.champ_id=p_tournament AND (a.id IN(SELECT (x->>'id')::uuid FROM jsonb_array_elements(p_changes) x) OR b.id IN(SELECT (x->>'id')::uuid FROM jsonb_array_elements(p_changes) x)) AND (a.court_id=b.court_id OR array_remove(ARRAY[a.player_a_member_id,a.partner_a_member_id,a.player_b_member_id,a.partner_b_member_id],NULL)&&array_remove(ARRAY[b.player_a_member_id,b.partner_a_member_id,b.player_b_member_id,b.partner_b_member_id],NULL))) THEN RAISE EXCEPTION 'The change creates overlapping games or player clashes'; END IF;
 INSERT INTO audit_events(club_id,actor_user_id,entity_type,entity_id,action,before_data,after_data) VALUES(t.club_id,auth.uid(),'tournament',p_tournament,'daily_schedule_batch',jsonb_build_object('original',p_changes),jsonb_build_object('changes',p_changes));
END $function$;