DO $$
DECLARE d text; old_fragment text; new_fragment text;
BEGIN
 d := pg_get_functiondef('public.club_members_guard_self_fields()'::regprocedure);
 old_fragment := 'NEW.fee_category_id := CASE WHEN v_self_application THEN NEW.fee_category_id ELSE OLD.fee_category_id END;';
 new_fragment := 'NEW.fee_category_id := CASE WHEN v_self_application OR (
    coalesce(current_setting(''app.fee_age_move_member'', true), '''') = OLD.id::text
    AND NEW.club_id = OLD.club_id
    AND public._club_fee_age_moves_can(OLD.club_id, true)
  ) THEN NEW.fee_category_id ELSE OLD.fee_category_id END;';
 IF position(old_fragment in d) = 0 THEN RAISE EXCEPTION 'Expected fee category guard not found'; END IF;
 EXECUTE replace(d, old_fragment, new_fragment);
 d := pg_get_functiondef('public.club_fee_age_moves_approve_targets(uuid,jsonb)'::regprocedure);
 old_fragment := 'UPDATE public.club_members SET fee_category_id = t.id';
 new_fragment := 'PERFORM set_config(''app.fee_age_move_member'', r.member_id::text, true);
    UPDATE public.club_members SET fee_category_id = t.id';
 IF position(old_fragment in d) = 0 THEN RAISE EXCEPTION 'Expected age move update not found'; END IF;
 d := replace(d, old_fragment, new_fragment);
 d := replace(d, 'DECLARE r record;', 'DECLARE v_previous_context text := coalesce(current_setting(''app.fee_age_move_member'', true), ''''); r record;');
 d := replace(d, 'SELECT fee_category_id INTO v_now', 'PERFORM set_config(''app.fee_age_move_member'', v_previous_context, true);
    SELECT fee_category_id INTO v_now');
 EXECUTE d;
END $$;