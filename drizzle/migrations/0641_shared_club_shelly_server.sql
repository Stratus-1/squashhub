CREATE OR REPLACE FUNCTION public.sync_club_shelly_server_to_courts()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF nullif(btrim(NEW.shelly_server_url), '') IS NOT NULL THEN
    UPDATE public.courts SET relay_server = btrim(NEW.shelly_server_url)
    WHERE club_id = NEW.club_id AND relay_server IS DISTINCT FROM btrim(NEW.shelly_server_url);
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.sync_club_shelly_server_to_courts() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER sync_club_shelly_server_to_courts
AFTER INSERT OR UPDATE OF shelly_server_url ON public.club_secrets
FOR EACH ROW EXECUTE FUNCTION public.sync_club_shelly_server_to_courts();

CREATE OR REPLACE FUNCTION public.court_inherit_club_shelly_server()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE shared_server text;
BEGIN
  SELECT nullif(btrim(shelly_server_url), '') INTO shared_server FROM public.club_secrets WHERE club_id = NEW.club_id;
  IF shared_server IS NOT NULL THEN NEW.relay_server := shared_server; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.court_inherit_club_shelly_server() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER court_inherit_club_shelly_server
BEFORE INSERT OR UPDATE OF club_id, relay_server ON public.courts
FOR EACH ROW EXECUTE FUNCTION public.court_inherit_club_shelly_server();
COMMENT ON FUNCTION public.sync_club_shelly_server_to_courts() IS 'Club secrets own the shared Shelly URL; court relay_server is a compatibility mirror for existing lighting workers. No credentials are copied.';