-- History-only linking must never award points, move the ladder or recalculate league tables.
CREATE OR REPLACE FUNCTION public.trg_recalc_league_fixture_totals()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- Retrospective member linking changes no score, so stored fixture totals stay as they are.
  IF COALESCE(current_setting('app.history_link_only', true), '') = 'on' THEN RETURN NULL; END IF;
  PERFORM public.recalc_league_fixture_totals(COALESCE(NEW.fixture_id, OLD.fixture_id));
  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.award_points_for_league_rubber()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_winner uuid; v_loser uuid; v_wc uuid; v_lc uuid;
  v_scope text; v_team uuid; v_override boolean; v_timing text;
  v_club_on boolean; v_sys_on boolean; v_move text; v_is_system boolean;
BEGIN
  -- Retrospective member linking of old results is history only: no points, no ladder moves.
  IF COALESCE(current_setting('app.history_link_only', true), '') = 'on' THEN RETURN NEW; END IF;
  IF NEW.winner IS NULL OR NEW.winner NOT IN ('home','away') THEN RETURN NEW; END IF;
  IF NEW.home_player_member_id IS NULL OR NEW.away_player_member_id IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.winner IS NOT DISTINCT FROM NEW.winner
     AND OLD.home_player_member_id IS NOT DISTINCT FROM NEW.home_player_member_id
     AND OLD.away_player_member_id IS NOT DISTINCT FROM NEW.away_player_member_id THEN
    RETURN NEW;
  END IF;

  IF NEW.winner = 'home' THEN v_winner := NEW.home_player_member_id; v_loser := NEW.away_player_member_id;
  ELSE v_winner := NEW.away_player_member_id; v_loser := NEW.home_player_member_id; END IF;

  SELECT club_id INTO v_wc FROM public.club_members WHERE id = v_winner;
  SELECT club_id INTO v_lc FROM public.club_members WHERE id = v_loser;
  IF v_wc IS NULL OR v_wc IS DISTINCT FROM v_lc THEN RETURN NEW; END IF;

  PERFORM public.award_ranking_points_for_result(v_wc, v_winner, v_loser, 'league', NEW.id);

  SELECT la.scope, f.home_team_id INTO v_scope, v_team
  FROM public.platform_league_fixtures f
  LEFT JOIN public.league_associations la ON la.id = f.association_id
  WHERE f.id = NEW.fixture_id;
  v_is_system := COALESCE(v_scope, 'internal') <> 'internal';

  IF v_team IS NOT NULL THEN
    SELECT ladder_affects, ladder_update_mode INTO v_override, v_timing FROM public.leagues WHERE id = v_team;
  END IF;
  IF v_timing = 'final_standings' THEN RETURN NEW; END IF;

  SELECT COALESCE(lc.ladder_from_leagues,false), COALESCE(lc.ladder_from_system_leagues,false),
         COALESCE(lc.league_movement_policy, lc.movement_policy, 'insert')
    INTO v_club_on, v_sys_on, v_move
  FROM public.ladder_configs lc WHERE lc.club_id = v_wc;

  IF v_is_system THEN
    IF v_sys_on IS TRUE AND COALESCE(v_override, true) IS TRUE THEN
      PERFORM public.apply_ladder_result(v_wc, v_winner, v_loser, COALESCE(v_move,'insert'), 'system_league', NEW.id);
    END IF;
  ELSE
    IF v_club_on IS TRUE AND COALESCE(v_override, true) IS TRUE THEN
      PERFORM public.apply_ladder_result(v_wc, v_winner, v_loser, COALESCE(v_move,'insert'), 'club_league', NEW.id);
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

-- Resolve one side of a league result to member ids. Never overwrites an existing link.
CREATE OR REPLACE FUNCTION public._league_side_members(_ident jsonb, _mid1 uuid, _mid2 uuid, _code1 text, _code2 text, _name1 text, _name2 text)
 RETURNS TABLE(p1 uuid, p2 uuid)
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
DECLARE
  a text; b text := ''; n2 text;
BEGIN
  p1 := _mid1; p2 := _mid2;
  n2 := lower(btrim(regexp_replace(coalesce(_name2,''),'\s+',' ','g')));
  IF position(' & ' in coalesce(_name1,'')) > 0 THEN
    a := lower(btrim(regexp_replace(split_part(_name1,' & ',1),'\s+',' ','g')));
    b := lower(btrim(regexp_replace(split_part(_name1,' & ',2),'\s+',' ','g')));
  ELSE
    a := lower(btrim(regexp_replace(coalesce(_name1,''),'\s+',' ','g')));
  END IF;

  IF p1 IS NULL THEN
    IF b = '' OR n2 = '' OR n2 = b THEN
      p1 := coalesce((_ident->>('code:'||regexp_replace(upper(coalesce(_code1,'')),'[^A-Z0-9]','','g')))::uuid,
                     (_ident->>('name:'||a))::uuid);
    ELSIF n2 = a THEN
      p1 := (_ident->>('name:'||b))::uuid;
    END IF;  -- a different second player was named (substitute): first player stays unknown
  END IF;
  IF p2 IS NULL THEN
    IF n2 <> '' THEN
      p2 := coalesce((_ident->>('code:'||regexp_replace(upper(coalesce(_code2,'')),'[^A-Z0-9]','','g')))::uuid,
                     (_ident->>('name:'||n2))::uuid);
    ELSIF b <> '' THEN
      p2 := (_ident->>('name:'||b))::uuid;
    END IF;
  END IF;
  IF p1 IS NOT NULL AND p1 = p2 THEN p1 := _mid1; p2 := _mid2; END IF;
  RETURN NEXT;
END;
$function$;

-- Links completed league results that only carry a name / league number to the club's member records,
-- so they appear in member stats. History only: scores, winners, points and ladder are untouched.
CREATE OR REPLACE FUNCTION public.link_league_results_to_members(_club_id uuid)
 RETURNS TABLE(results_linked integer, player_slots_linked integer, members_affected integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_ident jsonb;
  v_members uuid[] := '{}';
  v_log jsonb := '[]'::jsonb;
  v_results int := 0; v_slots int := 0;
  r record; h record; a record; v_mid uuid;
  nh1 uuid; nh2 uuid; na1 uuid; na2 uuid; v_n int;
BEGIN
  PERFORM set_config('app.participant_correction', 'on', true);
  PERFORM set_config('app.history_link_only', 'on', true);

  WITH m AS (
    SELECT id, lower(btrim(regexp_replace(coalesce(name,''),'\s+',' ','g'))) nm
    FROM public.club_members WHERE club_id = _club_id AND role <> 'visitor'
  ), codes AS (
    SELECT DISTINCT x.club_member_id mid, regexp_replace(upper(x.league_association_number),'[^A-Z0-9]','','g') code
    FROM public.member_association_affiliations x JOIN m ON m.id = x.club_member_id
    WHERE nullif(x.league_association_number,'') IS NOT NULL
    UNION
    SELECT DISTINCT x.club_member_id, regexp_replace(upper(x.league_association_number),'[^A-Z0-9]','','g')
    FROM public.member_league_registrations x JOIN m ON m.id = x.club_member_id
    WHERE nullif(x.league_association_number,'') IS NOT NULL
  ), ident AS (
    SELECT 'code:'||code k, (array_agg(DISTINCT mid))[1] mid FROM codes WHERE code <> '' GROUP BY code HAVING count(DISTINCT mid) = 1
    UNION ALL
    SELECT 'name:'||nm, (array_agg(id))[1] FROM m WHERE nm <> '' GROUP BY nm HAVING count(*) = 1
  )
  SELECT coalesce(jsonb_object_agg(k, mid), '{}'::jsonb) INTO v_ident FROM ident;

  FOR r IN
    SELECT lmr.*, (ht.id IS NOT NULL) home_ours, (at.id IS NOT NULL) away_ours
    FROM public.league_match_results lmr
    JOIN public.platform_league_fixtures f ON f.id = lmr.fixture_id
    LEFT JOIN public.leagues ht ON ht.id = f.home_team_id AND ht.club_id = _club_id
    LEFT JOIN public.leagues at ON at.id = f.away_team_id AND at.club_id = _club_id
    WHERE lmr.winner IS NOT NULL
      AND (ht.id IS NOT NULL OR at.id IS NOT NULL)
      AND (lmr.home_player_member_id IS NULL OR lmr.away_player_member_id IS NULL
           OR lmr.home_player2_member_id IS NULL OR lmr.away_player2_member_id IS NULL)
  LOOP
    nh1 := r.home_player_member_id; nh2 := r.home_player2_member_id;
    na1 := r.away_player_member_id; na2 := r.away_player2_member_id;
    IF r.home_ours THEN
      SELECT * INTO h FROM public._league_side_members(v_ident, nh1, nh2, r.home_player_code, r.home_player2_code, r.home_player_name, r.home_player2_name);
      nh1 := h.p1; nh2 := h.p2;
    END IF;
    IF r.away_ours THEN
      SELECT * INTO a FROM public._league_side_members(v_ident, na1, na2, r.away_player_code, r.away_player2_code, r.away_player_name, r.away_player2_name);
      na1 := a.p1; na2 := a.p2;
    END IF;
    -- one person cannot be on both sides
    IF nh1 IN (na1, na2) OR nh2 IN (na1, na2) THEN CONTINUE; END IF;

    v_n := (nh1 IS DISTINCT FROM r.home_player_member_id)::int + (nh2 IS DISTINCT FROM r.home_player2_member_id)::int
         + (na1 IS DISTINCT FROM r.away_player_member_id)::int + (na2 IS DISTINCT FROM r.away_player2_member_id)::int;
    IF v_n = 0 THEN CONTINUE; END IF;

    UPDATE public.league_match_results
       SET home_player_member_id = nh1, home_player2_member_id = nh2,
           away_player_member_id = na1, away_player2_member_id = na2
     WHERE id = r.id;

    v_results := v_results + 1; v_slots := v_slots + v_n;
    v_log := v_log || jsonb_build_object('id', r.id,
      'h1', CASE WHEN r.home_player_member_id IS NULL THEN nh1 END,
      'h2', CASE WHEN r.home_player2_member_id IS NULL THEN nh2 END,
      'a1', CASE WHEN r.away_player_member_id IS NULL THEN na1 END,
      'a2', CASE WHEN r.away_player2_member_id IS NULL THEN na2 END);
    v_members := v_members
      || CASE WHEN r.home_player_member_id IS NULL AND nh1 IS NOT NULL THEN ARRAY[nh1] ELSE '{}'::uuid[] END
      || CASE WHEN r.home_player2_member_id IS NULL AND nh2 IS NOT NULL THEN ARRAY[nh2] ELSE '{}'::uuid[] END
      || CASE WHEN r.away_player_member_id IS NULL AND na1 IS NOT NULL THEN ARRAY[na1] ELSE '{}'::uuid[] END
      || CASE WHEN r.away_player2_member_id IS NULL AND na2 IS NOT NULL THEN ARRAY[na2] ELSE '{}'::uuid[] END;
  END LOOP;

  SELECT coalesce(array_agg(DISTINCT x), '{}') INTO v_members FROM unnest(v_members) x;

  IF v_results > 0 THEN
    INSERT INTO public.audit_events (club_id, actor_label, entity_type, action, reason, after_data)
    VALUES (_club_id, 'System (owner request)', 'league_match_results', 'league_results_member_link',
      'Linked completed league results to member records so they count in member stats. History only: scores, winners, points and ladder unchanged.',
      jsonb_build_object('results_linked', v_results, 'player_slots_linked', v_slots,
                         'members_affected', cardinality(v_members), 'links', v_log));
    FOREACH v_mid IN ARRAY v_members LOOP
      PERFORM public.refresh_member_stats_cache(v_mid);
    END LOOP;
  END IF;

  results_linked := v_results; player_slots_linked := v_slots; members_affected := cardinality(v_members);
  RETURN NEXT;
END;
$function$;

REVOKE ALL ON FUNCTION public.link_league_results_to_members(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.link_league_results_to_members(uuid) TO service_role;
REVOKE ALL ON FUNCTION public._league_side_members(jsonb, uuid, uuid, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._league_side_members(jsonb, uuid, uuid, text, text, text, text) TO service_role;

-- Snapshot of everything that must not move while linking.
CREATE OR REPLACE FUNCTION public._league_link_guard(_club_id uuid)
 RETURNS text[]
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT ARRAY[
    'ladder:'||(SELECT md5(string_agg(id::text||':'||coalesce(ladder_position::text,'')||':'||coalesce(ranking_points::text,''), ',' ORDER BY id)) FROM public.club_members WHERE club_id = _club_id),
    'fixtures:'||coalesce((SELECT md5(string_agg((to_jsonb(f) - 'updated_at')::text, ',' ORDER BY f.id)) FROM public.platform_league_fixtures f JOIN public.leagues t ON t.id = f.home_team_id AND t.club_id = _club_id),''),
    'league_tables:'||coalesce((SELECT md5(string_agg((to_jsonb(x) - 'updated_at')::text, ',' ORDER BY x.id)) FROM public.league_fixture_results x JOIN public.platform_league_fixtures f ON f.id = x.fixture_id JOIN public.leagues t ON t.id = f.home_team_id AND t.club_id = _club_id),''),
    'scores:'||coalesce((SELECT md5(string_agg(concat_ws(':', r.id, r.winner, r.home_games_won, r.away_games_won, r.game_scores::text), ',' ORDER BY r.id)) FROM public.league_match_results r JOIN public.platform_league_fixtures f ON f.id = r.fixture_id JOIN public.leagues t ON t.id = f.home_team_id AND t.club_id = _club_id),''),
    'points_ledger:'||(SELECT count(*) FROM public.ranking_points_ledger),
    'points_pending:'||(SELECT count(*) FROM public.ranking_points_pending),
    'ladder_pending:'||(SELECT count(*) FROM public.ladder_moves_pending),
    'ladder_history:'||(SELECT count(*) FROM public.club_member_ladder_history),
    'ladder_log:'||(SELECT count(*) FROM public.ladder_adjustment_log)];
$function$;
REVOKE ALL ON FUNCTION public._league_link_guard(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._league_link_guard(uuid) TO service_role;

-- Owner request 30 Nov 2026: add Nelspruit internal league games to member stats.
-- Aborts (nothing saved) if the ladder, ranking points, scores or league tables would change.
DO $$
DECLARE
  v_club uuid := '061e6dd9-0ec2-4427-a939-3f18ad0884c8';
  b text[]; a text[]; res record;
BEGIN
  b := public._league_link_guard(v_club);
  SELECT * INTO res FROM public.link_league_results_to_members(v_club);
  a := public._league_link_guard(v_club);
  IF a IS DISTINCT FROM b THEN
    RAISE EXCEPTION 'League result linking would change protected data - aborted. Changed: %',
      (SELECT string_agg(split_part(x.v,':',1), ', ') FROM unnest(a) WITH ORDINALITY x(v,i) WHERE x.v IS DISTINCT FROM b[x.i]);
  END IF;
  IF res.results_linked < 500 THEN
    RAISE EXCEPTION 'League result linking matched only % results (% player slots) - aborted for review', res.results_linked, res.player_slots_linked;
  END IF;
END $$;