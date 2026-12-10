CREATE OR REPLACE FUNCTION public.notify_booked_for_member()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_booker text; v_court text;
BEGIN
  IF NEW.booked_by_member_id IS NULL OR NEW.club_member_id IS NULL THEN RETURN NEW; END IF;
  SELECT name INTO v_booker FROM public.club_members WHERE id = NEW.booked_by_member_id;
  SELECT name INTO v_court FROM public.courts WHERE id = NEW.court_id;
  INSERT INTO public.notifications (club_member_id, user_id, title, message, type, url, data)
  VALUES (NEW.club_member_id,
    COALESCE(NEW.user_id, '00000000-0000-0000-0000-000000000000'),
    'Court booked for you',
    COALESCE(v_booker, 'A committee member') || ' booked ' || COALESCE(v_court, 'a court') || ' for you on ' || NEW.date::text || ' at ' || substring(NEW.start_time::text from 1 for 5),
    'booking', '/bookings?date=' || NEW.date::text, public.booking_notice_data(NEW));
  RETURN NEW;
END $function$;