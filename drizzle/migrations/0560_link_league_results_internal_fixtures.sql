-- Internal club leagues can have fixtures without team rows (pairs as teams): the club's own internal
-- league association identifies those results as this club's.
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
    SELECT lmr.*,
      (ht.id IS NOT NULL OR (f.home_team_id IS NULL AND own.ok)) home_ours,
      (at.id IS NOT NULL OR (f.away_team_id IS NULL AND own.ok)) away_ours
    FROM public.league_match_results lmr
    JOIN public.platform_league_fixtures f ON f.id = lmr.fixture_id
    LEFT JOIN public.leagues ht ON ht.id = f.home_team_id AND ht.club_id = _club_id
    LEFT JOIN public.leagues at ON at.id = f.away_team_id AND at.club_id = _club_id
    CROSS JOIN LATERAL (
      SELECT (EXISTS (SELECT 1 FROM public.league_associations la
                      WHERE la.platform_association_id = f.association_id AND la.club_id = _club_id
                        AND COALESCE(la.scope,'internal') = 'internal')
              AND NOT EXISTS (SELECT 1 FROM public.league_associations la
                      WHERE la.platform_association_id = f.association_id AND la.club_id IS DISTINCT FROM _club_id)) ok
    ) own
    WHERE lmr.winner IS NOT NULL
      AND (ht.id IS NOT NULL OR at.id IS NOT NULL OR own.ok)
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

DO $$
DECLARE
  v_club uuid := '061e6dd9-0ec2-4427-a939-3f18ad0884c8';
  b text[]; a text[]; res record; s1 text; s2 text;
BEGIN
  b := public._league_link_guard(v_club);
  SELECT md5(string_agg(concat_ws(':', r.id, r.winner, r.home_games_won, r.away_games_won, r.game_scores::text) || '|' || (to_jsonb(x) - 'updated_at')::text, ',' ORDER BY r.id))
    INTO s1 FROM public.league_match_results r JOIN public.platform_league_fixtures f ON f.id = r.fixture_id
    LEFT JOIN public.league_fixture_results x ON x.fixture_id = f.id
    WHERE f.association_id = '58b320c7-bb71-4eec-a7e0-e6e3ca6b46e2';
  SELECT * INTO res FROM public.link_league_results_to_members(v_club);
  a := public._league_link_guard(v_club);
  SELECT md5(string_agg(concat_ws(':', r.id, r.winner, r.home_games_won, r.away_games_won, r.game_scores::text) || '|' || (to_jsonb(x) - 'updated_at')::text, ',' ORDER BY r.id))
    INTO s2 FROM public.league_match_results r JOIN public.platform_league_fixtures f ON f.id = r.fixture_id
    LEFT JOIN public.league_fixture_results x ON x.fixture_id = f.id
    WHERE f.association_id = '58b320c7-bb71-4eec-a7e0-e6e3ca6b46e2';
  IF a IS DISTINCT FROM b OR s1 IS DISTINCT FROM s2 THEN
    RAISE EXCEPTION 'League result linking would change protected data - aborted';
  END IF;
  IF res.results_linked NOT BETWEEN 10 AND 30 THEN
    RAISE EXCEPTION 'Doubles linking matched % results (% player slots) - aborted for review', res.results_linked, res.player_slots_linked;
  END IF;
END $$;