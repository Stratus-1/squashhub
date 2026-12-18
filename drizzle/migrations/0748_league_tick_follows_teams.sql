ALTER TABLE public.club_members ADD COLUMN IF NOT EXISTS plays_league_before_teams boolean;
COMMENT ON COLUMN public.club_members.plays_league_before_teams IS 'Snapshot of plays_league before it started following the teams (18 Dec 2026); only filled for members whose mark changed. Not read by the app.';
COMMENT ON COLUMN public.club_members.plays_league IS 'Mirror only: true exactly when the member is in a team or reserves of a current non-archived season (maintained by triggers; hand writes are replaced). Source of truth: member_league_registrations.';

CREATE OR REPLACE FUNCTION public._league_member_in_team(_member_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.member_league_registrations r
    JOIN public.leagues l ON l.id = r.league_id
    WHERE r.club_member_id = _member_id AND l.archived_at IS NULL
      AND coalesce(l.season_year, public.league_current_season()) >= public.league_current_season())
$$;
REVOKE EXECUTE ON FUNCTION public._league_member_in_team(uuid) FROM public, anon, authenticated;

-- Mirror-driven tick changes never touch the league's own member list.
DO $$
DECLARE d text;
  a text := E'BEGIN\n  IF (TG_OP = ''UPDATE'' AND OLD.plays_league = true AND NEW.plays_league = false) THEN';
BEGIN
  SELECT pg_get_functiondef('public.sync_member_to_platform_leagues()'::regprocedure) INTO d;
  IF position('app.league_tick_mirror' in d) = 0 THEN
    IF position(a in d) = 0 THEN RAISE EXCEPTION 'sync_member_to_platform_leagues has an unexpected body'; END IF;
    d := replace(d, a, E'BEGIN\n  IF coalesce(current_setting(''app.league_tick_mirror'', true), '''') = ''1'' THEN RETURN NEW; END IF;\n  IF (TG_OP = ''UPDATE'' AND OLD.plays_league = true AND NEW.plays_league = false) THEN');
    EXECUTE d;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public._league_tick_sync(_member_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v boolean := public._league_member_in_team(_member_id);
  prev text := coalesce(current_setting('app.league_tick_mirror', true), '');
BEGIN
  PERFORM set_config('app.league_tick_mirror', '1', true);
  UPDATE public.club_members cm SET plays_league = v
   WHERE cm.id = _member_id AND coalesce(cm.plays_league, false) IS DISTINCT FROM v AND cm.role <> 'staff'
     AND EXISTS (SELECT 1 FROM public.clubs c WHERE c.id = cm.club_id AND coalesce(c.tenant_type, 'club') <> 'association');
  PERFORM set_config('app.league_tick_mirror', prev, true);
END $$;
REVOKE EXECUTE ON FUNCTION public._league_tick_sync(uuid) FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.tg_league_tick_on_registration()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN PERFORM public._league_tick_sync(OLD.club_member_id); END IF;
  IF TG_OP <> 'DELETE' AND (TG_OP = 'INSERT' OR NEW.club_member_id IS DISTINCT FROM OLD.club_member_id OR NEW.league_id IS DISTINCT FROM OLD.league_id) THEN
    PERFORM public._league_tick_sync(NEW.club_member_id);
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS trg_league_tick_on_registration ON public.member_league_registrations;
CREATE TRIGGER trg_league_tick_on_registration
  AFTER INSERT OR DELETE OR UPDATE OF club_member_id, league_id ON public.member_league_registrations
  FOR EACH ROW EXECUTE FUNCTION public.tg_league_tick_on_registration();

CREATE OR REPLACE FUNCTION public.tg_league_tick_on_league_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m uuid;
BEGIN
  IF NEW.archived_at IS NOT DISTINCT FROM OLD.archived_at AND NEW.season_year IS NOT DISTINCT FROM OLD.season_year THEN RETURN NULL; END IF;
  FOR m IN SELECT r.club_member_id FROM public.member_league_registrations r WHERE r.league_id = NEW.id LOOP
    PERFORM public._league_tick_sync(m);
  END LOOP;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS trg_league_tick_on_league_change ON public.leagues;
CREATE TRIGGER trg_league_tick_on_league_change
  AFTER UPDATE OF archived_at, season_year ON public.leagues
  FOR EACH ROW EXECUTE FUNCTION public.tg_league_tick_on_league_change();

-- Hand writes to the tick are replaced by what the teams say.
CREATE OR REPLACE FUNCTION public.tg_league_tick_from_teams()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.clubs c WHERE c.id = NEW.club_id AND coalesce(c.tenant_type, 'club') = 'association') THEN
    RETURN NEW;
  END IF;
  NEW.plays_league := CASE WHEN TG_OP = 'INSERT' THEN false ELSE public._league_member_in_team(NEW.id) END;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS league_tick_from_teams ON public.club_members;
CREATE TRIGGER league_tick_from_teams
  BEFORE INSERT OR UPDATE OF plays_league ON public.club_members
  FOR EACH ROW EXECUTE FUNCTION public.tg_league_tick_from_teams();

-- One-time alignment, keeping the earlier mark for every changed member.
DO $$
BEGIN
  PERFORM set_config('app.league_tick_mirror', '1', true);
  UPDATE public.club_members cm
     SET plays_league_before_teams = coalesce(cm.plays_league, false),
         plays_league = public._league_member_in_team(cm.id)
   WHERE cm.role <> 'staff'
     AND coalesce(cm.plays_league, false) IS DISTINCT FROM public._league_member_in_team(cm.id)
     AND EXISTS (SELECT 1 FROM public.clubs c WHERE c.id = cm.club_id AND coalesce(c.tenant_type, 'club') <> 'association');
  PERFORM set_config('app.league_tick_mirror', '', true);
END $$;