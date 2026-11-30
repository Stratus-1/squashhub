CREATE INDEX IF NOT EXISTS nsa_rubber_history_normalised_player_date_idx ON public.nsa_rubber_history ((regexp_replace(upper(player_code),'[^A-Z0-9]','','g')),fixture_date DESC);
CREATE OR REPLACE FUNCTION public._member_recent_competition_count(_member_id uuid, _as_of date DEFAULT (now() AT TIME ZONE 'Africa/Johannesburg')::date)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 WITH m AS (SELECT id,club_id FROM public.club_members WHERE id=_member_id AND role<>'visitor' AND status<>'resigned'),
 all_codes AS (
  SELECT a.club_member_id mid,regexp_replace(upper(a.league_association_number),'[^A-Z0-9]','','g') code
  FROM public.member_association_affiliations a JOIN public.club_members cm ON cm.id=a.club_member_id JOIN m ON cm.club_id=m.club_id
  WHERE nullif(a.league_association_number,'') IS NOT NULL
  UNION
  SELECT a.club_member_id,regexp_replace(upper(a.league_association_number),'[^A-Z0-9]','','g')
  FROM public.member_league_registrations a JOIN public.club_members cm ON cm.id=a.club_member_id JOIN m ON cm.club_id=m.club_id
  WHERE nullif(a.league_association_number,'') IS NOT NULL
 ), codes AS (SELECT code FROM all_codes WHERE code<>'' GROUP BY code HAVING count(DISTINCT mid)=1 AND bool_or(mid=_member_id)),
 evidence AS (
  SELECT 'tournament:'||c.id::text event_key FROM public.club_champs_matches c
  WHERE EXISTS(SELECT 1 FROM m) AND _member_id IN(c.player_a_member_id,c.player_b_member_id,c.partner_a_member_id,c.partner_b_member_id)
  AND c.winner_member_id IS NOT NULL AND lower(coalesce(c.status,'')) IN('completed','confirmed','finished')
  AND NOT coalesce(c.is_bye,false) AND c.forfeit_member_id IS NULL AND c.scheduled_date BETWEEN (_as_of-interval '12 months')::date AND _as_of
  UNION SELECT 'league:'||r.id::text FROM public.league_match_results r JOIN public.platform_league_fixtures f ON f.id=r.fixture_id
  WHERE EXISTS(SELECT 1 FROM m) AND _member_id IN(r.home_player_member_id,r.away_player_member_id,r.home_player2_member_id,r.away_player2_member_id)
  AND r.winner IS NOT NULL AND NOT coalesce(r.is_forfeit,false) AND f.fixture_date BETWEEN (_as_of-interval '12 months')::date AND _as_of
  UNION SELECT 'nsa:'||h.id::text FROM codes c JOIN public.nsa_rubber_history h ON regexp_replace(upper(h.player_code),'[^A-Z0-9]','','g')=c.code
  WHERE h.won IS NOT NULL AND coalesce(h.games_for,0)+coalesce(h.games_against,0)>0 AND h.fixture_date BETWEEN (_as_of-interval '12 months')::date AND _as_of
  UNION SELECT 'match:'||mt.id::text FROM public.matches mt
  WHERE EXISTS(SELECT 1 FROM m) AND _member_id IN(mt.player_a_member_id,mt.player_b_member_id)
  AND mt.confirmed IS TRUE AND NOT coalesce(mt.disputed,false) AND lower(coalesce(mt.source_type,'')) IN('league','club_league','system_league','tournament','tournament_doubles')
  AND mt.match_date BETWEEN (_as_of-interval '12 months')::date AND _as_of
 ) SELECT count(*)::integer FROM evidence;
$$;
REVOKE ALL ON FUNCTION public._member_recent_competition_count(uuid,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._member_recent_competition_count(uuid,date) TO service_role;
CREATE OR REPLACE FUNCTION public.guard_active_competition_ladder()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.ladder_configs WHERE club_id=NEW.club_id AND active_only) OR NEW.role='visitor' THEN RETURN NEW; END IF;
 IF public._member_recent_competition_count(NEW.id)=0 THEN NEW.ladder_position:=NULL; NEW.ranking_points:=0; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_active_competition_ladder() FROM PUBLIC,anon,authenticated;