ALTER TABLE public.club_members ADD COLUMN IF NOT EXISTS league_interest_response_season integer;
COMMENT ON COLUMN public.club_members.league_interest_response_season IS 'League season for which the member explicitly answered Yes or No to the league-interest question. Interest itself remains in league_interest_season; NULL means unanswered.';

CREATE OR REPLACE FUNCTION public.member_league_status(_club_member_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  cm record;
  cur int := public.league_current_season();
  target int := public.league_interest_target_season();
  season int;
  teams jsonb;
  eligible boolean;
  responded boolean;
BEGIN
  SELECT id, club_id, user_id, role, status, is_non_playing, is_pending_approval,
         league_interest_season, league_interest_response_season INTO cm
  FROM public.club_members WHERE id = _club_member_id;
  IF cm.id IS NULL THEN RETURN NULL; END IF;
  IF NOT (coalesce(cm.user_id = auth.uid(), false) OR public._league_can_manage(cm.club_id)) THEN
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

  eligible := cm.status = 'active'
    AND cm.role NOT IN ('visitor', 'staff')
    AND NOT coalesce(cm.is_non_playing, false)
    AND NOT coalesce(cm.is_pending_approval, false);
  responded := cm.league_interest_response_season = target;

  RETURN jsonb_build_object(
    'active', jsonb_array_length(teams) > 0,
    'season', season,
    'teams', teams,
    'interest_season', target,
    'interested', coalesce(cm.league_interest_season, 0) >= target,
    'interest_response_season', cm.league_interest_response_season,
    'interest_confirmation_due', eligible AND NOT responded
      AND (now() AT TIME ZONE 'Africa/Johannesburg')::date >= make_date(target, 1, 1)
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
  IF cm.id IS NULL OR NOT (coalesce(cm.user_id = auth.uid(), false) OR public._league_can_manage(cm.club_id)) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  UPDATE public.club_members
     SET league_interest_season = CASE WHEN _interested THEN target ELSE NULL END,
         league_interest_response_season = target
   WHERE id = cm.id;
  RETURN CASE WHEN _interested THEN target ELSE NULL END;
END $$;
REVOKE EXECUTE ON FUNCTION public.set_league_interest(uuid, boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.set_league_interest(uuid, boolean) TO authenticated, service_role;