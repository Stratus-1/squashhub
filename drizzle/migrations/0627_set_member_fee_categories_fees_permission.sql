CREATE OR REPLACE FUNCTION public.club_set_member_fee_categories(p_club_id uuid, p_changes jsonb)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_previous_context text := coalesce(current_setting('app.fee_age_move_member', true), '');
  e jsonb; m record; v_to uuid; v_to_name text; v_from_name text; v_now uuid; v_label text; v_done int := 0;
BEGIN
  IF NOT public._club_fee_age_moves_can(p_club_id, true) THEN
    RAISE EXCEPTION 'You are not allowed to change members'' fee categories' USING ERRCODE = '42501';
  END IF;
  SELECT cm.name INTO v_label FROM public.club_members cm WHERE cm.club_id = p_club_id AND cm.user_id = auth.uid() LIMIT 1;

  FOR e IN SELECT * FROM jsonb_array_elements(COALESCE(p_changes, '[]'::jsonb)) LOOP
    SELECT cm.id, cm.name, cm.fee_category_id INTO m
      FROM public.club_members cm
     WHERE cm.id = (e->>'member_id')::uuid AND cm.club_id = p_club_id
     FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'A selected member does not belong to this club';
    END IF;
    v_to := NULLIF(e->>'fee_category_id', '')::uuid;
    v_to_name := NULL;
    IF v_to IS NOT NULL THEN
      SELECT c.name INTO v_to_name FROM public.member_fee_categories c WHERE c.id = v_to AND c.club_id = p_club_id;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'The fee category chosen for % does not belong to this club', COALESCE(m.name, 'a member');
      END IF;
    END IF;
    IF v_to IS NOT DISTINCT FROM m.fee_category_id THEN CONTINUE; END IF;
    SELECT c.name INTO v_from_name FROM public.member_fee_categories c WHERE c.id = m.fee_category_id;

    PERFORM set_config('app.fee_age_move_member', m.id::text, true);
    UPDATE public.club_members SET fee_category_id = v_to WHERE id = m.id AND club_id = p_club_id;
    PERFORM set_config('app.fee_age_move_member', v_previous_context, true);
    SELECT fee_category_id INTO v_now FROM public.club_members WHERE id = m.id;
    IF v_now IS DISTINCT FROM v_to THEN
      RAISE EXCEPTION 'Could not change the fee category for %', COALESCE(m.name, 'a member');
    END IF;
    INSERT INTO public.audit_events (club_id, actor_user_id, actor_label, entity_type, entity_id, action, reason, before_data, after_data)
    VALUES (p_club_id, auth.uid(), v_label, 'club_member', m.id, 'fee_category_set', 'Edit Membership Types',
            jsonb_build_object('fee_category_id', m.fee_category_id, 'fee_category', v_from_name),
            jsonb_build_object('fee_category_id', v_to, 'fee_category', v_to_name));
    v_done := v_done + 1;
  END LOOP;
  RETURN v_done;
END $function$;

REVOKE ALL ON FUNCTION public.club_set_member_fee_categories(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.club_set_member_fee_categories(uuid, jsonb) TO authenticated, service_role;