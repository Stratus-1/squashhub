ALTER TABLE public.clubs
  ADD COLUMN league_captain_member_id uuid REFERENCES public.club_members(id) ON DELETE SET NULL,
  ADD COLUMN general_management_member_id uuid REFERENCES public.club_members(id) ON DELETE SET NULL;

COMMENT ON COLUMN public.clubs.league_captain_member_id IS 'Listed office bearer (committee member for fees/display only; grants no admin rights).';
COMMENT ON COLUMN public.clubs.general_management_member_id IS 'Listed office bearer (committee member for fees/display only; grants no admin rights).';

CREATE OR REPLACE FUNCTION public.check_committee_only_offices() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.league_captain_member_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.club_members WHERE id = NEW.league_captain_member_id AND club_id = NEW.id) THEN
    RAISE EXCEPTION 'League Captain must be a member of this club';
  END IF;
  IF NEW.general_management_member_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.club_members WHERE id = NEW.general_management_member_id AND club_id = NEW.id) THEN
    RAISE EXCEPTION 'General Management must be a member of this club';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.check_committee_only_offices() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER check_committee_only_offices
BEFORE INSERT OR UPDATE OF league_captain_member_id, general_management_member_id ON public.clubs
FOR EACH ROW EXECUTE FUNCTION public.check_committee_only_offices();

-- Committee membership type follows the two new positions too.
DO $$ DECLARE d text; n text; BEGIN
  SELECT pg_get_functiondef('public.sync_committee_fee_category(uuid)'::regprocedure) INTO d;
  n := replace(d, 'c.club_captain_member_id, c.club_manager_member_id], NULL)',
                  'c.club_captain_member_id, c.club_manager_member_id, c.league_captain_member_id, c.general_management_member_id], NULL)');
  IF n = d THEN RAISE EXCEPTION 'sync_committee_fee_category: office list not found'; END IF;
  EXECUTE n;
END $$;

DROP TRIGGER IF EXISTS zz_committee_fee_from_club ON public.clubs;
CREATE TRIGGER zz_committee_fee_from_club
AFTER UPDATE OF chairman_member_id, vice_chairman_member_id, secretary_member_id,
                treasurer_member_id, club_captain_member_id, club_manager_member_id,
                league_captain_member_id, general_management_member_id ON public.clubs
FOR EACH ROW WHEN (
  (OLD.chairman_member_id, OLD.vice_chairman_member_id, OLD.secretary_member_id,
   OLD.treasurer_member_id, OLD.club_captain_member_id, OLD.club_manager_member_id,
   OLD.league_captain_member_id, OLD.general_management_member_id)
  IS DISTINCT FROM
  (NEW.chairman_member_id, NEW.vice_chairman_member_id, NEW.secretary_member_id,
   NEW.treasurer_member_id, NEW.club_captain_member_id, NEW.club_manager_member_id,
   NEW.league_captain_member_id, NEW.general_management_member_id))
EXECUTE FUNCTION public.trg_committee_fee_from_club();

CREATE OR REPLACE FUNCTION public.get_club_office_bearers_public(_club_id uuid)
RETURNS TABLE(id uuid, name text, office text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $function$
  SELECT cm.id, cm.name::text, x.office
  FROM public.clubs c
  CROSS JOIN LATERAL (VALUES
    (1, 'Chairman'::text, c.chairman_member_id),
    (2, 'Vice Chairman'::text, c.vice_chairman_member_id),
    (3, 'Secretary'::text, c.secretary_member_id),
    (4, 'Treasurer'::text, c.treasurer_member_id),
    (5, 'Captain'::text, c.club_captain_member_id),
    (6, 'Club Manager'::text, c.club_manager_member_id),
    (7, 'League Captain'::text, c.league_captain_member_id),
    (8, 'General Management'::text, c.general_management_member_id)
  ) AS x(position, office, member_id)
  JOIN public.club_members cm ON cm.id = x.member_id AND cm.club_id = c.id
  WHERE c.id = _club_id AND c.show_delegates_on_landing IS DISTINCT FROM false
  ORDER BY x.position;
$function$;