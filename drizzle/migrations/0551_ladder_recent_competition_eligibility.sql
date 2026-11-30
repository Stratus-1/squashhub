CREATE OR REPLACE FUNCTION public._club_recent_competition_activity(_club_id uuid, _as_of date DEFAULT (now() AT TIME ZONE 'Africa/Johannesburg')::date)
RETURNS TABLE(club_member_id uuid, results integer, last_played date)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
 WITH m AS (SELECT id FROM public.club_members WHERE club_id = _club_id AND role <> 'visitor' AND status <> 'resigned'),
 codes AS (
  SELECT DISTINCT a.club_member_id mid, regexp_replace(upper(a.league_association_number),'[^A-Z0-9]','','g') code
  FROM public.member_association_affiliations a JOIN m ON m.id=a.club_member_id
  WHERE nullif(a.league_association_number,'') IS NOT NULL
  UNION
  SELECT DISTINCT a.club_member_id, regexp_replace(upper(a.league_association_number),'[^A-Z0-9]','','g')
  FROM public.member_league_registrations a JOIN m ON m.id=a.club_member_id
  WHERE nullif(a.league_association_number,'') IS NOT NULL
 ), unique_codes AS (SELECT code FROM codes WHERE code <> '' GROUP BY code HAVING count(DISTINCT mid)=1),
 evidence AS (
  SELECT x.mid, c.scheduled_date played, 'tournament:'||c.id::text event_key
  FROM public.club_champs_matches c
  CROSS JOIN LATERAL (VALUES(c.player_a_member_id),(c.player_b_member_id),(c.partner_a_member_id),(c.partner_b_member_id)) x(mid)
  JOIN m ON m.id=x.mid
  WHERE c.winner_member_id IS NOT NULL AND lower(coalesce(c.status,'')) IN ('completed','confirmed','finished')
    AND NOT coalesce(c.is_bye,false) AND c.forfeit_member_id IS NULL
    AND c.scheduled_date BETWEEN (_as_of - interval '12 months')::date AND _as_of
  UNION
  SELECT x.mid, f.fixture_date, 'league:'||r.id::text
  FROM public.league_match_results r JOIN public.platform_league_fixtures f ON f.id=r.fixture_id
  CROSS JOIN LATERAL (VALUES(r.home_player_member_id),(r.away_player_member_id),(r.home_player2_member_id),(r.away_player2_member_id)) x(mid)
  JOIN m ON m.id=x.mid
  WHERE r.winner IS NOT NULL AND NOT coalesce(r.is_forfeit,false)
    AND f.fixture_date BETWEEN (_as_of - interval '12 months')::date AND _as_of
  UNION
  SELECT c.mid, h.fixture_date, 'nsa:'||h.id::text
  FROM codes c JOIN unique_codes u ON u.code=c.code
  JOIN public.nsa_rubber_history h ON regexp_replace(upper(h.player_code),'[^A-Z0-9]','','g')=c.code
  WHERE h.won IS NOT NULL AND coalesce(h.games_for,0)+coalesce(h.games_against,0)>0
    AND h.fixture_date BETWEEN (_as_of - interval '12 months')::date AND _as_of
  UNION
  SELECT x.mid, mt.match_date, 'match:'||mt.id::text
  FROM public.matches mt
  CROSS JOIN LATERAL (VALUES(mt.player_a_member_id),(mt.player_b_member_id)) x(mid) JOIN m ON m.id=x.mid
  WHERE mt.confirmed IS TRUE AND NOT coalesce(mt.disputed,false)
    AND lower(coalesce(mt.source_type,'')) IN ('league','club_league','system_league','tournament','tournament_doubles')
    AND mt.match_date BETWEEN (_as_of - interval '12 months')::date AND _as_of
 )
 SELECT m.id, count(e.event_key)::int, max(e.played)
 FROM m LEFT JOIN evidence e ON e.mid=m.id GROUP BY m.id;
$$;
REVOKE ALL ON FUNCTION public._club_recent_competition_activity(uuid,date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._club_recent_competition_activity(uuid,date) TO service_role;

CREATE OR REPLACE FUNCTION public.club_recent_competition_activity(_club_id uuid)
RETURNS TABLE(club_member_id uuid, results integer, last_played date)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT (public.is_club_member(auth.uid(),_club_id) OR public.is_club_admin(auth.uid(),_club_id) OR public.has_role(auth.uid(),'admin')) THEN
  RAISE EXCEPTION 'You do not have access to this club ladder';
 END IF;
 RETURN QUERY SELECT * FROM public._club_recent_competition_activity(_club_id);
END $$;
REVOKE ALL ON FUNCTION public.club_recent_competition_activity(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.club_recent_competition_activity(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.guard_active_competition_ladder()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.ladder_configs WHERE club_id=NEW.club_id AND active_only) OR NEW.role='visitor' THEN RETURN NEW; END IF;
 SELECT a.results INTO n FROM public._club_recent_competition_activity(NEW.club_id) a WHERE a.club_member_id=NEW.id;
 IF coalesce(n,0)=0 THEN NEW.ladder_position:=NULL; NEW.ranking_points:=0; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_active_competition_ladder() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER zz_guard_active_competition_ladder BEFORE INSERT OR UPDATE OF ladder_position, ranking_points ON public.club_members FOR EACH ROW EXECUTE FUNCTION public.guard_active_competition_ladder();

CREATE OR REPLACE FUNCTION public.club_member_activity(_club_id uuid)
RETURNS TABLE(club_member_id uuid, results integer, has_external boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF auth.uid() IS NOT NULL AND NOT (public.is_club_member(auth.uid(),_club_id) OR public.is_club_admin(auth.uid(),_club_id) OR public.has_role(auth.uid(),'admin')) THEN
  RAISE EXCEPTION 'You do not have access to this club ladder';
 END IF;
 IF EXISTS(SELECT 1 FROM public.ladder_configs WHERE club_id=_club_id AND active_only) THEN
  RETURN QUERY SELECT a.club_member_id,a.results,false FROM public._club_recent_competition_activity(_club_id) a;
 ELSE
  RETURN QUERY
  WITH m AS (SELECT id FROM public.club_members WHERE club_id=_club_id), r AS (
   SELECT x.mid FROM public.club_champs_matches cm CROSS JOIN LATERAL(VALUES(cm.player_a_member_id),(cm.player_b_member_id),(cm.partner_a_member_id),(cm.partner_b_member_id)) x(mid)
   WHERE cm.winner_member_id IS NOT NULL AND NOT coalesce(cm.is_bye,false) AND lower(coalesce(cm.status,'')) IN ('completed','confirmed','finished') AND x.mid IN(SELECT id FROM m)
   UNION ALL SELECT x.mid FROM public.league_match_results lr CROSS JOIN LATERAL(VALUES(lr.home_player_member_id),(lr.away_player_member_id),(lr.home_player2_member_id),(lr.away_player2_member_id)) x(mid) WHERE lr.winner IS NOT NULL AND x.mid IN(SELECT id FROM m)
   UNION ALL SELECT x.mid FROM public.matches mt CROSS JOIN LATERAL(VALUES(mt.player_a_member_id),(mt.player_b_member_id)) x(mid) WHERE mt.confirmed IS TRUE AND x.mid IN(SELECT id FROM m)
  ) SELECT m.id,(SELECT count(*)::int FROM r WHERE r.mid=m.id),EXISTS(SELECT 1 FROM public.sportyhq_profiles sp WHERE sp.club_member_id=m.id AND coalesce(sp.matches_all_time,0)>0) FROM m;
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.club_member_activity(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.club_member_activity(uuid) TO authenticated, service_role;