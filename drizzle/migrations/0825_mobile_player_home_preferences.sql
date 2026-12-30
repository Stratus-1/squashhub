-- Player app: read and save the member Home layout in the EXISTING public.user_menu_preferences row
-- the web uses (src/hooks/use-menu-prefs.ts, menu_key 'member-home', one row per login and club).
-- Additive and repeatable: no table, no policy change, no data change, no web caller changed.
--
-- Scope, reusing the existing checks only:
--   * public.mobile_player_question_scope validates the internal secret (mobile_internal_secret_ok),
--     that p_member_id is an ACTIVE member of p_club_id, and whether club_members.user_id equals the
--     login the Player API verified (p_account_user_id). A failed secret raises 42501.
--   * The row is always (user_id = p_account_user_id, club_id = p_club_id, menu_key = 'member-home'),
--     exactly the web key. The menu key is fixed here and is not an argument, so no other
--     preference (app-sidebar, club-admin, member-dashboard) can be read or written.
--   * View-as (the login is not the member's own): reading returns readOnly with nothing saved,
--     saving is refused by the scope check.
-- The value is display only; it is reduced to the web shape (normalisePrefs in src/lib/menu-order.ts):
-- { groups: { <name>: [strings] }, hidden: [strings] }. Anything else is dropped.

CREATE OR REPLACE FUNCTION public._mobile_home_prefs_normalise(p_raw jsonb)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'groups', COALESCE((
      SELECT jsonb_object_agg(g.key, (
               SELECT COALESCE(jsonb_agg(e.value ORDER BY e.ord), '[]'::jsonb)
                 FROM jsonb_array_elements(g.value) WITH ORDINALITY AS e(value, ord)
                WHERE jsonb_typeof(e.value) = 'string'))
        FROM jsonb_each(CASE WHEN jsonb_typeof(p_raw->'groups') = 'object'
                             THEN p_raw->'groups' ELSE '{}'::jsonb END) AS g
       WHERE jsonb_typeof(g.value) = 'array'), '{}'::jsonb),
    'hidden', COALESCE((
      SELECT jsonb_agg(h.value ORDER BY h.ord)
        FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_raw->'hidden') = 'array'
                                       THEN p_raw->'hidden' ELSE '[]'::jsonb END)
             WITH ORDINALITY AS h(value, ord)
       WHERE jsonb_typeof(h.value) = 'string'), '[]'::jsonb));
$function$;

CREATE OR REPLACE FUNCTION public.mobile_player_home_preferences_get(
  p_sync_secret text,
  p_account_user_id uuid,
  p_club_id uuid,
  p_member_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_scope jsonb;
  v_item jsonb;
  v_updated timestamptz;
  v_saved boolean := false;
BEGIN
  v_scope := public.mobile_player_question_scope(
    p_sync_secret, p_account_user_id, p_club_id, p_member_id, NULL, false);

  IF (v_scope->>'owner')::boolean THEN
    SELECT p.item_order, p.updated_at INTO v_item, v_updated
      FROM public.user_menu_preferences p
     WHERE p.user_id = p_account_user_id
       AND p.club_id = p_club_id
       AND p.menu_key = 'member-home';
    v_saved := FOUND;
  END IF;

  RETURN jsonb_build_object(
    'menuKey', 'member-home',
    'readOnly', NOT (v_scope->>'owner')::boolean,
    'saved', v_saved,
    'preferences', public._mobile_home_prefs_normalise(v_item),
    'updatedAt', v_updated);
END;
$function$;

CREATE OR REPLACE FUNCTION public.mobile_player_home_preferences_set(
  p_sync_secret text,
  p_account_user_id uuid,
  p_club_id uuid,
  p_member_id uuid,
  p_preferences jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_item jsonb;
  v_updated timestamptz;
BEGIN
  -- Write scope: secret, active club/member pair, and the member's own login; raises otherwise.
  PERFORM public.mobile_player_question_scope(
    p_sync_secret, p_account_user_id, p_club_id, p_member_id, NULL, true);

  IF p_preferences IS NULL OR jsonb_typeof(p_preferences) <> 'object' THEN
    RAISE EXCEPTION 'Home preferences must be an object' USING ERRCODE = '22023';
  END IF;
  IF octet_length(p_preferences::text) > 16384 THEN
    RAISE EXCEPTION 'Home preferences are too large' USING ERRCODE = '22023';
  END IF;

  v_item := public._mobile_home_prefs_normalise(p_preferences);

  INSERT INTO public.user_menu_preferences AS p (user_id, club_id, menu_key, item_order, updated_at)
  VALUES (p_account_user_id, p_club_id, 'member-home', v_item, now())
  ON CONFLICT (user_id, club_id, menu_key)
  DO UPDATE SET item_order = EXCLUDED.item_order, updated_at = EXCLUDED.updated_at
  RETURNING p.updated_at INTO v_updated;

  RETURN jsonb_build_object(
    'menuKey', 'member-home',
    'readOnly', false,
    'saved', true,
    'preferences', v_item,
    'updatedAt', v_updated);
END;
$function$;

REVOKE ALL ON FUNCTION public._mobile_home_prefs_normalise(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._mobile_home_prefs_normalise(jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.mobile_player_home_preferences_get(text, uuid, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mobile_player_home_preferences_get(text, uuid, uuid, uuid) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.mobile_player_home_preferences_set(text, uuid, uuid, uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mobile_player_home_preferences_set(text, uuid, uuid, uuid, jsonb) TO anon, authenticated, service_role;