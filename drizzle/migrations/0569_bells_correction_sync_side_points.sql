DO $migration$
DECLARE definition text; old_stmt text; new_stmt text;
BEGIN
 definition := pg_get_functiondef('public.ai_correct_champ_result(uuid,jsonb,boolean,text)'::regprocedure);
 old_stmt := 'UPDATE public.club_champs_matches SET score = v_new_score, game_scores = v_new_gs, winner_member_id = v_new_winner, updated_at = now() WHERE id = m.id;';
 IF position(old_stmt in definition) = 0 THEN RAISE EXCEPTION 'Expected correction update statement missing'; END IF;
 new_stmt := 'UPDATE public.club_champs_matches SET score = v_new_score, game_scores = v_new_gs, winner_member_id = v_new_winner,
    side_a_points = CASE WHEN v_timed THEN a ELSE side_a_points END,
    side_b_points = CASE WHEN v_timed THEN b ELSE side_b_points END,
    updated_at = now() WHERE id = m.id;';
 definition := replace(definition, old_stmt, new_stmt);
 EXECUTE definition;
END;
$migration$;

UPDATE public.club_champs_matches m
SET side_a_points = ((m.game_scores::jsonb)->'sets'->0->>'a')::int,
    side_b_points = ((m.game_scores::jsonb)->'sets'->0->>'b')::int
FROM public.club_champs c
WHERE c.id = m.champ_id
  AND c.scoring_mode = 'time_capped_points'
  AND m.status = 'completed'
  AND m.id IN ('a6818799-22f9-4c6f-8a2f-5e1049577ac1','eb9fd3de-ba32-4fd4-b23c-f51f72f101b7')
  AND EXISTS (SELECT 1 FROM public.audit_events e WHERE e.entity_id = m.id AND e.action = 'ai_correct_result');