-- Stand-ins with the live column shapes (checked 30 Dec 2026): challenges ids are uuid,
-- _match_rollups_for_member.opponent_id is text (a login id, or a league opponent's name).
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
CREATE TABLE public.profiles(id uuid PRIMARY KEY, name text);
CREATE TABLE public.club_members(id uuid PRIMARY KEY, user_id uuid, name text);
CREATE TABLE public.matches(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), challenge_id uuid, confirmed boolean);
CREATE TABLE public.challenges(id uuid PRIMARY KEY, challenger_id uuid, opponent_id uuid, challenger_member_id uuid, opponent_member_id uuid,
  status text NOT NULL DEFAULT 'pending', proposed_date date, proposed_time time, counter_date date, counter_time time);
CREATE FUNCTION public._match_rollups_for_member(target_member_id uuid)
RETURNS TABLE(match_id uuid, opponent_id text, match_date date, created_at timestamptz, is_win boolean, duration_s integer, is_player_a boolean, score text, game_scores text, sets_for integer, sets_against integer, points_for integer, points_against integer)
LANGUAGE sql STABLE AS $$
  SELECT * FROM (VALUES
    (gen_random_uuid(), '00000000-0000-0000-0000-0000000000b2', DATE '2026-12-01', now(), true, 1800, true, '3-1', NULL::text, 3, 1, 50, 40),
    (gen_random_uuid(), '00000000-0000-0000-0000-0000000000b2', DATE '2026-12-10', now(), false, NULL::int, true, '1-3', NULL::text, 1, 3, 30, 45),
    (gen_random_uuid(), 'Piet League', DATE '2026-11-05', now(), true, NULL::int, true, '3-0', NULL::text, 3, 0, 45, 20),
    (gen_random_uuid(), '00000000-0000-0000-0000-0000000000c3', DATE '2026-10-05', now(), true, NULL::int, true, '3-0', NULL::text, 3, 0, 0, 0)
  ) t WHERE target_member_id = '00000000-0000-0000-0000-00000000aa01'
$$;
-- The live functions as they were before the correction.
CREATE FUNCTION public.get_head_to_head_by_member(target_member_id uuid, limit_count integer DEFAULT 20)
 RETURNS TABLE(opponent_id uuid, opponent_name text, matches integer, wins integer, losses integer, win_rate integer, last_match_date date, avg_duration_min integer, sets_for integer, sets_against integer, points_for integer, points_against integer)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE uid uuid;
BEGIN
  uid := auth.uid();
  IF uid IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  RETURN QUERY
  WITH r AS (SELECT * FROM public._match_rollups_for_member(target_member_id)),
  agg AS (
    SELECT r.opponent_id, count(*)::int AS matches, count(*) FILTER (WHERE r.is_win)::int AS wins, count(*) FILTER (WHERE NOT r.is_win)::int AS losses,
      CASE WHEN count(*) > 0 THEN round((count(*) FILTER (WHERE r.is_win)::numeric / count(*)::numeric) * 100)::int ELSE 0 END AS win_rate,
      max(r.match_date) AS last_match_date,
      CASE WHEN count(r.duration_s) > 0 THEN round(avg(r.duration_s)::numeric / 60)::int ELSE NULL END AS avg_duration_min,
      COALESCE(sum(r.sets_for), 0)::int AS sets_for, COALESCE(sum(r.sets_against), 0)::int AS sets_against,
      COALESCE(sum(r.points_for), 0)::int AS points_for, COALESCE(sum(r.points_against), 0)::int AS points_against
    FROM r GROUP BY r.opponent_id
  )
  SELECT a.opponent_id, COALESCE(p.name, 'Unknown') AS opponent_name, a.matches, a.wins, a.losses, a.win_rate, a.last_match_date,
    a.avg_duration_min, a.sets_for, a.sets_against, a.points_for, a.points_against
  FROM agg a LEFT JOIN public.profiles p ON p.id = a.opponent_id
  ORDER BY a.matches DESC, a.last_match_date DESC LIMIT GREATEST(1, limit_count);
END; $function$;
REVOKE ALL ON FUNCTION public.get_head_to_head_by_member(uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_head_to_head_by_member(uuid, integer) TO anon, authenticated, service_role;

CREATE FUNCTION public.validate_challenge_update() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $function$
DECLARE uid uuid; match_confirmed boolean; is_opponent boolean; is_challenger boolean;
BEGIN
  uid := auth.uid();
  is_opponent := (uid IS NOT NULL AND uid = OLD.opponent_id);
  IF NOT is_opponent AND OLD.opponent_member_id IS NOT NULL THEN
    SELECT EXISTS (SELECT 1 FROM public.club_members WHERE id = OLD.opponent_member_id AND user_id = uid) INTO is_opponent;
  END IF;
  is_challenger := (uid IS NOT NULL AND uid = OLD.challenger_id);
  IF NOT is_challenger AND OLD.challenger_member_id IS NOT NULL THEN
    SELECT EXISTS (SELECT 1 FROM public.club_members WHERE id = OLD.challenger_member_id AND user_id = uid) INTO is_challenger;
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF OLD.status = 'pending' AND NEW.status = 'accepted' THEN
      IF NOT is_opponent THEN RAISE EXCEPTION 'Only the challenged player can accept this challenge'; END IF;
      RETURN NEW;
    END IF;
    IF OLD.status = 'pending' AND NEW.status = 'declined' THEN
      IF NOT is_opponent AND NOT is_challenger THEN RAISE EXCEPTION 'Only participants can decline or withdraw this challenge'; END IF;
      RETURN NEW;
    END IF;
    IF OLD.status = 'accepted' AND NEW.status = 'completed' THEN
      SELECT EXISTS (SELECT 1 FROM public.matches WHERE challenge_id = OLD.id AND confirmed = true) INTO match_confirmed;
      IF NOT match_confirmed THEN RAISE EXCEPTION 'Cannot complete a challenge without a confirmed match'; END IF;
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Invalid challenge status transition: % -> %', OLD.status, NEW.status;
  END IF;
  RETURN NEW;
END; $function$;
CREATE TRIGGER validate_challenge_update_trigger BEFORE UPDATE ON public.challenges FOR EACH ROW EXECUTE FUNCTION validate_challenge_update();

INSERT INTO profiles VALUES ('00000000-0000-0000-0000-0000000000a1','Anna Challenger'),('00000000-0000-0000-0000-0000000000b2','Ben Challenged');
INSERT INTO club_members VALUES ('00000000-0000-0000-0000-00000000aa01','00000000-0000-0000-0000-0000000000a1','Anna Challenger'),
  ('00000000-0000-0000-0000-00000000bb02','00000000-0000-0000-0000-0000000000b2','Ben Challenged'),
  ('00000000-0000-0000-0000-00000000cc03','00000000-0000-0000-0000-0000000000c3','Cara Outsider');
