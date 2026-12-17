CREATE OR REPLACE FUNCTION public.assign_club_member_number()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _next text;
BEGIN
  -- A visitor an organiser typed in for an event only shares in that event; he is not part of the club and gets no number.
  IF COALESCE(NEW.join_source, '') = 'event_guest' THEN
    NEW.club_member_number := NULL;
    RETURN NEW;
  END IF;

  IF NEW.club_member_number IS NOT NULL AND NEW.club_member_number <> '' THEN
    RETURN NEW;
  END IF;

  -- Clubs on their own plain numeric series keep an empty prefix.
  UPDATE public.clubs
  SET member_number_prefix = public.default_member_number_prefix(name, subdomain)
  WHERE id = NEW.club_id AND COALESCE(member_number_prefix, '') = ''
    AND NOT member_number_plain;

  _next := public.get_next_member_number(NEW.club_id);
  IF _next IS NOT NULL AND _next <> '' THEN
    NEW.club_member_number := _next;
  END IF;

  RETURN NEW;
END;
$function$;