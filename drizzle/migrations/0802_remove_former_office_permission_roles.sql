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
  v_role_group text;
BEGIN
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
    v_role_group := CASE v_office
      WHEN 'chairman' THEN 'chair'
      WHEN 'vice_chair' THEN 'chair'
      WHEN 'club_captain' THEN 'captain'
      WHEN 'club_manager' THEN 'captain'
      ELSE v_office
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
        VALUES (NEW.id, v_office, v_new_member, auth.uid(), 'Office bearers screen');
      END IF;

      IF v_old_member IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM (
          VALUES
            (NEW.chairman_member_id, 'chair'),
            (NEW.vice_chairman_member_id, 'chair'),
            (NEW.club_captain_member_id, 'captain'),
            (NEW.club_manager_member_id, 'captain'),
            (NEW.secretary_member_id, 'secretary'),
            (NEW.treasurer_member_id, 'treasurer')
        ) current_office(member_id, role_group)
        WHERE current_office.member_id = v_old_member
          AND current_office.role_group = v_role_group
      ) THEN
        UPDATE public.club_member_permissions p
        SET permission_role_id = NULL, updated_at = now()
        WHERE p.club_member_id = v_old_member
          AND p.permission_role_id IN (
            SELECT r.id FROM public.club_permission_roles r
            WHERE r.club_id = NEW.id
              AND (
                (v_role_group = 'chair' AND lower(trim(r.role_name)) IN ('chairman','vice chairman','vice-chairman','vice chair'))
                OR (v_role_group = 'captain' AND lower(trim(r.role_name)) IN ('club captain','club manager'))
                OR lower(trim(r.role_name)) = v_role_group
              )
          );
      END IF;
    END IF;
  END LOOP;
  RETURN NEW;
END;
$function$;

WITH current_role_office AS (
  SELECT c.id club_id, x.member_id, x.role_group
  FROM public.clubs c
  CROSS JOIN LATERAL (
    VALUES
      (c.chairman_member_id, 'chair'),
      (c.vice_chairman_member_id, 'chair'),
      (c.club_captain_member_id, 'captain'),
      (c.club_manager_member_id, 'captain'),
      (c.secretary_member_id, 'secretary'),
      (c.treasurer_member_id, 'treasurer')
  ) x(member_id, role_group)
  WHERE x.member_id IS NOT NULL
)
UPDATE public.club_member_permissions p
SET permission_role_id = NULL, updated_at = now()
WHERE EXISTS (
  SELECT 1
  FROM public.club_offices o
  JOIN public.club_permission_roles r ON r.id = p.permission_role_id AND r.club_id = o.club_id
  WHERE o.club_member_id = p.club_member_id
    AND o.ended_at IS NOT NULL
    AND (
      (o.office IN ('chairman','vice_chair') AND lower(trim(r.role_name)) IN ('chairman','vice chairman','vice-chairman','vice chair'))
      OR (o.office IN ('club_captain','club_manager') AND lower(trim(r.role_name)) IN ('club captain','club manager'))
      OR lower(trim(r.role_name)) = o.office
    )
    AND NOT EXISTS (
      SELECT 1 FROM current_role_office cur
      WHERE cur.club_id = o.club_id
        AND cur.member_id = o.club_member_id
        AND cur.role_group = CASE
          WHEN o.office IN ('chairman','vice_chair') THEN 'chair'
          WHEN o.office IN ('club_captain','club_manager') THEN 'captain'
          ELSE o.office
        END
    )
);