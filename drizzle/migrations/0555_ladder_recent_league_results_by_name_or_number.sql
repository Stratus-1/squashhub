CREATE OR REPLACE FUNCTION public._club_recent_competition_activity(_club_id uuid, _as_of date DEFAULT ((now() AT TIME ZONE 'Africa/Johannesburg'::text))::date)
 RETURNS TABLE(club_member_id uuid, results integer, last_played date)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 WITH m AS (SELECT id, lower(btrim(coalesce(name,''))) nm FROM public.club_members WHERE club_id = _club_id AND role <> 'visitor' AND status <> 'resigned'),
 codes AS (
  SELECT DISTINCT a.club_member_id mid, regexp_replace(upper(a.league_association_number),'[^A-Z0-9]','','g') code
  FROM public.member_association_affiliations a JOIN m ON m.id=a.club_member_id
  WHERE nullif(a.league_association_number,'') IS NOT NULL
  UNION
  SELECT DISTINCT a.club_member_id, regexp_replace(upper(a.league_association_number),'[^A-Z0-9]','','g')
  FROM public.member_league_registrations a JOIN m ON m.id=a.club_member_id
  WHERE nullif(a.league_association_number,'') IS NOT NULL
 ), unique_codes AS (SELECT code FROM codes WHERE code <> '' GROUP BY code HAVING count(DISTINCT mid)=1),
 -- Unlinked league results identify a member only by a league number or a name held by exactly one member of this club.
 ident AS (
  SELECT 'code:'||c.code k, c.mid FROM codes c JOIN unique_codes u ON u.code=c.code
  UNION
  SELECT 'name:'||m.nm, (array_agg(m.id))[1] FROM m WHERE m.nm <> '' GROUP BY m.nm HAVING count(*)=1
 ),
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
  SELECT i.mid, f.fixture_date, 'league:'||r.id::text
  FROM public.league_match_results r JOIN public.platform_league_fixtures f ON f.id=r.fixture_id
  CROSS JOIN LATERAL (VALUES
    (r.home_player_member_id, r.home_player_code, r.home_player_name, f.home_team_id),
    (r.away_player_member_id, r.away_player_code, r.away_player_name, f.away_team_id),
    (r.home_player2_member_id, r.home_player2_code, r.home_player2_name, f.home_team_id),
    (r.away_player2_member_id, r.away_player2_code, r.away_player2_name, f.away_team_id)) x(mid, code, name, team)
  JOIN public.leagues t ON t.id=x.team AND t.club_id=_club_id
  JOIN ident i ON i.k IN ('code:'||regexp_replace(upper(coalesce(x.code,'')),'[^A-Z0-9]','','g'), 'name:'||lower(btrim(coalesce(x.name,''))))
  WHERE x.mid IS NULL AND r.winner IS NOT NULL AND NOT coalesce(r.is_forfeit,false)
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
$function$;

CREATE OR REPLACE FUNCTION public._member_recent_competition_count(_member_id uuid, _as_of date DEFAULT ((now() AT TIME ZONE 'Africa/Johannesburg'::text))::date)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 SELECT coalesce((
   SELECT a.results FROM public.club_members cm
   CROSS JOIN LATERAL public._club_recent_competition_activity(cm.club_id, _as_of) a
   WHERE cm.id=_member_id AND a.club_member_id=_member_id
 ), 0);
$function$;