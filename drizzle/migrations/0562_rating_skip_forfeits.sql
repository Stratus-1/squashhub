CREATE OR REPLACE FUNCTION public._rating_result_is_forfeit(_source_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  -- A forfeit, walkover or withdrawal: flagged on the result, noted in the score, or a
  -- straight-games win entered as 11-0 in every game (the walkover score).
  WITH s AS (
    SELECT c.forfeit_member_id IS NOT NULL AS flagged, c.score FROM public.club_champs_matches c WHERE c.id = _source_id
    UNION ALL
    SELECT coalesce(r.is_forfeit, false), NULL::text FROM public.league_match_results r WHERE r.id = _source_id
    UNION ALL
    SELECT false, m.score FROM public.matches m WHERE m.id = _source_id
  )
  SELECT coalesce(bool_or(
    flagged
    OR coalesce(score, '') ~* '(w/?o|walk|no\s*show|forf|withd|scratch)'
    OR coalesce(score, '') ~ '^\s*11\s*-\s*0\s*(,\s*11\s*-\s*0\s*)+$'
    OR coalesce(score, '') ~ '^\s*0\s*-\s*11\s*(,\s*0\s*-\s*11\s*)+$'
  ), false) FROM s;
$function$;

REVOKE ALL ON FUNCTION public._rating_result_is_forfeit(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.ladder_rating_after_result(_club_id uuid, _winner uuid, _loser uuid, _source text, _source_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE lc RECORD; v_ok boolean; rw numeric; rl numeric;
BEGIN
  IF _club_id IS NULL OR _winner IS NULL OR _loser IS NULL OR _winner = _loser THEN RETURN; END IF;
  SELECT * INTO lc FROM public.ladder_configs WHERE club_id = _club_id;
  IF NOT FOUND THEN RETURN; END IF;
  BEGIN
    -- Owner rule: a forfeit, walkover or withdrawal never changes a rating.
    IF _source_id IS NOT NULL AND public._rating_result_is_forfeit(_source_id) THEN RETURN; END IF;
    IF lc.rating_enabled THEN
      v_ok := CASE WHEN _source = 'challenge' THEN lc.rating_from_challenges
                   WHEN _source = 'tournament' THEN lc.rating_from_tournament_singles
                   WHEN _source IN ('league','club_league','system_league') THEN lc.rating_from_league_singles
                   ELSE false END;
      IF v_ok THEN
        rw := public._ladder_rating_of(_club_id, _winner);
        rl := public._ladder_rating_of(_club_id, _loser);
        PERFORM public._ladder_rating_change(_club_id, _winner, rl, true, _source, _source_id);
        PERFORM public._ladder_rating_change(_club_id, _loser, rw, false, _source, _source_id);
      END IF;
    END IF;
    PERFORM public._ladder_unranked_check(_club_id, _winner, _source);
    PERFORM public._ladder_unranked_check(_club_id, _loser, _source);
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'ladder_rating_after_result skipped: %', SQLERRM;
  END;
END $function$;