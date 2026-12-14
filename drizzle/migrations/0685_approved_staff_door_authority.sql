DO $$ DECLARE d text; anchor text:='SELECT public.is_club_admin_or_permitted(_user_id, _club_id, ''devices'')'; BEGIN
 d:=pg_get_functiondef('public.can_open_club_door(uuid,uuid)'::regprocedure);
 IF position(anchor in d)=0 THEN RAISE EXCEPTION 'Door authorization anchor missing'; END IF;
 EXECUTE replace(d,anchor,'SELECT (EXISTS(SELECT 1 FROM public.club_members s WHERE s.user_id=_user_id AND s.club_id=_club_id AND s.role=''staff'' AND s.status=''active'' AND NOT s.is_pending_approval) AND NOT public.member_access_blocked(_user_id,_club_id,NULL)) OR public.is_club_admin_or_permitted(_user_id, _club_id, ''devices'')');
END $$;