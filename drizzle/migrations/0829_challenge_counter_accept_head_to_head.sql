-- Ladder challenges and head-to-head (30 Dec 2026).
-- 1. A challenger may accept the other time the challenged player suggested (counter_date set).
--    Everything else about who may accept, decline or complete is unchanged.
-- 2. Head-to-head: opponents are text (a login id, or a league opponent's name), so they are
--    compared and returned as text. Same grants as before.
CREATE OR REPLACE FUNCTION public.validate_challenge_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  uid uuid;
  match_confirmed boolean;
  is_opponent boolean;
  is_challenger boolean;
BEGIN
  uid := auth.uid();

  -- Determine participant identity using member_id when user_id is null
  is_opponent := (uid IS NOT NULL AND uid = OLD.opponent_id);
  IF NOT is_opponent AND OLD.opponent_member_id IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.club_members WHERE id = OLD.opponent_member_id AND user_id = uid
    ) INTO is_opponent;
  END IF;

  is_challenger := (uid IS NOT NULL AND uid = OLD.challenger_id);
  IF NOT is_challenger AND OLD.challenger_member_id IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.club_members WHERE id = OLD.challenger_member_id AND user_id = uid
    ) INTO is_challenger;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    -- pending -> accepted: the challenged player, or the challenger once the
    -- challenged player has suggested another time (a saved counter_date).
    IF OLD.status = 'pending' AND NEW.status = 'accepted' THEN
      IF NOT is_opponent AND NOT (is_challenger AND OLD.counter_date IS NOT NULL) THEN
        RAISE EXCEPTION 'Only the challenged player can accept this challenge';
      END IF;
      RETURN NEW;
    END IF;

    -- pending -> declined (opponent declines OR challenger withdraws)
    IF OLD.status = 'pending' AND NEW.status = 'declined' THEN
      IF NOT is_opponent AND NOT is_challenger THEN
        RAISE EXCEPTION 'Only participants can decline or withdraw this challenge';
      END IF;
      RETURN NEW;
    END IF;

    -- accepted -> completed (only after confirmed match exists)
    IF OLD.status = 'accepted' AND NEW.status = 'completed' THEN
      SELECT EXISTS (
        SELECT 1 FROM public.matches
        WHERE challenge_id = OLD.id AND confirmed = true
      ) INTO match_confirmed;

      IF NOT match_confirmed THEN
        RAISE EXCEPTION 'Cannot complete a challenge without a confirmed match';
      END IF;
      RETURN NEW;
    END IF;

    RAISE EXCEPTION 'Invalid challenge status transition: % -> %', OLD.status, NEW.status;
  END IF;

  RETURN NEW;
END;
$function$;

-- The result type changes (opponent_id uuid -> text), which needs a fresh function.
DROP FUNCTION IF EXISTS public.get_head_to_head_by_member(uuid, integer);
CREATE FUNCTION public.get_head_to_head_by_member(target_member_id uuid, limit_count integer DEFAULT 20)
 RETURNS TABLE(opponent_id text, opponent_name text, matches integer, wins integer, losses integer, win_rate integer, last_match_date date, avg_duration_min integer, sets_for integer, sets_against integer, points_for integer, points_against integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  uid uuid;
BEGIN
  uid := auth.uid();
  IF uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  RETURN QUERY
  WITH r AS (SELECT * FROM public._match_rollups_for_member(target_member_id)),
  agg AS (
    SELECT r.opponent_id,
      count(*)::int AS matches,
      count(*) FILTER (WHERE r.is_win)::int AS wins,
      count(*) FILTER (WHERE NOT r.is_win)::int AS losses,
      CASE WHEN count(*) > 0 THEN round((count(*) FILTER (WHERE r.is_win)::numeric / count(*)::numeric) * 100)::int ELSE 0 END AS win_rate,
      max(r.match_date) AS last_match_date,
      CASE WHEN count(r.duration_s) > 0 THEN round(avg(r.duration_s)::numeric / 60)::int ELSE NULL END AS avg_duration_min,
      COALESCE(sum(r.sets_for), 0)::int AS sets_for,
      COALESCE(sum(r.sets_against), 0)::int AS sets_against,
      COALESCE(sum(r.points_for), 0)::int AS points_for,
      COALESCE(sum(r.points_against), 0)::int AS points_against
    FROM r GROUP BY r.opponent_id
  )
  SELECT a.opponent_id,
    -- A league opponent has no login: the id is then the name itself.
    COALESCE(p.name, CASE WHEN a.opponent_id ~* '^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$' THEN NULL ELSE NULLIF(btrim(a.opponent_id), '') END, 'Unknown') AS opponent_name,
    a.matches, a.wins, a.losses, a.win_rate, a.last_match_date,
    a.avg_duration_min, a.sets_for, a.sets_against, a.points_for, a.points_against
  FROM agg a LEFT JOIN public.profiles p ON p.id::text = a.opponent_id
  ORDER BY a.matches DESC, a.last_match_date DESC
  LIMIT GREATEST(1, limit_count);
END;
$function$;
REVOKE ALL ON FUNCTION public.get_head_to_head_by_member(uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_head_to_head_by_member(uuid, integer) TO anon, authenticated, service_role;
