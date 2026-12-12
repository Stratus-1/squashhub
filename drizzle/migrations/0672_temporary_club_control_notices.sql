CREATE TABLE public.club_control_notices (
 club_id uuid PRIMARY KEY REFERENCES public.clubs(id) ON DELETE CASCADE,
 message text NOT NULL,
 expires_at timestamptz NOT NULL
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.club_control_notices TO authenticated;
GRANT ALL ON public.club_control_notices TO service_role;
ALTER TABLE public.club_control_notices ENABLE ROW LEVEL SECURITY;
CREATE POLICY control_notice_read ON public.club_control_notices FOR SELECT TO authenticated USING (
 club_id IN (SELECT cm.club_id FROM public.club_members cm WHERE cm.user_id = (SELECT auth.uid())) OR public.is_club_admin((SELECT auth.uid()), club_id)
);
CREATE POLICY control_notice_insert ON public.club_control_notices FOR INSERT TO authenticated WITH CHECK (public.is_club_admin((SELECT auth.uid()), club_id));
CREATE POLICY control_notice_update ON public.club_control_notices FOR UPDATE TO authenticated USING (public.is_club_admin((SELECT auth.uid()), club_id)) WITH CHECK (public.is_club_admin((SELECT auth.uid()), club_id));
CREATE POLICY control_notice_delete ON public.club_control_notices FOR DELETE TO authenticated USING (public.is_club_admin((SELECT auth.uid()), club_id));
CREATE FUNCTION public.validate_club_control_notice() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
 NEW.message := btrim(NEW.message);
 IF char_length(NEW.message) < 1 OR char_length(NEW.message) > 500 THEN RAISE EXCEPTION 'Enter a note of 1 to 500 characters.'; END IF;
 IF NEW.expires_at <= now() OR NEW.expires_at > now() + interval '30 days' THEN RAISE EXCEPTION 'Choose an expiry within the next 30 days.'; END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.validate_club_control_notice() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER validate_club_control_notice BEFORE INSERT OR UPDATE ON public.club_control_notices FOR EACH ROW EXECUTE FUNCTION public.validate_club_control_notice();
COMMENT ON TABLE public.club_control_notices IS 'Display-only club maintenance note; expiry hides it without changing booking or relay authority.';