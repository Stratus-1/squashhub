ALTER TABLE public.ladder_configs
  ADD COLUMN IF NOT EXISTS rating_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS active_only boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS unranked_entry_mode text NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS unranked_entry_results integer NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS unranked_entry_approval text NOT NULL DEFAULT 'admin',
  ADD COLUMN IF NOT EXISTS rating_provisional_results integer NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS rating_top integer NOT NULL DEFAULT 1000,
  ADD COLUMN IF NOT EXISTS rating_bottom integer NOT NULL DEFAULT 600,
  ADD COLUMN IF NOT EXISTS rating_from_challenges boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS rating_from_league_singles boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS rating_from_tournament_singles boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS rating_from_tournament_doubles boolean NOT NULL DEFAULT false;

ALTER TABLE public.ladder_configs
  ADD CONSTRAINT ladder_configs_unranked_mode_chk CHECK (unranked_entry_mode IN ('manual','challenge','after_results')),
  ADD CONSTRAINT ladder_configs_unranked_approval_chk CHECK (unranked_entry_approval IN ('auto','admin')),
  ADD CONSTRAINT ladder_configs_rating_scale_chk CHECK (rating_bottom >= 0 AND rating_top > rating_bottom),
  ADD CONSTRAINT ladder_configs_counts_chk CHECK (unranked_entry_results BETWEEN 1 AND 50 AND rating_provisional_results BETWEEN 0 AND 50);

CREATE TABLE public.club_member_ratings (
  club_member_id uuid PRIMARY KEY REFERENCES public.club_members(id) ON DELETE CASCADE,
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  rating numeric(8,1) NOT NULL,
  rated_results integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX club_member_ratings_club_idx ON public.club_member_ratings(club_id);

CREATE TABLE public.club_member_rating_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  club_member_id uuid NOT NULL REFERENCES public.club_members(id) ON DELETE CASCADE,
  old_rating numeric(8,1),
  new_rating numeric(8,1) NOT NULL,
  source text NOT NULL,
  source_id uuid,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX club_member_rating_history_club_idx ON public.club_member_rating_history(club_id, created_at DESC);
CREATE INDEX club_member_rating_history_member_idx ON public.club_member_rating_history(club_member_id);
CREATE UNIQUE INDEX club_member_rating_history_once ON public.club_member_rating_history(club_member_id, source, source_id) WHERE source_id IS NOT NULL;

GRANT SELECT ON public.club_member_ratings, public.club_member_rating_history TO authenticated;
GRANT ALL ON public.club_member_ratings, public.club_member_rating_history TO service_role;
ALTER TABLE public.club_member_ratings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_member_rating_history ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Club members read ratings" ON public.club_member_ratings FOR SELECT TO authenticated
  USING (public.is_club_member(auth.uid(), club_id) OR public.is_club_admin(auth.uid(), club_id) OR public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Club admins read rating history" ON public.club_member_rating_history FOR SELECT TO authenticated
  USING (public.is_club_admin(auth.uid(), club_id) OR public.has_role(auth.uid(), 'admin'));

CREATE OR REPLACE FUNCTION public.club_member_activity(_club_id uuid)
RETURNS TABLE(club_member_id uuid, results integer, has_external boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  WITH m AS (SELECT id FROM public.club_members WHERE club_id = _club_id),
  r AS (
    SELECT x.mid FROM public.club_champs_matches cm
      CROSS JOIN LATERAL (VALUES (cm.player_a_member_id),(cm.player_b_member_id),(cm.partner_a_member_id),(cm.partner_b_member_id)) x(mid)
     WHERE cm.winner_member_id IS NOT NULL AND NOT COALESCE(cm.is_bye,false)
       AND lower(COALESCE(cm.status,'')) IN ('completed','confirmed','finished')
       AND x.mid IN (SELECT id FROM m)
    UNION ALL
    SELECT x.mid FROM public.league_match_results lr
      CROSS JOIN LATERAL (VALUES (lr.home_player_member_id),(lr.away_player_member_id),(lr.home_player2_member_id),(lr.away_player2_member_id)) x(mid)
     WHERE lr.winner IS NOT NULL AND x.mid IN (SELECT id FROM m)
    UNION ALL
    SELECT x.mid FROM public.matches mt
      CROSS JOIN LATERAL (VALUES (mt.player_a_member_id),(mt.player_b_member_id)) x(mid)
     WHERE mt.confirmed IS TRUE AND x.mid IN (SELECT id FROM m)
  )
  SELECT m.id,
         (SELECT count(*)::int FROM r WHERE r.mid = m.id),
         EXISTS (SELECT 1 FROM public.sportyhq_profiles sp WHERE sp.club_member_id = m.id AND COALESCE(sp.matches_all_time,0) > 0)
    FROM m
   WHERE public.is_club_member(auth.uid(), _club_id) OR public.is_club_admin(auth.uid(), _club_id)
      OR public.has_role(auth.uid(), 'admin') OR auth.uid() IS NULL;
$$;
REVOKE ALL ON FUNCTION public.club_member_activity(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.club_member_activity(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public._ladder_start_rating(_club_id uuid, _member_id uuid)
RETURNS numeric LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE lc RECORD; v_pos int; v_n int; v_rank int;
BEGIN
  SELECT rating_top, rating_bottom INTO lc FROM public.ladder_configs WHERE club_id = _club_id;
  IF NOT FOUND THEN RETURN 600; END IF;
  SELECT ladder_position INTO v_pos FROM public.club_members WHERE id = _member_id;
  IF v_pos IS NULL THEN RETURN lc.rating_bottom; END IF;
  SELECT count(*) INTO v_n FROM public.club_members WHERE club_id = _club_id AND ladder_position IS NOT NULL;
  SELECT count(*) + 1 INTO v_rank FROM public.club_members WHERE club_id = _club_id AND ladder_position IS NOT NULL AND ladder_position < v_pos;
  IF v_n <= 1 THEN RETURN lc.rating_top; END IF;
  RETURN round(lc.rating_top - (lc.rating_top - lc.rating_bottom) * (v_rank - 1)::numeric / (v_n - 1), 1);
END $$;

CREATE OR REPLACE FUNCTION public._ladder_rating_of(_club_id uuid, _member_id uuid)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT COALESCE((SELECT rating FROM public.club_member_ratings WHERE club_member_id = _member_id), public._ladder_start_rating(_club_id, _member_id)) $$;

CREATE OR REPLACE FUNCTION public._ladder_rating_change(_club_id uuid, _member_id uuid, _opp_rating numeric, _won boolean, _source text, _source_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE lc RECORD; v_old numeric; v_exp numeric; v_k numeric; v_new numeric;
BEGIN
  SELECT rating_top, rating_bottom INTO lc FROM public.ladder_configs WHERE club_id = _club_id;
  IF _source_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.club_member_rating_history
     WHERE club_member_id = _member_id AND source = _source AND source_id = _source_id) THEN RETURN; END IF;
  v_old := public._ladder_rating_of(_club_id, _member_id);
  v_k := (lc.rating_top - lc.rating_bottom) * 0.05;
  v_exp := 1 / (1 + power(10, (_opp_rating - v_old) / GREATEST((lc.rating_top - lc.rating_bottom), 1)::numeric));
  v_new := round(LEAST(lc.rating_top, GREATEST(lc.rating_bottom, v_old + v_k * ((CASE WHEN _won THEN 1 ELSE 0 END) - v_exp))), 1);
  INSERT INTO public.club_member_ratings (club_member_id, club_id, rating, rated_results, updated_at)
  VALUES (_member_id, _club_id, v_new, 1, now())
  ON CONFLICT (club_member_id) DO UPDATE SET rating = EXCLUDED.rating, rated_results = club_member_ratings.rated_results + 1, updated_at = now();
  INSERT INTO public.club_member_rating_history (club_id, club_member_id, old_rating, new_rating, source, source_id)
  VALUES (_club_id, _member_id, v_old, v_new, _source, _source_id);
END $$;

CREATE OR REPLACE FUNCTION public._ladder_unranked_check(_club_id uuid, _member_id uuid, _source text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE lc RECORD; v_pos int; v_n int;
BEGIN
  SELECT * INTO lc FROM public.ladder_configs WHERE club_id = _club_id;
  IF NOT FOUND OR NOT lc.active_only OR lc.unranked_entry_approval <> 'auto' OR lc.unranked_entry_mode = 'manual' THEN RETURN; END IF;
  SELECT ladder_position INTO v_pos FROM public.club_members WHERE id = _member_id AND club_id = _club_id;
  IF NOT FOUND OR v_pos IS NOT NULL OR NOT public.is_rankable_member(_member_id) THEN RETURN; END IF;
  IF lc.unranked_entry_mode = 'challenge' THEN
    IF _source <> 'challenge' THEN RETURN; END IF;
  ELSE
    SELECT results INTO v_n FROM public.club_member_activity(_club_id) a WHERE a.club_member_id = _member_id;
    IF COALESCE(v_n,0) < lc.unranked_entry_results THEN RETURN; END IF;
  END IF;
  UPDATE public.club_members SET ladder_position = COALESCE((SELECT max(ladder_position) FROM public.club_members WHERE club_id = _club_id), 0) + 1
   WHERE id = _member_id AND ladder_position IS NULL;
END $$;

CREATE OR REPLACE FUNCTION public.ladder_rating_after_result(_club_id uuid, _winner uuid, _loser uuid, _source text, _source_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE lc RECORD; v_ok boolean; rw numeric; rl numeric;
BEGIN
  IF _club_id IS NULL OR _winner IS NULL OR _loser IS NULL OR _winner = _loser THEN RETURN; END IF;
  SELECT * INTO lc FROM public.ladder_configs WHERE club_id = _club_id;
  IF NOT FOUND THEN RETURN; END IF;
  BEGIN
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
END $$;
REVOKE ALL ON FUNCTION public.ladder_rating_after_result(uuid,uuid,uuid,text,uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._ladder_rating_change(uuid,uuid,numeric,boolean,text,uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._ladder_unranked_check(uuid,uuid,text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.rating_for_champ_doubles()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_club uuid; lc RECORD; wa uuid; wb uuid; la uuid; lb uuid; rw numeric; rl numeric;
BEGIN
  IF NEW.winner_member_id IS NULL OR COALESCE(NEW.is_bye,false) OR (NEW.partner_a_member_id IS NULL AND NEW.partner_b_member_id IS NULL)
     OR lower(COALESCE(NEW.status,'')) NOT IN ('completed','confirmed','finished') THEN RETURN NEW; END IF;
  SELECT club_id INTO v_club FROM public.tournaments WHERE id = NEW.champ_id;
  SELECT * INTO lc FROM public.ladder_configs WHERE club_id = v_club;
  IF NOT FOUND OR NOT lc.rating_enabled OR NOT lc.rating_from_tournament_doubles THEN RETURN NEW; END IF;
  BEGIN
    IF NEW.winner_member_id = NEW.player_a_member_id THEN
      wa := NEW.player_a_member_id; wb := NEW.partner_a_member_id; la := NEW.player_b_member_id; lb := NEW.partner_b_member_id;
    ELSE
      wa := NEW.player_b_member_id; wb := NEW.partner_b_member_id; la := NEW.player_a_member_id; lb := NEW.partner_a_member_id;
    END IF;
    rw := (SELECT avg(public._ladder_rating_of(v_club, x)) FROM unnest(ARRAY[wa,wb]) x WHERE x IS NOT NULL);
    rl := (SELECT avg(public._ladder_rating_of(v_club, x)) FROM unnest(ARRAY[la,lb]) x WHERE x IS NOT NULL);
    IF wa IS NOT NULL THEN PERFORM public._ladder_rating_change(v_club, wa, rl, true, 'tournament_doubles', NEW.id); END IF;
    IF wb IS NOT NULL THEN PERFORM public._ladder_rating_change(v_club, wb, rl, true, 'tournament_doubles', NEW.id); END IF;
    IF la IS NOT NULL THEN PERFORM public._ladder_rating_change(v_club, la, rw, false, 'tournament_doubles', NEW.id); END IF;
    IF lb IS NOT NULL THEN PERFORM public._ladder_rating_change(v_club, lb, rw, false, 'tournament_doubles', NEW.id); END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'rating_for_champ_doubles skipped: %', SQLERRM;
  END;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_rating_for_champ_doubles AFTER INSERT OR UPDATE OF winner_member_id, status ON public.club_champs_matches
  FOR EACH ROW EXECUTE FUNCTION public.rating_for_champ_doubles();

CREATE OR REPLACE FUNCTION public.ladder_add_unranked(_club_id uuid, _member_id uuid, _position integer DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_max int; v_pos int;
BEGIN
  IF NOT (public.is_club_admin(auth.uid(), _club_id) OR public.has_role(auth.uid(), 'admin')) THEN
    RAISE EXCEPTION 'Only club admins can add players to the ladder';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.club_members WHERE id = _member_id AND club_id = _club_id AND ladder_position IS NULL) THEN
    RAISE EXCEPTION 'Player is already on the ladder or not in this club';
  END IF;
  SELECT COALESCE(max(ladder_position),0) INTO v_max FROM public.club_members WHERE club_id = _club_id;
  v_pos := CASE WHEN _position IS NULL OR _position < 1 OR _position > v_max THEN v_max + 1 ELSE _position END;
  IF v_pos <= v_max THEN
    UPDATE public.club_members SET ladder_position = ladder_position + 1 WHERE club_id = _club_id AND ladder_position >= v_pos;
  END IF;
  UPDATE public.club_members SET ladder_position = v_pos WHERE id = _member_id;
  RETURN v_pos;
END $$;
REVOKE ALL ON FUNCTION public.ladder_add_unranked(uuid,uuid,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ladder_add_unranked(uuid,uuid,integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.ladder_seed_ratings(_club_id uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_n int;
BEGIN
  IF NOT (public.is_club_admin(auth.uid(), _club_id) OR public.has_role(auth.uid(), 'admin')) THEN
    RAISE EXCEPTION 'Only club admins can set starting ratings';
  END IF;
  INSERT INTO public.club_member_ratings (club_member_id, club_id, rating, rated_results)
  SELECT cm.id, _club_id, public._ladder_start_rating(_club_id, cm.id), 0
    FROM public.club_members cm
   WHERE cm.club_id = _club_id AND cm.ladder_position IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.club_member_ratings r WHERE r.club_member_id = cm.id)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END $$;
REVOKE ALL ON FUNCTION public.ladder_seed_ratings(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ladder_seed_ratings(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.award_ranking_points_for_result(_club_id uuid, _winner_member_id uuid, _loser_member_id uuid, _source_type text, _source_id uuid, _weight numeric DEFAULT 1)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  c RECORD; lc RECORD;
  w_rank integer; l_rank integer;
  w_points numeric; l_points numeric;
  gap integer;
  w_delta numeric := 0; l_delta numeric := 0;
  v_mode text := 'formula';
  v_pending uuid;
  v_wb numeric; v_lb numeric;
  v_w numeric := COALESCE(_weight, 1);
BEGIN
  PERFORM public.ladder_rating_after_result(_club_id, _winner_member_id, _loser_member_id, _source_type, _source_id);
  IF _winner_member_id IS NULL OR _loser_member_id IS NULL OR _winner_member_id = _loser_member_id THEN
    RETURN NULL;
  END IF;
  IF v_w <= 0 THEN RETURN NULL; END IF;

  IF NOT public.is_rankable_member(_winner_member_id)
     OR NOT public.is_rankable_member(_loser_member_id) THEN
    RETURN NULL;
  END IF;

  SELECT ranking_points_enabled, points_base_win, points_upset_bonus_per_rank,
         points_favourite_win_min, points_loser_deduction,
         points_from_challenges, points_from_leagues, points_from_tournaments
    INTO c FROM public.clubs WHERE id = _club_id;
  IF NOT FOUND OR COALESCE(c.ranking_points_enabled,false) IS NOT TRUE THEN RETURN NULL; END IF;

  IF _source_type = 'challenge' AND c.points_from_challenges IS NOT TRUE THEN RETURN NULL; END IF;
  IF _source_type = 'league' AND c.points_from_leagues IS NOT TRUE THEN RETURN NULL; END IF;
  IF _source_type = 'tournament' AND c.points_from_tournaments IS NOT TRUE THEN RETURN NULL; END IF;

  SELECT * INTO lc FROM public.ladder_configs WHERE club_id = _club_id;

  SELECT r.rn INTO w_rank FROM (
    SELECT id, row_number() OVER (ORDER BY COALESCE(ranking_points,0) DESC, name) rn
    FROM public.club_members WHERE club_id = _club_id AND public.is_rankable_member(id)
  ) r WHERE r.id = _winner_member_id;
  SELECT r.rn INTO l_rank FROM (
    SELECT id, row_number() OVER (ORDER BY COALESCE(ranking_points,0) DESC, name) rn
    FROM public.club_members WHERE club_id = _club_id AND public.is_rankable_member(id)
  ) r WHERE r.id = _loser_member_id;

  SELECT COALESCE(ranking_points,0) INTO w_points FROM public.club_members WHERE id = _winner_member_id;
  SELECT COALESCE(ranking_points,0) INTO l_points FROM public.club_members WHERE id = _loser_member_id;

  IF _source_type = 'challenge' THEN
    v_mode := COALESCE(lc.ranking_sync_mode, 'formula');
  END IF;
  IF v_mode = 'none' THEN RETURN NULL; END IF;

  IF v_mode = 'mirror' THEN
    IF w_points <= l_points THEN
      w_delta := round((l_points - w_points) + COALESCE(lc.ranking_mirror_margin, 1), 2);
    ELSE
      w_delta := 0;
    END IF;
    l_delta := 0;
  ELSE
    IF w_rank IS NULL OR l_rank IS NULL THEN
      w_delta := round(COALESCE(c.points_base_win,0.25) * v_w, 2);
      l_delta := round(-COALESCE(c.points_loser_deduction,0) * v_w, 2);
    ELSE
      gap := l_rank - w_rank;
      IF gap < 0 THEN
        w_delta := round((COALESCE(c.points_base_win,0.25) + COALESCE(c.points_upset_bonus_per_rank,0.1) * abs(gap)) * v_w, 2);
        l_delta := round(-COALESCE(c.points_loser_deduction,0) * v_w, 2);
      ELSE
        w_delta := round(greatest(COALESCE(c.points_base_win,0.25) - 0.02 * gap, COALESCE(c.points_favourite_win_min,0.1)) * v_w, 2);
        l_delta := 0;
      END IF;
    END IF;
  END IF;

  IF w_delta = 0 AND l_delta = 0 THEN RETURN NULL; END IF;

  IF _source_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.ranking_points_pending
    WHERE club_id = _club_id AND match_source_type = _source_type AND match_source_id = _source_id
      AND winner_member_id = _winner_member_id AND loser_member_id = _loser_member_id
  ) THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.ranking_points_pending (
    club_id, match_source_type, match_source_id, winner_member_id, loser_member_id,
    winner_rank_at_match, loser_rank_at_match, winner_delta, loser_delta, status
  ) VALUES (
    _club_id, _source_type, _source_id, _winner_member_id, _loser_member_id,
    w_rank, l_rank, w_delta, l_delta,
    CASE WHEN _source_type = 'challenge' AND COALESCE(lc.ranking_auto_approve,false) THEN 'approved' ELSE 'pending' END
  ) RETURNING id INTO v_pending;

  IF _source_type = 'challenge' AND COALESCE(lc.ranking_auto_approve,false) THEN
    UPDATE public.club_members SET ranking_points = COALESCE(ranking_points,0) + w_delta
      WHERE id = _winner_member_id RETURNING ranking_points INTO v_wb;
    UPDATE public.club_members SET ranking_points = COALESCE(ranking_points,0) + l_delta
      WHERE id = _loser_member_id RETURNING ranking_points INTO v_lb;
    UPDATE public.ranking_points_pending SET reviewed_at = now() WHERE id = v_pending;
  END IF;

  RETURN v_pending;
END;
$function$;