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
    END IF;
  END LOOP;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS sync_club_offices_from_club ON public.clubs;
CREATE TRIGGER sync_club_offices_from_club
AFTER UPDATE OF chairman_member_id, vice_chairman_member_id, secretary_member_id, treasurer_member_id, club_captain_member_id, club_manager_member_id
ON public.clubs
FOR EACH ROW
EXECUTE FUNCTION public.sync_club_offices_from_club();

UPDATE public.club_offices o
SET ended_at = now()
WHERE o.ended_at IS NULL
  AND o.office IN ('chairman','vice_chair','secretary','treasurer','club_captain','club_manager')
  AND NOT EXISTS (
    SELECT 1 FROM public.clubs c
    WHERE c.id = o.club_id
      AND CASE o.office
        WHEN 'chairman' THEN c.chairman_member_id
        WHEN 'vice_chair' THEN c.vice_chairman_member_id
        WHEN 'secretary' THEN c.secretary_member_id
        WHEN 'treasurer' THEN c.treasurer_member_id
        WHEN 'club_captain' THEN c.club_captain_member_id
        WHEN 'club_manager' THEN c.club_manager_member_id
      END = o.club_member_id
  );

INSERT INTO public.club_offices (club_id, office, club_member_id, appointed_by, reason)
SELECT c.id, v.office, v.member_id, NULL, 'Reconciled with saved office bearers'
FROM public.clubs c
CROSS JOIN LATERAL (
  VALUES
    ('chairman', c.chairman_member_id),
    ('vice_chair', c.vice_chairman_member_id),
    ('secretary', c.secretary_member_id),
    ('treasurer', c.treasurer_member_id),
    ('club_captain', c.club_captain_member_id),
    ('club_manager', c.club_manager_member_id)
) v(office, member_id)
WHERE v.member_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.club_offices o
    WHERE o.club_id = c.id
      AND o.office = v.office
      AND o.club_member_id = v.member_id
      AND o.ended_at IS NULL
  );