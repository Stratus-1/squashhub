CREATE OR REPLACE FUNCTION public.guard_non_playing_member() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE staff boolean:=NEW.role='staff'; actor uuid:=auth.uid(); was_staff boolean:=false;
BEGIN
 IF TG_OP='UPDATE' THEN was_staff:=OLD.role='staff'; END IF;
 IF staff IS DISTINCT FROM was_staff AND actor IS NOT NULL AND NOT public.is_club_admin(actor,NEW.club_id) THEN
  RAISE EXCEPTION 'Only club admins can change the staff role' USING ERRCODE='42501';
 END IF;
 NEW.is_non_playing:=staff;
 IF staff THEN
  NEW.fee_category_id:=NULL; NEW.club_member_number:=NULL; NEW.billing_exempt:=true; NEW.plays_league:=false;
  NEW.ladder_position:=NULL; NEW.cross_gender_ladder_position:=NULL;
  IF coalesce(current_setting('app.staff_review_member',true),'')=NEW.id::text
     AND public.is_club_admin_or_permitted(actor,NEW.club_id,'members.approve') THEN
   NEW.is_pending_approval:=false;
   IF current_setting('app.staff_review_approve',true)='true' THEN
    NEW.approved_at:=now(); NEW.approved_by:=actor;
   ELSE NEW.status:='resigned'; END IF;
  END IF;
 END IF;
 RETURN NEW;
END $$;
COMMENT ON COLUMN public.member_fee_categories.is_non_playing IS 'DEPRECATED: staff is now a separate club_member_role, not a membership category.';
COMMENT ON COLUMN public.club_members.is_non_playing IS 'Derived from the staff role by guard_non_playing_member; never a permission grant.';

DO $patch$
DECLARE d text; anchor text:='    IF NOT public.club_accepts_membership_applications(v_club_id) THEN'; block text;
BEGIN
 d:=pg_get_functiondef('public.handle_new_user()'::regprocedure);
 IF (length(d)-length(replace(d,anchor,'')))/length(anchor)<>1 THEN RAISE EXCEPTION 'Staff signup anchor must be unique'; END IF;
 block:=$staff$    IF v_reg_type = 'staff' THEN
      IF EXISTS(SELECT 1 FROM public.clubs WHERE id=v_club_id AND COALESCE(tenant_type,'club')='association') THEN
        RAISE EXCEPTION 'Staff registration is for clubs, not associations';
      END IF;
      INSERT INTO public.club_members(club_id,user_id,name,email,phone,role,status,is_pending_approval,applied_at,billing_exempt,join_source,join_kind)
      VALUES(v_club_id,NEW.id,v_lookup,NEW.email,v_phone,'staff'::public.club_member_role,'active'::public.member_status,true,now(),true,'club_signup','staff');
      RETURN NEW;
    END IF;
$staff$;
 EXECUTE replace(d,anchor,block||anchor);
 d:=pg_get_functiondef('public.member_access_blocked(uuid,uuid,uuid)'::regprocedure);
 anchor:='m.status IN (''suspended'',''resigned'')';
 IF position(anchor in d)=0 THEN RAISE EXCEPTION 'Staff pending access anchor missing'; END IF;
 d:=replace(d,anchor,'m.status IN (''suspended'',''resigned'') OR (m.role=''staff'' AND m.is_pending_approval)');
 anchor:='m2.status = ''active''';
 IF position(anchor in d)=0 THEN RAISE EXCEPTION 'Shared-login access anchor missing'; END IF;
 EXECUTE replace(d,anchor,anchor||' AND NOT (m2.role=''staff'' AND m2.is_pending_approval)');
END $patch$;

CREATE FUNCTION public.review_staff_application(_member_id uuid,_approve boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE m public.club_members%ROWTYPE; actor uuid:=auth.uid(); before_m jsonb;
BEGIN
 SELECT * INTO m FROM public.club_members WHERE id=_member_id FOR UPDATE;
 IF NOT FOUND OR m.role<>'staff' THEN RAISE EXCEPTION 'Staff application not found'; END IF;
 IF actor IS NULL OR NOT public.is_club_admin_or_permitted(actor,m.club_id,'members.approve') THEN RAISE EXCEPTION 'Not authorised' USING ERRCODE='42501'; END IF;
 IF NOT m.is_pending_approval THEN RAISE EXCEPTION 'This application has already been reviewed'; END IF;
 before_m:=to_jsonb(m);
 PERFORM set_config('app.staff_review_member',m.id::text,true);
 PERFORM set_config('app.staff_review_approve',_approve::text,true);
 UPDATE public.club_members SET is_pending_approval=false WHERE id=m.id;
 PERFORM set_config('app.staff_review_member','',true);
 PERFORM set_config('app.staff_review_approve','',true);
 INSERT INTO public.audit_events(club_id,actor_user_id,entity_type,entity_id,action,before_data,after_data)
 SELECT m.club_id,actor,'club_member',m.id,CASE WHEN _approve THEN 'staff_application_approved' ELSE 'staff_application_declined' END,before_m,to_jsonb(c) FROM public.club_members c WHERE c.id=m.id;
END $$;
REVOKE ALL ON FUNCTION public.review_staff_application(uuid,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.review_staff_application(uuid,boolean) TO authenticated,service_role;