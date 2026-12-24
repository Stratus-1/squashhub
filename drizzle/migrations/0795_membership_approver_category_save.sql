DO $migration$
DECLARE d text; anchor text := '  RETURN NEW;' || chr(10) || 'END;';
BEGIN
 SELECT pg_get_functiondef('public.club_members_guard_self_fields()'::regprocedure) INTO d;
 IF strpos(d,anchor)=0 THEN RAISE EXCEPTION 'Member guard anchor not found'; END IF;
 d := replace(d,anchor,$patch$
  -- Only the private, permission-checked application writers set this marker.
  -- Preserve their category/approval fields, never the rest of the member record.
  IF coalesce(current_setting('app.membership_review_member', true), '') = OLD.id::text
     AND OLD.is_pending_approval
     AND (public.is_club_admin(actor, OLD.club_id)
          OR public.has_club_permission(actor, OLD.club_id, 'members.approve')) THEN
    NEW.fee_category_id := v_requested.fee_category_id;
    NEW.is_pending_approval := v_requested.is_pending_approval;
    NEW.approved_at := v_requested.approved_at;
    NEW.approved_by := v_requested.approved_by;
  END IF;
  RETURN NEW;
END;$patch$);
 EXECUTE d;
 SELECT pg_get_functiondef('public.review_membership_application(uuid,boolean)'::regprocedure) INTO d;
 anchor := '    UPDATE public.club_members SET is_pending_approval = false, approved_at = now(), approved_by = auth.uid()' || chr(10) || '     WHERE id = _member_id;';
 IF strpos(d,anchor)=0 THEN RAISE EXCEPTION 'Application approval anchor not found'; END IF;
 d := replace(d,anchor,$patch$
    DECLARE previous_context text := coalesce(current_setting('app.membership_review_member', true), '');
    BEGIN
      PERFORM set_config('app.membership_review_member', _member_id::text, true);
      UPDATE public.club_members SET is_pending_approval = false, approved_at = now(), approved_by = auth.uid()
       WHERE id = _member_id;
      PERFORM set_config('app.membership_review_member', previous_context, true);
    END;$patch$);
 EXECUTE d;
END $migration$;

CREATE OR REPLACE FUNCTION public.set_membership_application_category(_member_id uuid, _category_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $function$
DECLARE m public.club_members%ROWTYPE; saved uuid;
 previous_context text := coalesce(current_setting('app.membership_review_member', true), '');
BEGIN
 SELECT * INTO m FROM public.club_members WHERE id = _member_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Application not found'; END IF;
 IF auth.uid() IS NULL OR NOT (public.is_club_admin(auth.uid(), m.club_id)
    OR public.has_club_permission(auth.uid(), m.club_id, 'members.approve')) THEN
   RAISE EXCEPTION 'Not authorised to approve memberships at this club' USING ERRCODE='42501';
 END IF;
 IF NOT m.is_pending_approval OR m.role IN ('admin','staff','temporary') THEN
   RAISE EXCEPTION 'This is not a pending ordinary membership application';
 END IF;
 IF _category_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.member_fee_categories
    WHERE id=_category_id AND club_id=m.club_id AND coalesce(active,true)) THEN
   RAISE EXCEPTION 'Choose an active membership category belonging to this club';
 END IF;
 PERFORM set_config('app.membership_review_member', m.id::text, true);
 UPDATE public.club_members SET fee_category_id=_category_id WHERE id=m.id AND club_id=m.club_id;
 PERFORM set_config('app.membership_review_member', previous_context, true);
 SELECT fee_category_id INTO saved FROM public.club_members WHERE id=m.id;
 IF saved IS DISTINCT FROM _category_id THEN RAISE EXCEPTION 'The membership category could not be saved. Please try again.'; END IF;
 IF m.fee_category_id IS DISTINCT FROM saved THEN
   INSERT INTO public.audit_events(club_id,actor_user_id,entity_type,entity_id,action,reason,before_data,after_data)
   VALUES(m.club_id,auth.uid(),'club_member',m.id,'fee_category_set','Membership application approval',
     jsonb_build_object('fee_category_id',m.fee_category_id),jsonb_build_object('fee_category_id',saved));
 END IF;
 RETURN saved;
END $function$;
REVOKE ALL ON FUNCTION public.set_membership_application_category(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.set_membership_application_category(uuid,uuid) TO authenticated,service_role;