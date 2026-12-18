ALTER TABLE public.club_members ADD COLUMN IF NOT EXISTS league_interest_season integer;
COMMENT ON COLUMN public.club_members.league_interest_season IS 'Season the member said he would like to play league in (interest only; active league player = placed in a team or reserves).';

CREATE OR REPLACE FUNCTION public.league_current_season()
RETURNS integer LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT extract(year FROM (now() AT TIME ZONE 'Africa/Johannesburg'))::int
$$;

-- Season a member's interest applies to: from October the coming year.
CREATE OR REPLACE FUNCTION public.league_interest_target_season()
RETURNS integer LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT CASE WHEN extract(month FROM (now() AT TIME ZONE 'Africa/Johannesburg')) >= 10
              THEN public.league_current_season() + 1
              ELSE public.league_current_season() END
$$;

CREATE OR REPLACE FUNCTION public._league_can_manage(_club_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND (
    public.is_club_admin(auth.uid(), _club_id)
    OR public.has_club_permission(auth.uid(), _club_id, 'leagues')
    OR public.is_platform_admin(auth.uid()))
$$;
REVOKE EXECUTE ON FUNCTION public._league_can_manage(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public._league_can_manage(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.member_league_status(_club_member_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  cm record;
  cur int := public.league_current_season();
  target int := public.league_interest_target_season();
  season int;
  teams jsonb;
BEGIN
  SELECT id, club_id, user_id, league_interest_season INTO cm
  FROM public.club_members WHERE id = _club_member_id;
  IF cm.id IS NULL THEN RETURN NULL; END IF;
  IF NOT (cm.user_id = auth.uid() OR public._league_can_manage(cm.club_id)) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;

  SELECT max(coalesce(l.season_year, cur)) INTO season
  FROM public.member_league_registrations r
  JOIN public.leagues l ON l.id = r.league_id
  WHERE r.club_member_id = cm.id AND l.archived_at IS NULL
    AND coalesce(l.season_year, cur) >= cur;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'league_id', l.id,
           'team', l.name,
           'reserve', coalesce(r.is_reserve, false) OR coalesce(l.is_reserve, false),
           'association', la.name,
           'number', CASE WHEN la.scope = 'internal' THEN NULL
                          ELSE coalesce(nullif(a.league_association_number, ''), nullif(r.league_association_number, '')) END,
           'number_needed', coalesce(la.scope, 'region') <> 'internal'
         ) ORDER BY l.level NULLS LAST, l.name), '[]'::jsonb) INTO teams
  FROM public.member_league_registrations r
  JOIN public.leagues l ON l.id = r.league_id
  LEFT JOIN public.league_associations la ON la.id = l.association_id
  LEFT JOIN public.member_association_affiliations a
         ON a.club_member_id = r.club_member_id AND a.association_id = l.association_id
  WHERE r.club_member_id = cm.id AND l.archived_at IS NULL
    AND coalesce(l.season_year, cur) = season;

  RETURN jsonb_build_object(
    'active', jsonb_array_length(teams) > 0,
    'season', season,
    'teams', teams,
    'interest_season', target,
    'interested', coalesce(cm.league_interest_season, 0) >= target
  );
END $$;
REVOKE EXECUTE ON FUNCTION public.member_league_status(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.member_league_status(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.set_league_interest(_club_member_id uuid, _interested boolean)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  cm record;
  target int := public.league_interest_target_season();
BEGIN
  SELECT id, club_id, user_id INTO cm FROM public.club_members WHERE id = _club_member_id;
  IF cm.id IS NULL OR NOT (cm.user_id = auth.uid() OR public._league_can_manage(cm.club_id)) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  UPDATE public.club_members
     SET league_interest_season = CASE WHEN _interested THEN target ELSE NULL END
   WHERE id = cm.id;
  RETURN CASE WHEN _interested THEN target ELSE NULL END;
END $$;
REVOKE EXECUTE ON FUNCTION public.set_league_interest(uuid, boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.set_league_interest(uuid, boolean) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.club_league_differences(_club_id uuid, _season integer DEFAULT NULL, _association_id uuid DEFAULT NULL)
RETURNS TABLE (club_member_id uuid, member_name text, member_number text, issue text, teams text, league_number text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  cur int := public.league_current_season();
  s int := coalesce(_season, public.league_current_season());
BEGIN
  IF NOT public._league_can_manage(_club_id) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  WITH placed AS (
    SELECT r.club_member_id AS mid, l.association_id AS aid, l.name AS team,
           coalesce(la.scope, 'region') <> 'internal' AS needs_number,
           coalesce(nullif(a.league_association_number, ''), nullif(r.league_association_number, '')) AS num
    FROM public.member_league_registrations r
    JOIN public.leagues l ON l.id = r.league_id
    LEFT JOIN public.league_associations la ON la.id = l.association_id
    LEFT JOIN public.member_association_affiliations a
           ON a.club_member_id = r.club_member_id AND a.association_id = l.association_id
    WHERE l.club_id = _club_id AND l.archived_at IS NULL AND coalesce(l.season_year, cur) = s
  ),
  anyteam AS (SELECT DISTINCT mid FROM placed),
  scoped AS (
    SELECT p.mid, string_agg(DISTINCT p.team, ', ' ORDER BY p.team) AS teams,
           bool_or(p.needs_number AND p.num IS NULL) AS missing_number,
           max(p.num) AS num
    FROM placed p
    WHERE _association_id IS NULL OR p.aid = _association_id
    GROUP BY p.mid
  ),
  m AS (
    SELECT cm.id, cm.name, cm.club_member_number, coalesce(cm.plays_league, false) AS ticked,
           cm.enable_league_association_id AS home_assoc
    FROM public.club_members cm
    WHERE cm.club_id = _club_id AND cm.status = 'active' AND cm.role <> 'visitor'
  )
  SELECT m.id, m.name, m.club_member_number::text, 'ticked_no_team'::text, NULL::text, NULL::text
  FROM m
  WHERE m.ticked AND NOT EXISTS (SELECT 1 FROM anyteam t WHERE t.mid = m.id)
    AND (_association_id IS NULL OR m.home_assoc IS NULL OR m.home_assoc = _association_id)
  UNION ALL
  SELECT m.id, m.name, m.club_member_number::text, 'team_not_ticked', sc.teams, sc.num
  FROM m JOIN scoped sc ON sc.mid = m.id WHERE NOT m.ticked
  UNION ALL
  SELECT m.id, m.name, m.club_member_number::text, 'team_no_number', sc.teams, NULL
  FROM m JOIN scoped sc ON sc.mid = m.id WHERE sc.missing_number
  ORDER BY 4, 2;
END $$;
REVOKE EXECUTE ON FUNCTION public.club_league_differences(uuid, integer, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.club_league_differences(uuid, integer, uuid) TO authenticated, service_role;