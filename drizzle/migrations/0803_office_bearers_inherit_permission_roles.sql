-- Office bearers and permission roles move together.
-- Saving Office bearers gives each new holder the club's permission role for that
-- office and takes the automatic role back from the person who left it.

CREATE OR REPLACE FUNCTION public._office_role_for_member(_club_id uuid, _member_id uuid)
RETURNS uuid
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT r.id
  FROM public.clubs c
  CROSS JOIN LATERAL (
    VALUES
      (1, c.chairman_member_id, ARRAY['chairman']),
      (2, c.vice_chairman_member_id, ARRAY['vice-chairman','vice chairman','vice chair','chairman']),
      (3, c.treasurer_member_id, ARRAY['treasurer']),
      (4, c.secretary_member_id, ARRAY['secretary']),
      (5, c.club_captain_member_id, ARRAY['club captain']),
      (6, c.club_manager_member_id, ARRAY['club manager','club captain'])
  ) o(office_rank, member_id, role_names)
  JOIN public.club_permission_roles r
    ON r.club_id = c.id AND lower(trim(r.role_name)) = ANY (o.role_names)
  WHERE c.id = _club_id AND o.member_id = _member_id
  ORDER BY o.office_rank, array_position(o.role_names, lower(trim(r.role_name))), r.created_at, r.id
  LIMIT 1
$function$;

REVOKE ALL ON FUNCTION public._office_role_for_member(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.sync_club_offices_from_club()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_office text;
  v_old_member uuid;
  v_new_member uuid;
  v_actor uuid := auth.uid();
  v_allowed boolean;
  v_appointed uuid[] := '{}';
  v_left uuid[] := '{}';
  v_left_office text[] := '{}';
  v_member uuid;
  v_best uuid;
  i integer;
BEGIN
  -- Who may move office bearers and their roles, judged before anything is written:
  -- the platform, the club's Chairman, or a club admin while the club has no Chairman.
  v_allowed := v_actor IS NULL
    OR public.has_role(v_actor, 'admin'::public.app_role)
    OR public.is_platform_admin(v_actor)
    OR public.is_club_chairman_strict(v_actor, NEW.id)
    OR EXISTS (SELECT 1 FROM public.club_members m WHERE m.id = OLD.chairman_member_id AND m.user_id = v_actor)
    OR (
      OLD.chairman_member_id IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM public.club_member_permissions p
        JOIN public.club_permission_roles r ON r.id = p.permission_role_id
        WHERE r.club_id = NEW.id AND lower(trim(r.role_name)) = 'chairman')
      AND NOT EXISTS (
        SELECT 1 FROM public.club_offices o
        WHERE o.club_id = NEW.id AND o.office = 'chairman' AND o.ended_at IS NULL)
      AND EXISTS (
        SELECT 1 FROM public.club_members m
        WHERE m.user_id = v_actor AND m.club_id = NEW.id AND m.role = 'admin' AND m.status = 'active')
    );

  FOREACH v_office IN ARRAY ARRAY['chairman','vice_chair','secretary','treasurer','club_captain','club_manager'] LOOP
    v_old_member := CASE v_office
      WHEN 'chairman' THEN OLD.chairman_member_id
      WHEN 'vice_chair' THEN OLD.vice_chairman_member_id
      WHEN 'secretary' THEN OLD.secretary_member_id
      WHEN 'treasurer' THEN OLD.treasurer_member_id
      WHEN 'club_captain' THEN OLD.club_captain_member_id
      WHEN 'club_manager' THEN OLD.club_manager_member_id
    END;
    v_new_member := CASE v_office
      WHEN 'chairman' THEN NEW.chairman_member_id
      WHEN 'vice_chair' THEN NEW.vice_chairman_member_id
      WHEN 'secretary' THEN NEW.secretary_member_id
      WHEN 'treasurer' THEN NEW.treasurer_member_id
      WHEN 'club_captain' THEN NEW.club_captain_member_id
      WHEN 'club_manager' THEN NEW.club_manager_member_id
    END;

    IF v_old_member IS DISTINCT FROM v_new_member THEN
      UPDATE public.club_offices
      SET ended_at = now()
      WHERE club_id = NEW.id
        AND office = v_office
        AND ended_at IS NULL
        AND club_member_id IS DISTINCT FROM v_new_member;

      IF v_new_member IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.club_offices o
        WHERE o.club_id = NEW.id
          AND o.office = v_office
          AND o.club_member_id = v_new_member
          AND o.ended_at IS NULL
      ) THEN
        INSERT INTO public.club_offices (club_id, office, club_member_id, appointed_by, reason)
        VALUES (NEW.id, v_office, v_new_member, v_actor, 'Office bearers screen');
      END IF;

      IF v_new_member IS NOT NULL AND NOT (v_new_member = ANY (v_appointed)) THEN
        v_appointed := v_appointed || v_new_member;
      END IF;
      IF v_old_member IS NOT NULL THEN
        v_left := v_left || v_old_member;
        v_left_office := v_left_office || v_office;
      END IF;
    END IF;
  END LOOP;

  IF cardinality(v_appointed) = 0 AND cardinality(v_left) = 0 THEN
    RETURN NEW;
  END IF;

  -- Role changes that follow from an authorised office-bearer save are the system's
  -- own writes; anyone else still meets the normal permission guards below.
  IF v_allowed THEN
    PERFORM set_config('squashhub.office_role_sync', NEW.id::text, true);
  END IF;

  -- Leaving an office: the automatic role for that office goes, falling back to the
  -- role of an office the person still holds. Hand-picked roles and personal
  -- permissions are left alone.
  FOR i IN 1 .. cardinality(v_left) LOOP
    v_member := v_left[i];
    CONTINUE WHEN v_member = ANY (v_appointed);
    v_best := public._office_role_for_member(NEW.id, v_member);
    UPDATE public.club_member_permissions p
    SET permission_role_id = v_best, updated_at = now()
    WHERE p.club_member_id = v_member
      AND p.permission_role_id IS DISTINCT FROM v_best
      AND p.permission_role_id IN (
        SELECT r.id FROM public.club_permission_roles r
        WHERE r.club_id = NEW.id
          AND (
            (v_left_office[i] IN ('chairman','vice_chair') AND lower(trim(r.role_name)) IN ('chairman','vice chairman','vice-chairman','vice chair'))
            OR (v_left_office[i] IN ('club_captain','club_manager') AND lower(trim(r.role_name)) IN ('club captain','club manager'))
            OR lower(trim(r.role_name)) = v_left_office[i]
          )
      );
  END LOOP;

  -- Taking up an office: the holder inherits the club's role for it (the most senior
  -- office wins when one person holds several).
  FOREACH v_member IN ARRAY v_appointed LOOP
    v_best := public._office_role_for_member(NEW.id, v_member);
    IF v_best IS NOT NULL THEN
      INSERT INTO public.club_member_permissions (club_member_id, permission_role_id, custom_permissions)
      VALUES (v_member, v_best, '{}')
      ON CONFLICT (club_member_id) DO UPDATE
        SET permission_role_id = EXCLUDED.permission_role_id, updated_at = now()
      WHERE public.club_member_permissions.permission_role_id IS DISTINCT FROM EXCLUDED.permission_role_id;
    END IF;
  END LOOP;

  PERFORM set_config('squashhub.office_role_sync', '', true);
  RETURN NEW;
END;
$function$;

-- The older per-office triggers only act when a club is created; updates are handled above.
CREATE OR REPLACE FUNCTION public.auto_assign_officer_roles()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP <> 'INSERT' THEN RETURN NEW; END IF;
  PERFORM public.assign_role_to_member(NEW.id, NEW.chairman_member_id, 'Chairman');
  PERFORM public.assign_role_to_member(NEW.id, NEW.secretary_member_id, 'Secretary');
  PERFORM public.assign_role_to_member(NEW.id, NEW.club_captain_member_id, 'Club Captain');
  PERFORM public.assign_role_to_member(NEW.id, NEW.treasurer_member_id, 'Treasurer');
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.assign_additional_officer_roles()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
 IF NEW.vice_chairman_member_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.club_members WHERE id=NEW.vice_chairman_member_id AND club_id=NEW.id) THEN RAISE EXCEPTION 'Vice Chairman must be a member of this club'; END IF;
 IF NEW.club_manager_member_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.club_members WHERE id=NEW.club_manager_member_id AND club_id=NEW.id) THEN RAISE EXCEPTION 'Club Manager must be a member of this club'; END IF;
 RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.guard_chairman_permission_changes()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE j jsonb; oldj jsonb; cid uuid; oldcid uuid; mid uuid;
BEGIN
 -- Role changes that follow from an authorised Office bearers save (see sync_club_offices_from_club).
 IF TG_TABLE_NAME='club_member_permissions' AND pg_trigger_depth() > 1 AND EXISTS(
   SELECT 1 FROM public.club_members m
   WHERE m.id = nullif((CASE WHEN TG_OP='DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END)->>'club_member_id','')::uuid
     AND m.club_id::text = NULLIF(current_setting('squashhub.office_role_sync', true), '')) THEN
   RETURN COALESCE(NEW,OLD);
 END IF;
 IF auth.uid() IS NULL OR public.has_role(auth.uid(),'admin'::public.app_role) THEN RETURN COALESCE(NEW,OLD); END IF;
 j:=CASE WHEN TG_OP='DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
 oldj:=CASE WHEN TG_OP='INSERT' THEN j ELSE to_jsonb(OLD) END;
 cid:=nullif(j->>'club_id','')::uuid; oldcid:=nullif(oldj->>'club_id','')::uuid; mid:=nullif(j->>'club_member_id','')::uuid;
 IF cid IS NULL AND mid IS NOT NULL THEN SELECT club_id INTO cid FROM public.club_members WHERE id=mid; END IF;
 IF oldcid IS NULL THEN oldcid:=cid; END IF;
 IF NOT (public.is_club_chairman(auth.uid(),cid) OR public.is_club_chairman(auth.uid(),oldcid)) THEN RETURN COALESCE(NEW,OLD); END IF;
 IF TG_TABLE_NAME='role_capability_templates'
  OR (TG_TABLE_NAME='club_permission_roles' AND EXISTS(SELECT 1 FROM public.club_member_permissions p JOIN public.club_members cm ON cm.id=p.club_member_id WHERE cm.user_id=auth.uid() AND p.permission_role_id IN (nullif(j->>'id','')::uuid, nullif(oldj->>'id','')::uuid)))
  OR EXISTS(SELECT 1 FROM public.club_members WHERE id IN (mid,nullif(oldj->>'club_member_id','')::uuid) AND user_id=auth.uid()) THEN
  RAISE EXCEPTION 'Chairman cannot change their own permissions or the role they hold; another administrator must do this' USING ERRCODE='42501';
 END IF;
 RETURN COALESCE(NEW,OLD);
END $function$;

CREATE OR REPLACE FUNCTION public.guard_permission_allocation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE j jsonb; oj jsonb; cid uuid; actor_mid uuid; actor_perms text[]; tgt uuid; new_slugs text[]; old_slugs text[];
BEGIN
 -- Role changes that follow from an authorised Office bearers save (see sync_club_offices_from_club).
 IF TG_TABLE_NAME='club_member_permissions' AND pg_trigger_depth() > 1 AND EXISTS(
   SELECT 1 FROM public.club_members m
   WHERE m.id = nullif((CASE WHEN TG_OP='DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END)->>'club_member_id','')::uuid
     AND m.club_id::text = NULLIF(current_setting('squashhub.office_role_sync', true), '')) THEN
   RETURN COALESCE(NEW,OLD);
 END IF;
 IF auth.uid() IS NULL OR public.has_role(auth.uid(),'admin'::public.app_role) OR public.is_platform_admin(auth.uid()) THEN RETURN COALESCE(NEW,OLD); END IF;
 j := CASE WHEN TG_OP='DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
 oj := CASE WHEN TG_OP='INSERT' THEN NULL ELSE to_jsonb(OLD) END;
 IF TG_TABLE_NAME='club_permission_roles' THEN
   cid := (j->>'club_id')::uuid;
 ELSE
   tgt := (j->>'club_member_id')::uuid;
   SELECT club_id INTO cid FROM public.club_members WHERE id=tgt;
 END IF;
 IF public.is_club_chairman_strict(auth.uid(),cid) THEN RETURN COALESCE(NEW,OLD); END IF;
 IF NOT public.club_has_chairman(cid) AND EXISTS(SELECT 1 FROM public.club_members WHERE user_id=auth.uid() AND club_id=cid AND role='admin' AND status='active') THEN
   RETURN COALESCE(NEW,OLD);
 END IF;
 -- Bar / POS managers: bar-only, equal or lower, never self, never over non-bar holders
 IF TG_TABLE_NAME='club_member_permissions' THEN
   SELECT id INTO actor_mid FROM public.club_members WHERE user_id=auth.uid() AND club_id=cid AND status='active' LIMIT 1;
   IF actor_mid IS NOT NULL AND actor_mid <> tgt THEN
     actor_perms := public._member_perm_slugs(actor_mid);
     IF 'bar' = ANY(actor_perms) OR 'bar.staff' = ANY(actor_perms) THEN
       old_slugs := public._member_perm_slugs(tgt);
       new_slugs := CASE WHEN TG_OP='DELETE' THEN '{}'::text[] ELSE
         COALESCE(NEW.custom_permissions,'{}') || COALESCE((SELECT permissions FROM public.club_permission_roles WHERE id=NEW.permission_role_id),'{}') END;
       IF (TG_OP='DELETE' OR NOT NEW.is_full_admin)
          AND public._bar_subset(new_slugs, actor_perms)
          AND public._bar_subset(old_slugs, actor_perms)
          AND COALESCE((oj->>'is_full_admin')::boolean,false)=false THEN
         RETURN COALESCE(NEW,OLD);
       END IF;
     END IF;
   END IF;
 END IF;
 RAISE EXCEPTION 'Only the club Chairman may change or allocate permissions (Bar managers may only give equal or lower bar permissions)' USING ERRCODE='42501';
END $function$;

