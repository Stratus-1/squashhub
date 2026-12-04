CREATE OR REPLACE FUNCTION public.agm_update_agenda(p_ballot_id uuid, p_agenda jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE b agm_ballots; a jsonb := coalesce(p_agenda, '[]'::jsonb); it jsonb; clean jsonb := '[]'::jsonb; seen text[] := '{}';
BEGIN
  SELECT * INTO b FROM agm_ballots WHERE id = p_ballot_id;
  IF b.id IS NULL OR NOT public.can_manage_agm(auth.uid(), b.club_id) THEN RAISE EXCEPTION 'Not authorised'; END IF;
  IF b.status = 'completed' THEN RAISE EXCEPTION 'This AGM is done; its agenda can no longer be changed'; END IF;
  IF jsonb_typeof(a) <> 'array' THEN RAISE EXCEPTION 'Invalid agenda'; END IF;
  IF jsonb_array_length(a) > 40 THEN RAISE EXCEPTION 'An agenda can have at most 40 points'; END IF;
  FOR it IN SELECT * FROM jsonb_array_elements(a) LOOP
    IF jsonb_typeof(it) <> 'object' OR coalesce(trim(it->>'id'),'') = '' OR length(it->>'id') > 64 THEN RAISE EXCEPTION 'Invalid agenda point'; END IF;
    IF (it->>'id') = ANY(seen) THEN RAISE EXCEPTION 'Invalid agenda point'; END IF;
    seen := seen || (it->>'id');
    IF coalesce(trim(it->>'title'),'') = '' THEN RAISE EXCEPTION 'Every agenda point needs a description'; END IF;
    IF length(it->>'title') > 200 OR length(coalesce(it->>'note','')) > 500 THEN RAISE EXCEPTION 'An agenda point is too long'; END IF;
    clean := clean || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'id', it->>'id', 'title', trim(it->>'title'), 'note', nullif(trim(coalesce(it->>'note','')), ''))));
  END LOOP;
  UPDATE agm_ballots SET agenda = clean WHERE id = b.id;
END $function$;