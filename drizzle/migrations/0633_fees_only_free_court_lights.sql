CREATE OR REPLACE FUNCTION public.member_free_lights(_member uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE((
    SELECT CASE
      WHEN NOT (COALESCE(c.lights_integration_enabled,false) AND COALESCE(c.light_fee_per_hour,0) > 0) THEN false
      WHEN m.free_lights_override IS NOT NULL THEN m.free_lights_override
      ELSE COALESCE(fc.free_court_lights,false)
    END
    FROM public.club_members m
    JOIN public.clubs c ON c.id = m.club_id
    LEFT JOIN public.member_fee_categories fc ON fc.id = m.fee_category_id AND fc.club_id = m.club_id
    WHERE m.id = _member), false)
$function$;

CREATE OR REPLACE FUNCTION public.free_lights_member_status(_member uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE m record; v_cat boolean; v_applies boolean;
BEGIN
  SELECT cm.id, cm.club_id, cm.fee_category_id, cm.free_lights_override,
         c.lights_integration_enabled, c.light_fee_per_hour
    INTO m FROM public.club_members cm JOIN public.clubs c ON c.id = cm.club_id WHERE cm.id = _member;
  IF NOT FOUND THEN RAISE EXCEPTION 'Member not found'; END IF;
  IF NOT (public._free_lights_can_edit(m.club_id) OR public.is_club_admin_or_permitted(auth.uid(), m.club_id, 'members.edit')) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  v_applies := COALESCE(m.lights_integration_enabled,false) AND COALESCE(m.light_fee_per_hour,0) > 0;
  SELECT COALESCE(fc.free_court_lights,false) INTO v_cat FROM public.member_fee_categories fc WHERE fc.id = m.fee_category_id AND fc.club_id = m.club_id;
  RETURN jsonb_build_object(
    'applies', v_applies,
    'effective', public.member_free_lights(_member),
    'override', m.free_lights_override,
    'by_category', COALESCE(v_cat,false),
    'by_office', false,
    'can_edit', public._free_lights_can_edit(m.club_id));
END $function$;

-- The office-bearer tick is retired: the parameter is kept for older callers but no longer saved.
CREATE OR REPLACE FUNCTION public.free_lights_set_club(_club uuid, _office_bearers boolean, _shared_mode text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE o record;
BEGIN
  SELECT free_lights_shared_mode AS sm INTO o FROM public.clubs WHERE id = _club FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Club not found'; END IF;
  IF NOT public._free_lights_can_edit(_club) THEN RAISE EXCEPTION 'Only a club administrator can change free court lights' USING ERRCODE = '42501'; END IF;
  IF _shared_mode IS NOT NULL AND _shared_mode NOT IN ('own_share','whole_game') THEN RAISE EXCEPTION 'Unknown shared game choice'; END IF;
  UPDATE public.clubs SET free_lights_shared_mode = COALESCE(_shared_mode, o.sm) WHERE id = _club;
  IF COALESCE(_shared_mode, o.sm) IS DISTINCT FROM o.sm THEN
    INSERT INTO public.audit_events (club_id, actor_user_id, entity_type, entity_id, action, before_data, after_data)
    VALUES (_club, auth.uid(), 'club', _club, 'free_lights_settings_changed',
            jsonb_build_object('shared_mode', o.sm),
            jsonb_build_object('shared_mode', COALESCE(_shared_mode, o.sm)));
  END IF;
  RETURN jsonb_build_object('office_bearers', false, 'shared_mode', COALESCE(_shared_mode, o.sm));
END $function$;

DROP FUNCTION IF EXISTS public._free_lights_is_office_bearer(uuid);

COMMENT ON COLUMN public.clubs.free_lights_office_bearers IS 'DEPRECATED: free court lights are decided only by member_fee_categories.free_court_lights and the per-member override';