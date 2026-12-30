-- Club colour is optional; existing clubs retain their current appearance.
ALTER TABLE public.clubs ADD COLUMN IF NOT EXISTS theme text;
COMMENT ON COLUMN public.clubs.theme IS 'Optional club colour name; public via get_public_club_by_subdomain. Only club administrators may change it.';

-- Existing club UPDATE policies also admit limited banking/club permission holders.
-- Narrow only this new field without changing any existing policy or other field.
CREATE OR REPLACE FUNCTION public.guard_club_theme()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF (TG_OP = 'INSERT' AND NEW.theme IS NOT NULL)
     OR (TG_OP = 'UPDATE' AND NEW.theme IS DISTINCT FROM OLD.theme) THEN
    IF auth.role() IS DISTINCT FROM 'service_role'
       AND NOT COALESCE(public.is_club_admin(auth.uid(), NEW.id), false) THEN
      RAISE EXCEPTION 'Only a club administrator may change the club colour' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_club_theme() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_guard_club_theme ON public.clubs;
CREATE TRIGGER trg_guard_club_theme BEFORE INSERT OR UPDATE OF theme ON public.clubs
FOR EACH ROW EXECUTE FUNCTION public.guard_club_theme();

-- No dependent objects exist; the return-table signature must be recreated to add theme.
DROP FUNCTION public.get_public_club_by_subdomain(text);
CREATE FUNCTION public.get_public_club_by_subdomain(_subdomain text)
RETURNS TABLE(id uuid, name text, logo_url text, address text, email text, phone text,
 subdomain text, tenant_type text, nsa_club_id text, chairman_member_id uuid,
 secretary_member_id uuid, club_captain_member_id uuid, treasurer_member_id uuid,
 show_delegates_on_landing boolean, visitor_home_clubs_enabled boolean,
 created_at timestamptz, theme text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT c.id, c.name, c.logo_url, c.address, c.email, c.phone, c.subdomain,
 c.tenant_type, c.nsa_club_id, c.chairman_member_id, c.secretary_member_id,
 c.club_captain_member_id, c.treasurer_member_id, c.show_delegates_on_landing,
 COALESCE(c.visitor_home_clubs_enabled, false), c.created_at, c.theme
 FROM public.clubs c
 WHERE c.subdomain = lower(trim(_subdomain)) AND c.subdomain IS NOT NULL
 LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.get_public_club_by_subdomain(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_club_by_subdomain(text) TO anon, authenticated, service_role;
