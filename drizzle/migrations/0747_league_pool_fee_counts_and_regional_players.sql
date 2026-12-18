CREATE OR REPLACE FUNCTION public.club_league_pool(_club_id uuid, _season integer)
RETURNS TABLE (club_member_id uuid, interested boolean, played_last_season boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public._league_can_manage(_club_id) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT cm.id,
         coalesce(cm.league_interest_season, 0) >= _season,
         EXISTS (SELECT 1 FROM public.member_league_registrations r
                 JOIN public.leagues l ON l.id = r.league_id
                 WHERE r.club_member_id = cm.id AND l.club_id = _club_id AND l.season_year = _season - 1)
  FROM public.club_members cm
  WHERE cm.club_id = _club_id AND cm.status = 'active' AND cm.role <> 'visitor';
END $$;
REVOKE EXECUTE ON FUNCTION public.club_league_pool(uuid, integer) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.club_league_pool(uuid, integer) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.club_league_team_lines(_club_id uuid)
RETURNS TABLE (club_member_id uuid, season integer, teams text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE cur int := public.league_current_season();
BEGIN
  IF NOT (public._league_can_manage(_club_id)
          OR public.is_club_admin_or_permitted(auth.uid(), _club_id, 'members')) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  WITH placed AS (
    SELECT r.club_member_id AS mid, coalesce(l.season_year, cur) AS s,
           l.name || CASE WHEN coalesce(r.is_reserve, false) OR coalesce(l.is_reserve, false) THEN ' (reserve)' ELSE '' END AS team
    FROM public.member_league_registrations r
    JOIN public.leagues l ON l.id = r.league_id
    WHERE l.club_id = _club_id AND l.archived_at IS NULL AND coalesce(l.season_year, cur) >= cur
  ), latest AS (SELECT p.mid, max(p.s) AS s FROM placed p GROUP BY p.mid)
  SELECT p.mid, p.s, string_agg(DISTINCT p.team, ', ' ORDER BY p.team)
  FROM placed p JOIN latest t ON t.mid = p.mid AND t.s = p.s
  GROUP BY p.mid, p.s;
END $$;
REVOKE EXECUTE ON FUNCTION public.club_league_team_lines(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.club_league_team_lines(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.club_league_fee_counts(_club_id uuid)
RETURNS TABLE (association_id uuid, season integer, in_teams integer, invoiced integer, unsent integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE cur int := public.league_current_season();
BEGIN
  IF NOT (public._league_can_manage(_club_id)
          OR public.is_club_admin_or_permitted(auth.uid(), _club_id, 'fees')
          OR public.is_club_admin_or_permitted(auth.uid(), _club_id, 'finance')) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  WITH placed AS (
    SELECT DISTINCT la.id AS aid, coalesce(l.season_year, cur) AS s, r.club_member_id AS mid,
           coalesce(nullif(la.abbreviation, ''), la.name) || ' League Fees ' || coalesce(l.season_year, cur) AS label
    FROM public.member_league_registrations r
    JOIN public.leagues l ON l.id = r.league_id
    JOIN public.league_associations la ON la.id = l.association_id AND la.club_id = _club_id
    JOIN public.club_members cm ON cm.id = r.club_member_id AND cm.club_id = _club_id
    WHERE l.club_id = _club_id AND l.archived_at IS NULL AND coalesce(l.season_year, cur) >= cur
  ), inv AS (
    SELECT p.aid, p.s, p.mid,
           bool_or(f.paid OR f.invoice_email_sent_at IS NOT NULL) AS sent
    FROM placed p
    JOIN public.club_member_fee_payments f
      ON f.club_member_id = p.mid AND f.fee_type = 'renewal' AND f.season_year = p.s AND f.fee_label = p.label
    GROUP BY p.aid, p.s, p.mid
  )
  SELECT p.aid, p.s, count(*)::int,
         count(i.mid)::int,
         count(i.mid) FILTER (WHERE NOT i.sent)::int
  FROM placed p LEFT JOIN inv i ON i.aid = p.aid AND i.s = p.s AND i.mid = p.mid
  GROUP BY p.aid, p.s;
END $$;
REVOKE EXECUTE ON FUNCTION public.club_league_fee_counts(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.club_league_fee_counts(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.association_season_players(_tenant_id uuid, _season_year integer)
RETURNS TABLE (club_id uuid, club_name text, team_id uuid, team_name text, level integer,
               member_id uuid, player_name text, league_number text, is_reserve boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_association_admin(auth.uid(), _tenant_id) THEN
    RAISE EXCEPTION 'Not an association admin' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT c.id, c.name, l.id, l.name, l.level, cm.id, coalesce(cm.name, 'Player'),
         coalesce(nullif(a.league_association_number, ''), nullif(r.league_association_number, ''), nullif(r.ssa_number, '')),
         coalesce(r.is_reserve, false) OR coalesce(l.is_reserve, false)
  FROM public.leagues l
  JOIN public.clubs c ON c.id = l.club_id
  JOIN public.association_affiliated_clubs ac
    ON ac.club_id = l.club_id AND ac.association_tenant_id = _tenant_id AND ac.status = 'active'
  LEFT JOIN public.league_associations la ON la.id = l.association_id
  JOIN public.member_league_registrations r ON r.league_id = l.id
  JOIN public.club_members cm ON cm.id = r.club_member_id
  LEFT JOIN public.member_association_affiliations a
         ON a.club_member_id = r.club_member_id AND a.association_id = l.association_id
  WHERE l.archived_at IS NULL
    AND l.season_year IS NOT DISTINCT FROM _season_year
    AND (l.created_by_association_id = _tenant_id OR la.tenant_association_id = _tenant_id)
  ORDER BY c.name, l.level NULLS LAST, l.name, coalesce(r.player_rank, 999), cm.name;
END $$;
REVOKE EXECUTE ON FUNCTION public.association_season_players(uuid, integer) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.association_season_players(uuid, integer) TO authenticated, service_role;