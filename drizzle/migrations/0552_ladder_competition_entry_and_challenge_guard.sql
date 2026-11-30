CREATE OR REPLACE FUNCTION public.refresh_recent_competition_ladder()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE mids uuid[]; mid uuid; cid uuid;
BEGIN
 IF TG_TABLE_NAME='club_champs_matches' THEN
  mids:=ARRAY[NEW.player_a_member_id,NEW.player_b_member_id,NEW.partner_a_member_id,NEW.partner_b_member_id];
 ELSIF TG_TABLE_NAME='league_match_results' THEN
  mids:=ARRAY[NEW.home_player_member_id,NEW.away_player_member_id,NEW.home_player2_member_id,NEW.away_player2_member_id];
 ELSE
  mids:=ARRAY[NEW.player_a_member_id,NEW.player_b_member_id];
 END IF;
 FOREACH mid IN ARRAY mids LOOP
  SELECT club_id INTO cid FROM public.club_members WHERE id=mid;
  IF cid IS NOT NULL AND EXISTS(SELECT 1 FROM public.ladder_configs WHERE club_id=cid AND active_only) THEN
   PERFORM public._ladder_unranked_check(cid,mid,'tournament');
  END IF;
 END LOOP;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.refresh_recent_competition_ladder() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER zz_recent_competition_ladder AFTER INSERT OR UPDATE OF status,winner_member_id,scheduled_date ON public.club_champs_matches FOR EACH ROW EXECUTE FUNCTION public.refresh_recent_competition_ladder();
CREATE TRIGGER zz_recent_competition_ladder AFTER INSERT OR UPDATE OF winner,is_forfeit ON public.league_match_results FOR EACH ROW EXECUTE FUNCTION public.refresh_recent_competition_ladder();
CREATE TRIGGER zz_recent_competition_ladder AFTER INSERT OR UPDATE OF confirmed,source_type,match_date ON public.matches FOR EACH ROW EXECUTE FUNCTION public.refresh_recent_competition_ladder();

CREATE OR REPLACE FUNCTION public.guard_recent_competition_challenge()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE mid uuid;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.ladder_configs WHERE club_id=NEW.club_id AND active_only) THEN RETURN NEW; END IF;
 FOREACH mid IN ARRAY ARRAY[NEW.challenger_member_id,NEW.opponent_member_id] LOOP
  IF mid IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public._club_recent_competition_activity(NEW.club_id) a WHERE a.club_member_id=mid AND a.results>0) THEN
   RAISE EXCEPTION 'Ranked ladder play requires a completed league or tournament game in the past 12 months';
  END IF;
 END LOOP;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_recent_competition_challenge() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER zz_recent_competition_challenge BEFORE INSERT ON public.challenges FOR EACH ROW EXECUTE FUNCTION public.guard_recent_competition_challenge();