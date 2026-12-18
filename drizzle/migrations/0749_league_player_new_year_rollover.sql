CREATE OR REPLACE FUNCTION public.league_tick_new_year_refresh()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer; prev text := coalesce(current_setting('app.league_tick_mirror', true), '');
BEGIN
  PERFORM set_config('app.league_tick_mirror', '1', true);
  UPDATE public.club_members cm SET plays_league = public._league_member_in_team(cm.id)
  WHERE cm.role <> 'staff'
    AND EXISTS (SELECT 1 FROM public.clubs c WHERE c.id = cm.club_id AND coalesce(c.tenant_type, 'club') <> 'association')
    AND coalesce(cm.plays_league, false) IS DISTINCT FROM public._league_member_in_team(cm.id);
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM set_config('app.league_tick_mirror', prev, true);
  RETURN n;
END $$;
REVOKE EXECUTE ON FUNCTION public.league_tick_new_year_refresh() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.league_tick_new_year_refresh() TO service_role;
COMMENT ON FUNCTION public.league_tick_new_year_refresh() IS 'Refresh the team-derived league-player mark at the Johannesburg new-year boundary; never archive teams or change fees, numbers or league lists.';
SELECT cron.schedule('league-player-new-year-rollover', '0 22 31 12 *', 'SELECT public.league_tick_new_year_refresh();');