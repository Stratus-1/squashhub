ALTER TABLE public.ladder_configs ADD COLUMN IF NOT EXISTS game_effects jsonb;
ALTER TABLE public.ladder_configs ADD CONSTRAINT ladder_configs_game_effects_chk CHECK (game_effects IS NULL OR jsonb_typeof(game_effects) = 'object');
COMMENT ON COLUMN public.ladder_configs.game_effects IS 'Per kind of game: rating | position | none (keys challenge, tournament_singles, tournament_doubles, club_league_singles, club_league_doubles, system_league_singles, system_league_doubles). NULL = legacy ladder_from_* / rating_from_* switches decide. When set it is the authority and the legacy switches are mirrors written by trigger.';

CREATE OR REPLACE FUNCTION public.ladder_configs_mirror_game_effects()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE e jsonb := NEW.game_effects;
BEGIN
  IF e IS NULL THEN RETURN NEW; END IF;
  NEW.ladder_from_challenges := (e->>'challenge') = 'position';
  NEW.ladder_from_tournaments := (e->>'tournament_singles') = 'position';
  NEW.ladder_from_leagues := (e->>'club_league_singles') = 'position';
  NEW.ladder_from_system_leagues := (e->>'system_league_singles') = 'position';
  NEW.rating_from_challenges := (e->>'challenge') = 'rating';
  NEW.rating_from_tournament_singles := (e->>'tournament_singles') = 'rating';
  NEW.rating_from_league_singles := (e->>'club_league_singles') = 'rating' OR (e->>'system_league_singles') = 'rating';
  NEW.rating_from_tournament_doubles := (e->>'tournament_doubles') = 'rating';
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.ladder_configs_mirror_game_effects() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS ladder_configs_mirror_game_effects ON public.ladder_configs;
CREATE TRIGGER ladder_configs_mirror_game_effects BEFORE INSERT OR UPDATE ON public.ladder_configs
  FOR EACH ROW EXECUTE FUNCTION public.ladder_configs_mirror_game_effects();

CREATE OR REPLACE FUNCTION public._ladder_game_effect(_club_id uuid, _source text)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN lc.game_effects IS NULL THEN NULL
    ELSE CASE WHEN v.val IN ('rating','position') THEN v.val ELSE 'none' END END
  FROM public.ladder_configs lc
  CROSS JOIN LATERAL (SELECT lc.game_effects->>(CASE
      WHEN _source = 'challenge' THEN 'challenge'
      WHEN _source = 'tournament' THEN 'tournament_singles'
      WHEN _source = 'tournament_doubles' THEN 'tournament_doubles'
      WHEN _source = 'system_league' THEN 'system_league_singles'
      WHEN _source IN ('league','club_league') THEN 'club_league_singles'
      ELSE '_' END) AS val) v
  WHERE lc.club_id = _club_id;
$$;
REVOKE ALL ON FUNCTION public._ladder_game_effect(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._ladder_game_effect(uuid, text) TO service_role;

CREATE OR REPLACE FUNCTION public._ladder_neighbour(_club_id uuid, _member_id uuid, _above boolean)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH me AS (
    SELECT cm.ladder_position AS pos,
           CASE WHEN lower(COALESCE(cm.gender,'')) IN ('female','ladies','f') THEN 'ladies' ELSE 'men' END AS grp,
           EXISTS (SELECT 1 FROM public.clubs c WHERE c.id = _club_id AND COALESCE(c.mixed_ladder_enabled,false)) AS mixed
    FROM public.club_members cm WHERE cm.id = _member_id AND cm.club_id = _club_id
  )
  SELECT cm.id FROM public.club_members cm, me
  WHERE cm.club_id = _club_id AND cm.id <> _member_id AND me.pos IS NOT NULL
    AND cm.ladder_position IS NOT NULL AND cm.ladder_position > 0
    AND public.is_rankable_member(cm.id)
    AND (me.mixed OR (CASE WHEN lower(COALESCE(cm.gender,'')) IN ('female','ladies','f') THEN 'ladies' ELSE 'men' END) = me.grp)
    AND CASE WHEN _above THEN cm.ladder_position < me.pos ELSE cm.ladder_position > me.pos END
  ORDER BY CASE WHEN _above THEN -cm.ladder_position ELSE cm.ladder_position END
  LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public._ladder_neighbour(uuid, uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._ladder_neighbour(uuid, uuid, boolean) TO service_role;

-- "Position first, rating follows": after the winner took the spot, set only his rating just above the player he replaced.
CREATE OR REPLACE FUNCTION public._ladder_position_rating_adjust(_club_id uuid, _winner uuid, _source text, _source_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE nb_above uuid; nb_below uuid; above numeric; below numeric; cur numeric; target numeric; newr numeric;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.ladder_configs WHERE club_id = _club_id AND rating_enabled IS TRUE) THEN RETURN; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(_winner::text, 0));
  IF _source_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.club_member_rating_history
      WHERE club_member_id = _winner AND source = 'position_adjustment' AND source_id = _source_id) THEN RETURN; END IF;
  nb_below := public._ladder_neighbour(_club_id, _winner, false);
  IF nb_below IS NULL THEN RETURN; END IF;
  nb_above := public._ladder_neighbour(_club_id, _winner, true);
  below := public._ladder_rating_of(_club_id, nb_below);
  IF nb_above IS NOT NULL THEN above := public._ladder_rating_of(_club_id, nb_above); END IF;
  cur := public._ladder_rating_of(_club_id, _winner);
  IF cur IS NULL OR below IS NULL THEN RETURN; END IF;
  -- Already sits correctly between his neighbours: nothing to adjust.
  IF cur > below AND (above IS NULL OR cur < above) THEN RETURN; END IF;
  target := CASE WHEN above IS NULL THEN below + 1 WHEN above > below THEN (above + below) / 2 ELSE below + 0.01 END;
  newr := round(greatest(cur, target), 2);
  IF newr = cur THEN RETURN; END IF;
  INSERT INTO public.club_member_ratings(club_member_id, club_id, rating, rated_results, updated_at, rating_exact)
    VALUES (_winner, _club_id, newr, 0, now(), newr)
    ON CONFLICT (club_member_id) DO UPDATE SET rating = EXCLUDED.rating, rating_exact = EXCLUDED.rating_exact, updated_at = now();
  INSERT INTO public.club_member_rating_history(club_id, club_member_id, old_rating, new_rating, source, source_id, model_version, old_rating_exact, new_rating_exact, created_by)
    VALUES (_club_id, _winner, cur, newr, 'position_adjustment', _source_id, 'position-1.0', cur, newr, auth.uid());
END $$;
REVOKE ALL ON FUNCTION public._ladder_position_rating_adjust(uuid, uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._ladder_position_rating_adjust(uuid, uuid, text, uuid) TO service_role;

-- "Rating applies, ladder follows rating": move one player only past neighbours his rating has passed (up) or dropped below (down).
CREATE OR REPLACE FUNCTION public._ladder_follow_rating(_club_id uuid, _member_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE i integer := 0; nb uuid; my_r numeric;
BEGIN
  IF NOT public.is_rankable_member(_member_id) THEN RETURN; END IF;
  my_r := public._ladder_rating_of(_club_id, _member_id);
  IF my_r IS NULL THEN RETURN; END IF;
  LOOP
    i := i + 1; EXIT WHEN i > 300;
    nb := public._ladder_neighbour(_club_id, _member_id, true);
    EXIT WHEN nb IS NULL OR public._ladder_rating_of(_club_id, nb) >= my_r;
    EXIT WHEN NOT public.ladder_move_apply_now(_club_id, _member_id, nb, 'insert');
  END LOOP;
  LOOP
    i := i + 1; EXIT WHEN i > 600;
    nb := public._ladder_neighbour(_club_id, _member_id, false);
    EXIT WHEN nb IS NULL OR public._ladder_rating_of(_club_id, nb) <= my_r;
    EXIT WHEN NOT public.ladder_move_apply_now(_club_id, nb, _member_id, 'insert');
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public._ladder_follow_rating(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._ladder_follow_rating(uuid, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.apply_ladder_result(_club_id uuid, _winner_member_id uuid, _loser_member_id uuid, _movement text DEFAULT 'insert'::text, _source text DEFAULT NULL::text, _source_id uuid DEFAULT NULL::uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_mode text;
  v_eff text;
  v_ok boolean;
  w_rank integer; l_rank integer;
BEGIN
  -- Saved "what each kind of game does" rule (NULL = club still on the legacy switches).
  v_eff := public._ladder_game_effect(_club_id, _source);
  IF v_eff IS NOT NULL AND v_eff <> 'position' THEN RETURN false; END IF;
  IF v_eff = 'position' THEN _movement := 'insert'; END IF;

  SELECT CASE
    WHEN _source = 'challenge' THEN lc.challenge_approval
    WHEN _source = 'tournament' THEN lc.tournament_approval
    WHEN _source = 'system_league' THEN lc.system_league_approval
    WHEN _source IN ('league','club_league') THEN lc.club_league_approval
    ELSE CASE WHEN lc.ladder_auto_apply IS FALSE THEN 'approve' ELSE 'auto' END END
  INTO v_mode FROM public.ladder_configs lc WHERE lc.club_id = _club_id;

  IF COALESCE(v_mode, 'auto') = 'auto' THEN
    v_ok := public.ladder_move_apply_now(_club_id, _winner_member_id, _loser_member_id, _movement);
    IF v_ok AND v_eff = 'position' THEN
      BEGIN
        PERFORM public._ladder_position_rating_adjust(_club_id, _winner_member_id, _source, _source_id);
      EXCEPTION WHEN OTHERS THEN RAISE WARNING 'position rating adjustment skipped: %', SQLERRM; END;
    END IF;
    RETURN v_ok;
  END IF;

  SELECT ladder_position INTO w_rank FROM public.club_members WHERE id = _winner_member_id AND club_id = _club_id;
  SELECT ladder_position INTO l_rank FROM public.club_members WHERE id = _loser_member_id AND club_id = _club_id;
  IF w_rank IS NULL OR l_rank IS NULL OR w_rank <= l_rank THEN RETURN false; END IF;
  IF NOT public.is_rankable_member(_winner_member_id) OR NOT public.is_rankable_member(_loser_member_id) THEN RETURN false; END IF;

  IF EXISTS (SELECT 1 FROM public.ladder_moves_pending p
    WHERE p.club_id = _club_id AND p.status = 'pending'
      AND p.winner_member_id = _winner_member_id AND p.loser_member_id = _loser_member_id
      AND p.source IS NOT DISTINCT FROM _source AND p.source_id IS NOT DISTINCT FROM _source_id) THEN
    RETURN false;
  END IF;

  INSERT INTO public.ladder_moves_pending (club_id, winner_member_id, loser_member_id, movement, source, source_id, winner_position, loser_position)
  VALUES (_club_id, _winner_member_id, _loser_member_id,
          CASE WHEN lower(COALESCE(_movement,'')) = 'swap' THEN 'swap' ELSE 'insert' END,
          _source, _source_id, w_rank, l_rank);
  RETURN false;
END;
$function$;

CREATE OR REPLACE FUNCTION public.approve_ladder_move_pending(_pending_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  p public.ladder_moves_pending%ROWTYPE;
  v_ok boolean;
  w_now integer; l_now integer;
BEGIN
  SELECT * INTO p FROM public.ladder_moves_pending WHERE id = _pending_id FOR UPDATE;
  IF p.id IS NULL THEN RAISE EXCEPTION 'Pending ladder move not found'; END IF;
  IF NOT public.is_club_admin_or_permitted(auth.uid(), p.club_id, 'ladder') THEN
    RAISE EXCEPTION 'Not authorised to approve ladder moves for this club';
  END IF;
  IF p.status <> 'pending' THEN RETURN false; END IF;

  SELECT ladder_position INTO w_now FROM public.club_members WHERE id = p.winner_member_id AND club_id = p.club_id;
  SELECT ladder_position INTO l_now FROM public.club_members WHERE id = p.loser_member_id AND club_id = p.club_id;

  IF w_now IS DISTINCT FROM p.winner_position OR l_now IS DISTINCT FROM p.loser_position THEN
    UPDATE public.ladder_moves_pending SET status = 'stale', reviewed_by = auth.uid(), reviewed_at = now(), updated_at = now() WHERE id = _pending_id;
    RETURN false;
  END IF;

  v_ok := public.ladder_move_apply_now(p.club_id, p.winner_member_id, p.loser_member_id, p.movement);

  UPDATE public.ladder_moves_pending
     SET status = CASE WHEN v_ok THEN 'approved' ELSE 'stale' END, reviewed_by = auth.uid(), reviewed_at = now(), updated_at = now()
   WHERE id = _pending_id;

  IF v_ok THEN
    INSERT INTO public.ladder_adjustment_log (club_id, member_id, old_position, new_position, reason, adjusted_by)
    VALUES (p.club_id, p.winner_member_id, p.winner_position, p.loser_position,
            'Approved ladder move from ' || COALESCE(p.source,'competition') || ' result', auth.uid());
    IF public._ladder_game_effect(p.club_id, p.source) = 'position' THEN
      BEGIN
        PERFORM public._ladder_position_rating_adjust(p.club_id, p.winner_member_id, p.source, p.source_id);
      EXCEPTION WHEN OTHERS THEN RAISE WARNING 'position rating adjustment skipped: %', SQLERRM; END;
    END IF;
  END IF;
  RETURN v_ok;
END;
$function$;

CREATE OR REPLACE FUNCTION public.ladder_rating_after_result(_club_id uuid, _winner uuid, _loser uuid, _source text, _source_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE lc RECORD; v_ok boolean; rw numeric; rl numeric; v_eff text;
BEGIN
  IF _club_id IS NULL OR _winner IS NULL OR _loser IS NULL OR _winner = _loser THEN RETURN; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(_club_id::text,1));
  SELECT * INTO lc FROM public.ladder_configs WHERE club_id = _club_id;
  IF NOT FOUND THEN RETURN; END IF;
  BEGIN
    IF _source_id IS NOT NULL AND public._rating_result_is_forfeit(_source_id) THEN RETURN; END IF;
    IF lc.rating_enabled THEN
      v_eff := public._ladder_game_effect(_club_id, _source);
      v_ok := CASE WHEN v_eff IS NOT NULL THEN v_eff = 'rating'
        WHEN _source = 'challenge' THEN lc.rating_from_challenges WHEN _source = 'tournament' THEN lc.rating_from_tournament_singles WHEN _source IN ('league','club_league','system_league') THEN lc.rating_from_league_singles ELSE false END;
      IF v_ok THEN
        rw := public._ladder_rating_of(_club_id, _winner); rl := public._ladder_rating_of(_club_id, _loser);
        PERFORM public._ladder_rating_change(_club_id, _winner, rl, true, _source, _source_id);
        PERFORM public._ladder_rating_change(_club_id, _loser, rw, false, _source, _source_id);
        IF v_eff = 'rating' THEN
          PERFORM public._ladder_follow_rating(_club_id, _winner);
          PERFORM public._ladder_follow_rating(_club_id, _loser);
        END IF;
      END IF;
    END IF;
    PERFORM public._ladder_unranked_check(_club_id, _winner, _source); PERFORM public._ladder_unranked_check(_club_id, _loser, _source);
  EXCEPTION WHEN OTHERS THEN RAISE WARNING 'ladder_rating_after_result skipped: %', SQLERRM; END;
END $function$;