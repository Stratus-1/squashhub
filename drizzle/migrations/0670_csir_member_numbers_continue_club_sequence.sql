ALTER TABLE public.clubs ADD COLUMN IF NOT EXISTS member_number_plain boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.clubs.member_number_plain IS 'Club uses its own plain numeric member numbers: no prefix is defaulted and new numbers continue after the highest numeric number.';

CREATE OR REPLACE FUNCTION public.assign_club_member_number()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _next text;
BEGIN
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

CREATE OR REPLACE FUNCTION public.get_next_member_number(_club_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _prefix text;
  _length integer;
  _start integer;
  _max_num integer;
  _next_num integer;
  _result text;
BEGIN
  SELECT
    CASE WHEN member_number_plain THEN '' ELSE COALESCE(member_number_prefix, '') END,
    COALESCE(member_number_length, 4),
    COALESCE(member_number_start, 1)
  INTO _prefix, _length, _start
  FROM public.clubs
  WHERE id = _club_id;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(MAX(
    CASE
      WHEN _prefix = '' THEN
        CASE WHEN club_member_number ~ '^\d{1,9}$' THEN club_member_number::integer ELSE NULL END
      WHEN club_member_number LIKE _prefix || '%' THEN
        CASE WHEN substring(club_member_number FROM length(_prefix) + 1) ~ '^\d{1,9}$'
             THEN substring(club_member_number FROM length(_prefix) + 1)::integer
             ELSE NULL END
      ELSE NULL
    END
  ), _start - 1)
  INTO _max_num
  FROM public.club_members
  WHERE club_id = _club_id
    AND club_member_number IS NOT NULL;

  _next_num := _max_num + 1;
  IF _next_num < _start THEN
    _next_num := _start;
  END IF;

  _result := _prefix || lpad(_next_num::text, GREATEST(_length, length(_next_num::text)), '0');
  RETURN _result;
END;
$function$;

UPDATE public.clubs
SET member_number_plain = true, member_number_prefix = '', member_number_start = 3560
WHERE id = 'e41098d4-9b19-4fc0-a082-d43ac13ff32b';