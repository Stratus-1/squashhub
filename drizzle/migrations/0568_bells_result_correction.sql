DO $migration$
DECLARE definition text; old_block text; new_block text;
BEGIN
 definition := pg_get_functiondef('public.ai_correct_champ_result(uuid,jsonb,boolean,text)'::regprocedure);
 IF position('v_timed boolean' in definition)>0 THEN RAISE EXCEPTION 'Bells correction already installed'; END IF;
 definition := replace(definition, 'v_names jsonb; v_blockers text[] := ''{}''; v_later_done int := 0;', 'v_names jsonb; v_blockers text[] := ''{}''; v_later_done int := 0; v_timed boolean;');
 definition := replace(definition, 'IF m.status <> ''completed'' OR m.winner_member_id IS NULL THEN', 'v_timed := c.scoring_mode = ''time_capped_points''; IF m.status <> ''completed'' OR (m.winner_member_id IS NULL AND NOT v_timed) THEN');
 definition := replace(definition, 'NOT IN (''standard'',''swiss'')', 'NOT IN (''standard'',''swiss'',''time_capped_points'')');
 old_block := substring(definition from position('  need := COALESCE(c.best_of, 5)' in definition) for position('  v_new_score :=' in definition)-position('  need := COALESCE(c.best_of, 5)' in definition));
 IF old_block IS NULL OR length(old_block)<100 THEN RAISE EXCEPTION 'Expected standard validation block missing'; END IF;
 new_block := $body$  IF v_timed THEN
    IF jsonb_array_length(p_games) <> 1 THEN RAISE EXCEPTION 'Enter one pair of total points for this timed game'; END IF;
    g := p_games->0;
    IF jsonb_typeof(g->'a') IS DISTINCT FROM 'number' OR jsonb_typeof(g->'b') IS DISTINCT FROM 'number'
       OR (g->>'a')::numeric < 0 OR (g->>'b')::numeric < 0
       OR (g->>'a')::numeric <> trunc((g->>'a')::numeric) OR (g->>'b')::numeric <> trunc((g->>'b')::numeric) THEN
      RAISE EXCEPTION 'Enter non-negative whole-number point totals';
    END IF;
    a := (g->>'a')::int; b := (g->>'b')::int;
    wa := CASE WHEN a > b THEN 1 ELSE 0 END; wb := CASE WHEN b > a THEN 1 ELSE 0 END;
    v_new_winner := CASE WHEN a > b THEN m.player_a_member_id WHEN b > a THEN m.player_b_member_id ELSE NULL END;
  ELSE
$body$ || old_block || E'  END IF;\n';
 definition := replace(definition,old_block,new_block);
 definition := replace(definition, '  BEGIN v_old_games := (m.game_scores::jsonb)->''sets''; EXCEPTION WHEN others THEN v_old_games := NULL; END;', $body$  BEGIN v_old_games := (m.game_scores::jsonb)->'sets'; EXCEPTION WHEN others THEN v_old_games := NULL; END;
  IF v_timed THEN
    BEGIN
      IF jsonb_typeof(m.game_scores::jsonb) = 'object' THEN
        v_new_gs := ((m.game_scores::jsonb) || v_new_gs::jsonb)::text;
      END IF;
    EXCEPTION WHEN invalid_text_representation THEN NULL; END;
  END IF;$body$);
 EXECUTE definition;
END;
$migration$;