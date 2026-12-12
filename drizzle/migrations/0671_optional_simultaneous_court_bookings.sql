ALTER TABLE public.clubs ADD COLUMN allow_simultaneous_court_bookings boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.clubs.allow_simultaneous_court_bookings IS 'Opt-in participant overlap on different courts only; occupancy, eligibility, caps and fees remain independently enforced.';
CREATE OR REPLACE FUNCTION public.guard_player_double_booking()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _clash record; _ids uuid[]; _allow boolean;
BEGIN
  IF NEW.status IS DISTINCT FROM 'active' OR COALESCE(NEW.source,'squashhub') <> 'squashhub' OR NEW.booking_type = 'ops' THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND NEW.date = OLD.date AND NEW.start_time = OLD.start_time AND NEW.end_time = OLD.end_time
     AND NEW.court_id IS NOT DISTINCT FROM OLD.court_id
     AND NEW.club_id IS NOT DISTINCT FROM OLD.club_id
     AND NEW.club_member_id IS NOT DISTINCT FROM OLD.club_member_id
     AND NEW.opponent_member_id IS NOT DISTINCT FROM OLD.opponent_member_id
     AND NEW.booking_type IS NOT DISTINCT FROM OLD.booking_type
     AND OLD.status = 'active' THEN RETURN NEW; END IF;
  SELECT c.allow_simultaneous_court_bookings INTO _allow FROM public.courts ct JOIN public.clubs c ON c.id=ct.club_id WHERE ct.id=NEW.court_id;
  _ids := array_remove(ARRAY[NEW.club_member_id, NEW.opponent_member_id], NULL);
  IF array_length(_ids,1) IS NULL THEN RETURN NEW; END IF;
  SELECT b.id, cm.name INTO _clash FROM public.bookings b
  JOIN public.club_members cm ON cm.id = ANY(_ids) AND cm.id IN (b.club_member_id, b.opponent_member_id)
  WHERE b.id <> NEW.id AND b.status = 'active' AND b.date = NEW.date
    AND b.booking_type IS DISTINCT FROM 'ops'
    AND (NOT COALESCE(_allow,false) OR b.court_id=NEW.court_id)
    AND b.start_time < NEW.end_time AND b.end_time > NEW.start_time LIMIT 1;
  IF FOUND THEN RAISE EXCEPTION '% is already booked on another court at this time.', _clash.name USING ERRCODE = 'P0001'; END IF;
  RETURN NEW;
END $$;
COMMENT ON FUNCTION public.guard_player_double_booking() IS 'Club opt-in permits participant overlap on different courts, never same-court occupancy. Ops is not participation.';
DO $patch$
DECLARE _def text; _new text;
BEGIN
 SELECT pg_get_functiondef(p.oid) INTO STRICT _def FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='mobile_booking_assert_ready';
 _new := replace(_def, 'IF EXISTS (SELECT 1 FROM public.bookings b WHERE b.club_id=p_club_id AND b.date=p_date AND COALESCE(b.status,''active'')=''active''', 'IF NOT COALESCE(v_club.allow_simultaneous_court_bookings,false) AND EXISTS (SELECT 1 FROM public.bookings b WHERE b.club_id=p_club_id AND b.date=p_date AND COALESCE(b.status,''active'')=''active''');
 _new := replace(_new, 'IF p_opponent_member_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.bookings b WHERE b.club_id=p_club_id AND b.date=p_date AND COALESCE(b.status,''active'')=''active''', 'IF p_opponent_member_id IS NOT NULL AND NOT COALESCE(v_club.allow_simultaneous_court_bookings,false) AND EXISTS (SELECT 1 FROM public.bookings b WHERE b.club_id=p_club_id AND b.date=p_date AND COALESCE(b.status,''active'')=''active''');
 -- Only overlap checks may change; restore the adjacent-slot checks verbatim.
 _new := replace(_new, 'IF NOT COALESCE(v_club.allow_simultaneous_court_bookings,false) AND EXISTS (SELECT 1 FROM public.bookings b WHERE b.club_id=p_club_id AND b.date=p_date AND COALESCE(b.status,''active'')=''active''
      AND', 'IF EXISTS (SELECT 1 FROM public.bookings b WHERE b.club_id=p_club_id AND b.date=p_date AND COALESCE(b.status,''active'')=''active''
      AND');
 _new := replace(_new, 'IF p_opponent_member_id IS NOT NULL AND NOT COALESCE(v_club.allow_simultaneous_court_bookings,false) AND EXISTS (SELECT 1 FROM public.bookings b WHERE b.club_id=p_club_id AND b.date=p_date AND COALESCE(b.status,''active'')=''active''
      AND', 'IF p_opponent_member_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.bookings b WHERE b.club_id=p_club_id AND b.date=p_date AND COALESCE(b.status,''active'')=''active''
      AND');
 IF _new=_def THEN RAISE EXCEPTION 'Expected mobile overlap checks not found'; END IF;
 EXECUTE _new;
 SELECT pg_get_functiondef(p.oid) INTO STRICT _def FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='mobile_booking_availability';
 _new := replace(_def, '''blockBackToBack'',COALESCE(v_club.block_back_to_back_bookings,false)', '''allowSimultaneousCourtBookings'',COALESCE(v_club.allow_simultaneous_court_bookings,false),''blockBackToBack'',COALESCE(v_club.block_back_to_back_bookings,false)');
 IF _new=_def THEN RAISE EXCEPTION 'Expected mobile policy not found'; END IF;
 EXECUTE _new;
END $patch$;