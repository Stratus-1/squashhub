DO $migration$
DECLARE definition text; old_text text; new_text text;
BEGIN
  definition := pg_get_functiondef('public.ai_correct_champ_result(uuid,jsonb,boolean,text)'::regprocedure);

  old_text := 'v_names jsonb; v_blockers text[] := ''{}''; v_later_done int := 0; v_timed boolean;';
  IF position(old_text IN definition) = 0 THEN RAISE EXCEPTION 'Expected correction declarations missing'; END IF;
  new_text := 'v_names jsonb; v_blockers text[] := ''{}''; v_warnings text[] := ''{}''; v_later_done int := 0; v_timed boolean;';
  definition := replace(definition, old_text, new_text);

  old_text := 'v_blockers := array_append(v_blockers, format(''The correction changes the winner, but %s later game(s) in this category have already been played — manual review required.'', v_later_done));';
  IF position(old_text IN definition) = 0 THEN RAISE EXCEPTION 'Expected later-game winner block missing'; END IF;
  new_text := 'v_warnings := array_append(v_warnings, format(''This changes the winner. %s later pool game(s) have already been played; they stay as played and the log will use the corrected result.'', v_later_done));';
  definition := replace(definition, old_text, new_text);

  old_text := '''playoffs_drawn'', v_ko_populated, ''blockers'', to_jsonb(v_blockers), ''updated_at'', m.updated_at);';
  IF position(old_text IN definition) = 0 THEN RAISE EXCEPTION 'Expected correction preview missing'; END IF;
  new_text := '''playoffs_drawn'', v_ko_populated, ''blockers'', to_jsonb(v_blockers), ''warnings'', to_jsonb(v_warnings), ''updated_at'', m.updated_at);';
  definition := replace(definition, old_text, new_text);

  EXECUTE definition;
END;
$migration$;