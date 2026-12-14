DO $$ DECLARE d text; anchor text; BEGIN
 d:=pg_get_functiondef('public.has_club_permission(uuid,uuid,text)'::regprocedure);
 anchor:='SELECT public.is_club_chairman(_user_id,_club_id) OR EXISTS (';
 IF position(anchor in d)=0 THEN RAISE EXCEPTION 'Permission anchor missing'; END IF;
 d:=replace(d,anchor,'SELECT EXISTS (SELECT 1 FROM public.club_members staff WHERE staff.user_id=_user_id AND staff.club_id=_club_id AND staff.role=''staff'' AND staff.status=''active'' AND NOT staff.is_pending_approval AND _slug=''ops_booking'') OR public.is_club_chairman(_user_id,_club_id) OR EXISTS (');
 anchor:='cm.user_id = _user_id AND cm.club_id = _club_id';
 IF position(anchor in d)=0 THEN RAISE EXCEPTION 'Staff permission safety anchor missing'; END IF;
 EXECUTE replace(d,anchor,anchor||' AND (cm.role<>''staff'' OR (cm.status=''active'' AND NOT cm.is_pending_approval))');
 d:=pg_get_functiondef('public._member_perm_slugs(uuid)'::regprocedure);
 anchor:=' ) x';
 IF position(anchor in d)=0 THEN RAISE EXCEPTION 'Permission list anchor missing'; END IF;
 EXECUTE replace(d,anchor,' UNION SELECT ''ops_booking'' FROM public.club_members m WHERE m.id=_member_id AND m.role=''staff'' AND m.status=''active'' AND NOT m.is_pending_approval'||anchor);
END $$;