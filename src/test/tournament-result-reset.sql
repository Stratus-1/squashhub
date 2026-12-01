-- Run against the connected database. Everything, including queued events, rolls back.
BEGIN;
SELECT set_config('request.jwt.claim.sub','b7847c0e-d897-4e25-823a-e00d19f8e42a',true);
SELECT set_config('request.jwt.claim.role','authenticated',true);
DO $$
DECLARE m public.club_champs_matches; test_id uuid; preview jsonb; result public.club_champs_matches; blocked boolean;
BEGIN
 SELECT * INTO m FROM public.club_champs_matches WHERE id='4f6d82b6-edb3-4255-bd40-c50f05a5b268' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'No Frills test source not found'; END IF;
 IF m.status<>'scheduled' OR m.score IS NOT NULL THEN RAISE EXCEPTION 'Source no longer an untouched scheduled test; do not overwrite'; END IF;
 test_id:=m.id;
 IF EXISTS(SELECT 1 FROM public.champ_marker_locks WHERE match_id=test_id) THEN RAISE EXCEPTION 'Test source has a scoring lock; do not overwrite'; END IF;
 -- A scheduled game is not resettable.
 SELECT * INTO result FROM public.club_champs_matches WHERE id=test_id;
 preview:=public.reset_tournament_result(test_id,result.updated_at,true,'QA');
 IF jsonb_array_length(preview->'blockers')=0 THEN RAISE EXCEPTION 'Scheduled game accepted'; END IF;
 UPDATE public.club_champs_matches SET status='completed',score='27-19',side_a_points=27,side_b_points=19,bell_ends_at=now(),bell_paused_seconds=4 WHERE id=test_id;
 SELECT * INTO result FROM public.club_champs_matches WHERE id=test_id;
 -- Stale browser state must be refused.
 blocked:=false;
 BEGIN PERFORM public.reset_tournament_result(test_id,result.updated_at-interval '1 second',false,'QA'); EXCEPTION WHEN serialization_failure THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Stale reset accepted'; END IF;
 -- No anonymous authority.
 PERFORM set_config('request.jwt.claim.sub','',true);
 blocked:=false;
 BEGIN PERFORM public.reset_tournament_result(test_id,result.updated_at,false,'QA'); EXCEPTION WHEN insufficient_privilege THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Anonymous reset accepted'; END IF;
 PERFORM set_config('request.jwt.claim.sub','b7847c0e-d897-4e25-823a-e00d19f8e42a',true);
 -- Active scorer ownership must block.
 INSERT INTO public.champ_marker_locks(match_id,user_id,user_name,heartbeat_at) VALUES(test_id,auth.uid(),'QA rollback',now());
 preview:=public.reset_tournament_result(test_id,result.updated_at,true,'QA');
 IF NOT (preview->'blockers')::text LIKE '%scorer%' THEN RAISE EXCEPTION 'Active scorer accepted'; END IF;
 DELETE FROM public.champ_marker_locks WHERE match_id=test_id;
 -- Independent, pre-generated Bells pool rounds must not block.
 preview:=public.reset_tournament_result(test_id,result.updated_at,true,'QA');
 IF jsonb_array_length(preview->'blockers')<>0 THEN RAISE EXCEPTION 'Independent Bells rounds incorrectly blocked: %',preview; END IF;
 -- Preview is read-only; confirmation requires a reason.
 IF NOT EXISTS(SELECT 1 FROM public.club_champs_matches WHERE id=test_id AND status='completed' AND side_a_points=27) THEN RAISE EXCEPTION 'Preview changed the result'; END IF;
 blocked:=false;
 BEGIN PERFORM public.reset_tournament_result(test_id,result.updated_at,false,''); EXCEPTION WHEN raise_exception THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Reasonless reset accepted'; END IF;
 PERFORM public.reset_tournament_result(test_id,result.updated_at,false,'QA rollback reset');
 SELECT * INTO result FROM public.club_champs_matches WHERE id=test_id;
 IF result.status<>'scheduled' OR result.score IS NOT NULL OR result.game_scores IS NOT NULL OR result.winner_member_id IS NOT NULL OR result.side_a_points IS NOT NULL OR result.side_b_points IS NOT NULL OR result.bell_ends_at IS NOT NULL OR result.bell_paused_seconds IS NOT NULL THEN RAISE EXCEPTION 'Reset did not clear every result field'; END IF;
 IF result.player_a_member_id IS DISTINCT FROM m.player_a_member_id OR result.player_b_member_id IS DISTINCT FROM m.player_b_member_id OR result.partner_a_member_id IS DISTINCT FROM m.partner_a_member_id OR result.partner_b_member_id IS DISTINCT FROM m.partner_b_member_id OR result.court_id IS DISTINCT FROM m.court_id OR result.scheduled_date IS DISTINCT FROM m.scheduled_date OR result.scheduled_time IS DISTINCT FROM m.scheduled_time OR result.booking_id IS DISTINCT FROM m.booking_id THEN RAISE EXCEPTION 'Reset altered players or allocation'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.audit_events WHERE entity_id=test_id AND action='admin_reset_result' AND reason='QA rollback reset' AND before_data->>'side_a_points'='27' AND after_data->>'status'='scheduled') THEN RAISE EXCEPTION 'Reset audit missing'; END IF;
 RAISE NOTICE 'PASS: scheduled, stale, anonymous, scorer, independent Bells rounds, preview, reason, cleared result, preserved allocation and audit';
END $$;
ROLLBACK;