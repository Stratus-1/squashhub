ALTER TABLE public.club_control_notices ADD COLUMN stop_bookings boolean NOT NULL DEFAULT false;
CREATE FUNCTION public.club_booking_maintenance(_club_id uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT message FROM public.club_control_notices WHERE club_id = _club_id AND stop_bookings AND expires_at > now();
$$;
REVOKE ALL ON FUNCTION public.club_booking_maintenance(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.club_booking_maintenance(uuid) TO service_role;
CREATE FUNCTION public.guard_club_booking_maintenance() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_club_id uuid; v_note text;
BEGIN
 IF COALESCE(NEW.status,'active') <> 'active' OR NEW.source = 'gobook' THEN RETURN NEW; END IF;
 IF TG_OP = 'UPDATE' THEN
  IF COALESCE(OLD.status,'active') = 'active' THEN RETURN NEW; END IF;
 END IF;
 SELECT club_id INTO v_club_id FROM public.courts WHERE id = NEW.court_id;
 v_note := public.club_booking_maintenance(v_club_id);
 IF v_note IS NOT NULL THEN RAISE EXCEPTION 'New bookings temporarily unavailable: %', v_note USING ERRCODE='P0001'; END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_club_booking_maintenance() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER guard_club_booking_maintenance BEFORE INSERT OR UPDATE OF status ON public.bookings FOR EACH ROW EXECUTE FUNCTION public.guard_club_booking_maintenance();
DO $patch$
DECLARE v_def text; v_old text; v_new text;
BEGIN
 v_def := pg_get_functiondef('public.mobile_booking_assert_ready(text,uuid,uuid,integer,date,time without time zone,integer,uuid,uuid,text)'::regprocedure);
 v_old := '  v_slot_minutes := COALESCE(v_club.booking_slot_minutes, 30);';
 v_new := E'  IF p_ignore_booking_id IS NULL AND public.club_booking_maintenance(p_club_id) IS NOT NULL THEN\n    RAISE EXCEPTION ''New bookings temporarily unavailable: %'', public.club_booking_maintenance(p_club_id) USING ERRCODE=''P0001'';\n  END IF;\n' || v_old;
 IF strpos(v_def,v_old)=0 THEN RAISE EXCEPTION 'Mobile booking maintenance patch anchor missing'; END IF;
 EXECUTE replace(v_def,v_old,v_new);
 v_def := pg_get_functiondef('public.mobile_booking_availability(text,uuid,uuid,date)'::regprocedure);
 v_old := 'CASE WHEN NOT g.court_open THEN ''Court already booked''';
 v_new := 'CASE WHEN public.club_booking_maintenance(p_club_id) IS NOT NULL THEN ''New bookings temporarily unavailable: '' || public.club_booking_maintenance(p_club_id) WHEN NOT g.court_open THEN ''Court already booked''';
 IF strpos(v_def,v_old)=0 THEN RAISE EXCEPTION 'Mobile availability maintenance patch anchor missing'; END IF;
 EXECUTE replace(v_def,v_old,v_new);
END;
$patch$;
COMMENT ON COLUMN public.club_control_notices.stop_bookings IS 'Explicit opt-in stops only new SquashHub bookings/reactivations until note expiry/removal; does not cancel existing bookings or switch lights.';