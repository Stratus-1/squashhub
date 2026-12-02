ALTER TABLE public.club_member_ratings ADD COLUMN IF NOT EXISTS rating_exact numeric(8,2);
ALTER TABLE public.club_member_rating_history ADD COLUMN IF NOT EXISTS old_rating_exact numeric(8,2), ADD COLUMN IF NOT EXISTS new_rating_exact numeric(8,2), ADD COLUMN IF NOT EXISTS model_version text;
CREATE OR REPLACE FUNCTION public._ladder_rating_of(_club_id uuid, _member_id uuid)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT coalesce((SELECT coalesce(rating_exact,rating) FROM public.club_member_ratings WHERE club_id=_club_id AND club_member_id=_member_id),public._ladder_start_rating(_club_id,_member_id)) $$;
CREATE OR REPLACE FUNCTION public.rating_legacy_write_sync()
RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN IF TG_OP='UPDATE' AND NEW.rating IS DISTINCT FROM OLD.rating AND NEW.rating_exact IS NOT DISTINCT FROM OLD.rating_exact THEN NEW.rating_exact:=NEW.rating; END IF; RETURN NEW; END $$;
REVOKE ALL ON FUNCTION public.rating_legacy_write_sync() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER rating_legacy_write_sync BEFORE UPDATE OF rating ON public.club_member_ratings FOR EACH ROW EXECUTE FUNCTION public.rating_legacy_write_sync();
CREATE OR REPLACE FUNCTION public._rating_games_from_score(_score text)
RETURNS integer[] LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE part text; pair text[]; a integer := 0; b integer := 0; parts text[];
BEGIN
  IF nullif(trim(_score), '') IS NULL THEN RETURN NULL; END IF;
  parts := string_to_array(_score, ',');
  FOREACH part IN ARRAY parts LOOP
    pair := regexp_match(trim(part), '^(\d+)\s*[-–:]\s*(\d+)$');
    IF pair IS NULL THEN RETURN NULL; END IF;
    IF cardinality(parts)=1 THEN a := pair[1]::integer; b := pair[2]::integer;
    ELSIF pair[1]::integer > pair[2]::integer THEN a := a+1;
    ELSIF pair[1]::integer < pair[2]::integer THEN b := b+1;
    ELSE RETURN NULL; END IF;
  END LOOP;
  IF greatest(a,b)<>3 OR least(a,b)<0 OR least(a,b)>2 THEN RETURN NULL; END IF;
  RETURN ARRAY[a,b];
END $$;
CREATE OR REPLACE FUNCTION public._rating_score_based_delta(_rating numeric, _opponent numeric, _won boolean, _loser_games integer)
RETURNS numeric LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE expected numeric; raw numeric; value numeric;
BEGIN
  IF _rating IS NULL OR _opponent IS NULL OR _won IS NULL OR _loser_games IS NULL OR _loser_games NOT BETWEEN 0 AND 2 THEN RETURN NULL; END IF;
  value := CASE _loser_games WHEN 0 THEN 0.75 WHEN 1 THEN 0.65 ELSE 0.55 END;
  expected := 1 / (1 + power(10::numeric, (CASE WHEN _won THEN _opponent-_rating ELSE _rating-_opponent END) / 575::numeric));
  raw := 10 * (value-expected);
  IF _won THEN raw := greatest(0,raw); ELSE raw := -raw; END IF;
  RETURN round(greatest(-10,least(10,raw)),2);
END $$;
CREATE OR REPLACE FUNCTION public._rating_saved_games(_club_id uuid, _member_id uuid, _won boolean, _source text, _source_id uuid)
RETURNS integer[] LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE r record; games integer[]; side_a boolean; winner_a boolean; played date;
BEGIN
  IF _source_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.club_members WHERE id=_member_id AND club_id=_club_id) THEN RETURN NULL; END IF;
  IF public._rating_result_is_forfeit(_source_id) THEN RETURN NULL; END IF;
  IF _source IN ('tournament','tournament_doubles') THEN
    SELECT c.* INTO r FROM public.club_champs_matches c JOIN public.tournaments t ON t.id=c.champ_id WHERE c.id=_source_id AND t.club_id=_club_id;
    IF NOT FOUND OR r.winner_member_id IS NULL OR coalesce(r.is_bye,false) OR lower(coalesce(r.status,'')) NOT IN ('completed','confirmed','finished') THEN RETURN NULL; END IF;
    IF _source='tournament' AND (r.partner_a_member_id IS NOT NULL OR r.partner_b_member_id IS NOT NULL) THEN RETURN NULL; END IF;
    IF _member_id=r.player_a_member_id OR _member_id=r.partner_a_member_id THEN side_a:=true;
    ELSIF _member_id=r.player_b_member_id OR _member_id=r.partner_b_member_id THEN side_a:=false;
    ELSE RETURN NULL; END IF;
    winner_a:=r.winner_member_id=r.player_a_member_id;
    IF r.winner_member_id NOT IN (r.player_a_member_id,r.player_b_member_id) THEN RETURN NULL; END IF;
    games:=public._rating_games_from_score(coalesce(nullif(r.game_scores,''),r.score)); played:=r.scheduled_date;
  ELSIF _source IN ('league','club_league','system_league') THEN
    SELECT l.* INTO r FROM public.league_match_results l WHERE l.id=_source_id;
    IF NOT FOUND OR r.winner NOT IN ('home','away') OR r.home_player2_member_id IS NOT NULL OR r.away_player2_member_id IS NOT NULL THEN RETURN NULL; END IF;
    IF _member_id=r.home_player_member_id THEN side_a:=true;
    ELSIF _member_id=r.away_player_member_id THEN side_a:=false;
    ELSE RETURN NULL; END IF;
    winner_a:=r.winner='home'; games:=ARRAY[r.home_games_won,r.away_games_won];
    SELECT fixture_date INTO played FROM public.platform_league_fixtures WHERE id=r.fixture_id;
  ELSIF _source='challenge' THEN
    SELECT m.* INTO r FROM public.matches m WHERE (m.id=_source_id OR m.challenge_id=_source_id) AND m.club_id=_club_id ORDER BY (m.id=_source_id) DESC LIMIT 1;
    IF NOT FOUND OR r.confirmed IS NOT TRUE OR coalesce(r.disputed,false) OR r.winner_member_id IS NULL THEN RETURN NULL; END IF;
    IF public._rating_result_is_forfeit(r.id) THEN RETURN NULL; END IF;
    IF _member_id=r.player_a_member_id THEN side_a:=true;
    ELSIF _member_id=r.player_b_member_id THEN side_a:=false;
    ELSE RETURN NULL; END IF;
    winner_a:=r.winner_member_id=r.player_a_member_id;
    IF r.winner_member_id NOT IN (r.player_a_member_id,r.player_b_member_id) THEN RETURN NULL; END IF;
    games:=public._rating_games_from_score(coalesce(nullif(r.game_scores,''),r.score)); played:=r.match_date;
  ELSE RETURN NULL; END IF;
  IF played IS NULL OR played < DATE '2026-12-02' OR games IS NULL OR games[1] IS NULL OR games[2] IS NULL OR greatest(games[1],games[2])<>3 OR least(games[1],games[2]) NOT BETWEEN 0 AND 2 OR (games[1]>games[2]) IS DISTINCT FROM winner_a OR (side_a=winner_a) IS DISTINCT FROM _won THEN RETURN NULL; END IF;
  RETURN games;
END $$;
CREATE OR REPLACE FUNCTION public._ladder_rating_change(_club_id uuid, _member_id uuid, _opp_rating numeric, _won boolean, _source text, _source_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE lc record; old_rating numeric; new_rating numeric; delta numeric; games integer[]; source_on boolean; canonical_id uuid;
BEGIN
  SELECT * INTO lc FROM public.ladder_configs WHERE club_id=_club_id;
  IF NOT FOUND OR lc.rating_enabled IS NOT TRUE THEN RETURN; END IF;
  source_on:=CASE WHEN _source='challenge' THEN lc.rating_from_challenges WHEN _source='tournament' THEN lc.rating_from_tournament_singles WHEN _source='tournament_doubles' THEN lc.rating_from_tournament_doubles WHEN _source IN ('league','club_league','system_league') THEN lc.rating_from_league_singles ELSE false END;
  IF source_on IS NOT TRUE THEN RETURN; END IF;
  games:=public._rating_saved_games(_club_id,_member_id,_won,_source,_source_id);
  IF games IS NULL THEN RETURN; END IF;
  canonical_id:=_source_id;
  IF _source='challenge' THEN SELECT id INTO canonical_id FROM public.matches WHERE (id=_source_id OR challenge_id=_source_id) AND club_id=_club_id ORDER BY (id=_source_id) DESC LIMIT 1; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(_member_id::text,0));
  IF EXISTS(SELECT 1 FROM public.club_member_rating_history WHERE club_member_id=_member_id AND (source_id=canonical_id OR source_id=_source_id)) THEN RETURN; END IF;
  old_rating:=public._ladder_rating_of(_club_id,_member_id);
  delta:=public._rating_score_based_delta(old_rating,_opp_rating,_won,least(games[1],games[2]));
  IF delta IS NULL THEN RETURN; END IF;
  new_rating:=round(old_rating+delta,2);
  INSERT INTO public.club_member_ratings(club_member_id,club_id,rating,rated_results,updated_at,rating_exact) VALUES(_member_id,_club_id,new_rating,1,now(),new_rating) ON CONFLICT(club_member_id) DO UPDATE SET rating=EXCLUDED.rating,rating_exact=EXCLUDED.rating_exact,rated_results=club_member_ratings.rated_results+1,updated_at=now();
  INSERT INTO public.club_member_rating_history(club_id,club_member_id,old_rating,new_rating,source,source_id,model_version,old_rating_exact,new_rating_exact) VALUES(_club_id,_member_id,old_rating,new_rating,_source,canonical_id,'score-based-1.0',old_rating,new_rating);
END $$;
REVOKE ALL ON FUNCTION public._rating_games_from_score(text),public._rating_score_based_delta(numeric,numeric,boolean,integer),public._rating_saved_games(uuid,uuid,boolean,text,uuid),public._ladder_rating_change(uuid,uuid,numeric,boolean,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._rating_games_from_score(text),public._rating_score_based_delta(numeric,numeric,boolean,integer),public._rating_saved_games(uuid,uuid,boolean,text,uuid),public._ladder_rating_change(uuid,uuid,numeric,boolean,text,uuid) TO service_role;
COMMENT ON FUNCTION public._ladder_rating_change(uuid,uuid,numeric,boolean,text,uuid) IS 'score-based-1.0: owner approved 2 Dec 2026; prospective saved 3-0/3-1/3-2 results only, category gates retained, no backfill.';
CREATE OR REPLACE FUNCTION public.ladder_rating_after_result(_club_id uuid, _winner uuid, _loser uuid, _source text, _source_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE lc RECORD; v_ok boolean; rw numeric; rl numeric;
BEGIN
  IF _club_id IS NULL OR _winner IS NULL OR _loser IS NULL OR _winner = _loser THEN RETURN; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(_club_id::text,1));
  SELECT * INTO lc FROM public.ladder_configs WHERE club_id = _club_id;
  IF NOT FOUND THEN RETURN; END IF;
  BEGIN
    IF _source_id IS NOT NULL AND public._rating_result_is_forfeit(_source_id) THEN RETURN; END IF;
    IF lc.rating_enabled THEN
      v_ok := CASE WHEN _source = 'challenge' THEN lc.rating_from_challenges WHEN _source = 'tournament' THEN lc.rating_from_tournament_singles WHEN _source IN ('league','club_league','system_league') THEN lc.rating_from_league_singles ELSE false END;
      IF v_ok THEN
        rw := public._ladder_rating_of(_club_id, _winner); rl := public._ladder_rating_of(_club_id, _loser);
        PERFORM public._ladder_rating_change(_club_id, _winner, rl, true, _source, _source_id);
        PERFORM public._ladder_rating_change(_club_id, _loser, rw, false, _source, _source_id);
      END IF;
    END IF;
    PERFORM public._ladder_unranked_check(_club_id, _winner, _source); PERFORM public._ladder_unranked_check(_club_id, _loser, _source);
  EXCEPTION WHEN OTHERS THEN RAISE WARNING 'ladder_rating_after_result skipped: %', SQLERRM; END;
END $$;
CREATE OR REPLACE FUNCTION public.rating_for_champ_doubles()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_club uuid; lc RECORD; wa uuid; wb uuid; la uuid; lb uuid; rw numeric; rl numeric;
BEGIN
  IF NEW.winner_member_id IS NULL OR COALESCE(NEW.is_bye,false) OR (NEW.partner_a_member_id IS NULL AND NEW.partner_b_member_id IS NULL) OR lower(COALESCE(NEW.status,'')) NOT IN ('completed','confirmed','finished') THEN RETURN NEW; END IF;
  SELECT club_id INTO v_club FROM public.tournaments WHERE id = NEW.champ_id;
  PERFORM pg_advisory_xact_lock(hashtextextended(v_club::text,1));
  SELECT * INTO lc FROM public.ladder_configs WHERE club_id = v_club;
  IF NOT FOUND OR NOT lc.rating_enabled OR NOT lc.rating_from_tournament_doubles THEN RETURN NEW; END IF;
  BEGIN
    IF NEW.winner_member_id = NEW.player_a_member_id THEN wa := NEW.player_a_member_id; wb := NEW.partner_a_member_id; la := NEW.player_b_member_id; lb := NEW.partner_b_member_id;
    ELSE wa := NEW.player_b_member_id; wb := NEW.partner_b_member_id; la := NEW.player_a_member_id; lb := NEW.partner_a_member_id; END IF;
    rw := (SELECT avg(public._ladder_rating_of(v_club, x)) FROM unnest(ARRAY[wa,wb]) x WHERE x IS NOT NULL);
    rl := (SELECT avg(public._ladder_rating_of(v_club, x)) FROM unnest(ARRAY[la,lb]) x WHERE x IS NOT NULL);
    IF wa IS NOT NULL THEN PERFORM public._ladder_rating_change(v_club, wa, rl, true, 'tournament_doubles', NEW.id); END IF;
    IF wb IS NOT NULL THEN PERFORM public._ladder_rating_change(v_club, wb, rl, true, 'tournament_doubles', NEW.id); END IF;
    IF la IS NOT NULL THEN PERFORM public._ladder_rating_change(v_club, la, rw, false, 'tournament_doubles', NEW.id); END IF;
    IF lb IS NOT NULL THEN PERFORM public._ladder_rating_change(v_club, lb, rw, false, 'tournament_doubles', NEW.id); END IF;
  EXCEPTION WHEN OTHERS THEN RAISE WARNING 'rating_for_champ_doubles skipped: %', SQLERRM; END;
  RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION public.rating_for_saved_challenge()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE loser uuid;
BEGIN
  IF NEW.confirmed IS NOT TRUE OR coalesce(NEW.disputed,false) OR NEW.winner_member_id IS NULL OR (NEW.challenge_id IS NULL AND NEW.source_type IS DISTINCT FROM 'ladder') THEN RETURN NEW; END IF;
  IF TG_OP='UPDATE' AND OLD.confirmed IS TRUE THEN RETURN NEW; END IF;
  IF NEW.winner_member_id=NEW.player_a_member_id THEN loser:=NEW.player_b_member_id;
  ELSIF NEW.winner_member_id=NEW.player_b_member_id THEN loser:=NEW.player_a_member_id; ELSE RETURN NEW; END IF;
  IF (SELECT count(*) FROM public.club_members WHERE club_id=NEW.club_id AND id IN (NEW.winner_member_id,loser))<>2 THEN RETURN NEW; END IF;
  PERFORM public.ladder_rating_after_result(NEW.club_id,NEW.winner_member_id,loser,'challenge',NEW.id);
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.rating_for_saved_challenge() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rating_for_saved_challenge() TO service_role;
CREATE TRIGGER zz_rating_saved_challenge AFTER INSERT OR UPDATE OF confirmed ON public.matches FOR EACH ROW EXECUTE FUNCTION public.rating_for_saved_challenge();