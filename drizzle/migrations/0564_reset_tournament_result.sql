CREATE OR REPLACE FUNCTION public.reset_tournament_result(p_match_id uuid, p_expected_updated_at timestamptz, p_preview boolean DEFAULT true, p_reason text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE m public.club_champs_matches; t public.tournaments; blockers text[] := '{}'; after_row jsonb; stage_kind text;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in again to reset a game' USING ERRCODE='42501'; END IF;
 SELECT champ_id INTO m.champ_id FROM public.club_champs_matches WHERE id=p_match_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Game not found'; END IF;
 SELECT * INTO t FROM public.tournaments WHERE id=m.champ_id FOR UPDATE;
 IF NOT public.can_manage_tournament(auth.uid(),t.id) THEN RAISE EXCEPTION 'Only authorised tournament administrators can reset this game' USING ERRCODE='42501'; END IF;
 SELECT * INTO m FROM public.club_champs_matches WHERE id=p_match_id FOR UPDATE;
 IF p_expected_updated_at IS NULL OR m.updated_at IS DISTINCT FROM p_expected_updated_at THEN RAISE EXCEPTION 'This game changed. Close and reopen Reset before trying again.' USING ERRCODE='40001'; END IF;
 IF m.status <> 'completed' OR coalesce(m.is_bye,false) OR m.forfeit_member_id IS NOT NULL THEN blockers := array_append(blockers,'Only completed played games can be reset; byes and walkovers need organiser review.'); END IF;
 IF EXISTS(SELECT 1 FROM public.champ_marker_locks WHERE match_id=m.id AND heartbeat_at>now()-interval '2 minutes') OR EXISTS(SELECT 1 FROM public.champ_device_reservations WHERE match_id=m.id AND revoked_at IS NULL) THEN blockers := array_append(blockers,'A scorer still owns this game. Release that scoring session before resetting.'); END IF;
 SELECT kind INTO stage_kind FROM public.tournament_stages WHERE id=m.stage_id;
 IF EXISTS(SELECT 1 FROM public.club_champs_matches x WHERE x.champ_id=m.champ_id AND x.id<>m.id AND x.group_number IS NOT DISTINCT FROM m.group_number
 AND ((coalesce(x.round_number,0)>coalesce(m.round_number,0) AND (coalesce(stage_kind,'') IN ('swiss','knockout','monrad') OR coalesce(m.stage,'group') NOT IN ('group','pool','league','round_robin')))
 OR (coalesce(m.stage,'group') IN ('group','pool','league','round_robin') AND coalesce(x.stage,'group') NOT IN ('group','pool','league','round_robin'))
 OR (m.stage_id IS NOT NULL AND x.stage_id IS NOT NULL AND x.stage_id<>m.stage_id))
 AND (x.player_a_member_id IS NOT NULL OR x.player_b_member_id IS NOT NULL)) THEN blockers := array_append(blockers,'Later rounds or play-offs have already been drawn. Review their progression before resetting this result.'); END IF;
 IF EXISTS(SELECT 1 FROM public.club_member_rating_history WHERE source_id=m.id) OR EXISTS(SELECT 1 FROM public.ranking_points_pending WHERE match_source_id=m.id)
 OR (m.winner_member_id IS NOT NULL AND m.partner_a_member_id IS NULL AND m.partner_b_member_id IS NULL AND coalesce(t.ladder_affects,true) AND coalesce(t.ladder_update_mode,'')<>'final_standings' AND EXISTS(SELECT 1 FROM public.ladder_configs WHERE club_id=t.club_id AND ladder_from_tournaments)) THEN blockers := array_append(blockers,'This result may have changed ratings or the ladder. An audited reversal is required before it can be reset.'); END IF;
 IF EXISTS(SELECT 1 FROM public.matches h WHERE h.player_a_member_id=m.player_a_member_id AND h.player_b_member_id=m.player_b_member_id AND h.score IS NOT DISTINCT FROM m.score AND position(lower(t.name) IN lower(coalesce(h.notes,'')))>0) THEN blockers := array_append(blockers,'A saved player-history result is linked to this game. It needs a reviewed reversal before reset.'); END IF;
 IF p_preview THEN RETURN jsonb_build_object('blockers',to_jsonb(blockers),'match_id',m.id); END IF;
 IF cardinality(blockers)>0 THEN RAISE EXCEPTION '%',array_to_string(blockers,' '); END IF;
 IF nullif(btrim(p_reason),'') IS NULL THEN RAISE EXCEPTION 'Enter a reason for resetting this game'; END IF;
 UPDATE public.club_champs_matches SET status='scheduled', score=NULL, game_scores=NULL, winner_member_id=NULL, side_a_points=NULL, side_b_points=NULL, bell_ends_at=NULL, bell_paused_seconds=NULL WHERE id=m.id RETURNING to_jsonb(club_champs_matches.*) INTO after_row;
 INSERT INTO public.audit_events(club_id,actor_user_id,entity_type,entity_id,action,reason,before_data,after_data) VALUES(t.club_id,auth.uid(),'club_champs_match',m.id,'admin_reset_result',left(btrim(p_reason),500),to_jsonb(m),after_row);
 RETURN jsonb_build_object('match_id',m.id,'status','scheduled');
END $$;
REVOKE ALL ON FUNCTION public.reset_tournament_result(uuid,timestamptz,boolean,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reset_tournament_result(uuid,timestamptz,boolean,text) TO authenticated;