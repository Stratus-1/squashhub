-- Free court lights are managed only by people the Chairman gave the "free_lights" permission
-- (himself included), or a platform admin. Being a club admin or office bearer alone is not enough.
CREATE OR REPLACE FUNCTION public._free_lights_can_edit(_club uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT auth.uid() IS NOT NULL AND (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    OR EXISTS (
      SELECT 1
        FROM public.club_members cm
        JOIN public.club_member_permissions cmp ON cmp.club_member_id = cm.id
        LEFT JOIN public.club_permission_roles cpr ON cpr.id = cmp.permission_role_id AND cpr.club_id = cm.club_id
       WHERE cm.club_id = _club AND cm.user_id = auth.uid()
         AND 'free_lights' = ANY (COALESCE(cmp.custom_permissions, '{}') || COALESCE(cpr.permissions, '{}'))))
$$;
REVOKE ALL ON FUNCTION public._free_lights_can_edit(uuid) FROM PUBLIC, anon, authenticated;

-- For the screens: may the signed-in person change free court lights at this club?
CREATE OR REPLACE FUNCTION public.free_lights_can_manage(_club uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT public._free_lights_can_edit(_club)
$$;
REVOKE ALL ON FUNCTION public.free_lights_can_manage(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.free_lights_can_manage(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.free_lights_set_category(_category uuid, _free boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_club uuid; v_old boolean; v_prev text;
BEGIN
  SELECT club_id, free_court_lights INTO v_club, v_old FROM public.member_fee_categories WHERE id = _category FOR UPDATE;
  IF v_club IS NULL THEN RAISE EXCEPTION 'Fee category not found'; END IF;
  IF NOT public._free_lights_can_edit(v_club) THEN RAISE EXCEPTION 'You need the Free court lights permission to change this' USING ERRCODE = '42501'; END IF;
  IF v_old IS NOT DISTINCT FROM COALESCE(_free,false) THEN RETURN v_old; END IF;
  -- The fee table is finance view-only for a Chairman; this one tick is allowed for holders of the permission
  -- and changes no amount. The exemption lasts only for this single statement.
  v_prev := COALESCE(current_setting('app.chairman_self_payment', true), '');
  PERFORM set_config('app.chairman_self_payment', 'on', true);
  UPDATE public.member_fee_categories SET free_court_lights = COALESCE(_free,false) WHERE id = _category;
  PERFORM set_config('app.chairman_self_payment', v_prev, true);
  INSERT INTO public.audit_events (club_id, actor_user_id, entity_type, entity_id, action, before_data, after_data)
  VALUES (v_club, auth.uid(), 'member_fee_category', _category, 'free_lights_category_changed',
          jsonb_build_object('free_court_lights', v_old), jsonb_build_object('free_court_lights', COALESCE(_free,false)));
  RETURN COALESCE(_free,false);
END $$;
REVOKE ALL ON FUNCTION public.free_lights_set_category(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.free_lights_set_category(uuid, boolean) TO authenticated;