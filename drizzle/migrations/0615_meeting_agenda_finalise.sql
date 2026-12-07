ALTER TABLE public.club_meetings ADD COLUMN agenda_finalized_at timestamptz, ADD COLUMN agenda_finalized_by uuid;
ALTER TABLE public.agm_ballots ADD COLUMN agenda_finalized_at timestamptz, ADD COLUMN agenda_finalized_by uuid;

CREATE OR REPLACE FUNCTION public.meeting_finalize_agenda(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m club_meetings;
BEGIN
  SELECT * INTO m FROM club_meetings WHERE id = p_id FOR UPDATE;
  IF m.id IS NULL OR NOT public.can_manage_club_meetings(m.club_id) THEN RAISE EXCEPTION 'Only the Secretary, Chairman or a club admin can finalise the agenda'; END IF;
  IF m.agenda_finalized_at IS NOT NULL THEN RETURN; END IF;
  IF jsonb_array_length(COALESCE(m.agenda, '[]'::jsonb)) = 0 THEN RAISE EXCEPTION 'Add at least one agenda point before finalising'; END IF;
  UPDATE club_meetings SET agenda_finalized_at = now(), agenda_finalized_by = auth.uid(), updated_at = now() WHERE id = p_id;
  INSERT INTO club_meeting_events (club_id, meeting_id, kind) VALUES (m.club_id, p_id, 'agenda_finalized');
END $$;
REVOKE EXECUTE ON FUNCTION public.meeting_finalize_agenda(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.meeting_finalize_agenda(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.agm_finalize_agenda(p_ballot_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b agm_ballots;
BEGIN
  SELECT * INTO b FROM agm_ballots WHERE id = p_ballot_id FOR UPDATE;
  IF b.id IS NULL OR NOT public.can_manage_agm(auth.uid(), b.club_id) THEN RAISE EXCEPTION 'Not authorised'; END IF;
  IF b.status NOT IN ('draft', 'open') THEN RAISE EXCEPTION 'This AGM is done; its agenda can no longer be changed'; END IF;
  IF b.agenda_finalized_at IS NOT NULL THEN RETURN; END IF;
  IF jsonb_array_length(COALESCE(b.agenda, '[]'::jsonb)) = 0 THEN RAISE EXCEPTION 'Add at least one agenda point before finalising'; END IF;
  UPDATE agm_ballots SET agenda_finalized_at = now(), agenda_finalized_by = auth.uid() WHERE id = b.id;
  INSERT INTO club_meeting_events (club_id, kind, note) VALUES (b.club_id, 'agm_agenda_finalized', b.id::text);
END $$;
REVOKE EXECUTE ON FUNCTION public.agm_finalize_agenda(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.agm_finalize_agenda(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.meeting_save(p_club uuid, p_id uuid, p_title text, p_meeting_at timestamptz, p_venue text, p_agenda jsonb, p_documents jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid; v_title text := btrim(COALESCE(p_title, ''));
BEGIN
  IF NOT public.can_manage_club_meetings(p_club) THEN RAISE EXCEPTION 'Only the Secretary, Chairman or a club admin can manage meetings'; END IF;
  IF char_length(v_title) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'Give the meeting a title'; END IF;
  IF jsonb_typeof(COALESCE(p_agenda, '[]'::jsonb)) <> 'array' OR jsonb_array_length(COALESCE(p_agenda, '[]'::jsonb)) > 40 THEN RAISE EXCEPTION 'The agenda can have at most 40 points'; END IF;
  IF jsonb_typeof(COALESCE(p_documents, '[]'::jsonb)) <> 'array' OR jsonb_array_length(COALESCE(p_documents, '[]'::jsonb)) > 60 THEN RAISE EXCEPTION 'Too many files'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(p_documents, '[]'::jsonb)) d
     WHERE COALESCE(d->>'path', '') NOT LIKE p_club::text || '/files/%' OR COALESCE(d->>'name', '') = '') THEN
    RAISE EXCEPTION 'A file does not belong to this club';
  END IF;
  IF p_id IS NULL THEN
    INSERT INTO club_meetings (club_id, title, meeting_at, venue, agenda, documents)
    VALUES (p_club, v_title, p_meeting_at, left(btrim(COALESCE(p_venue, '')), 200), COALESCE(p_agenda, '[]'::jsonb), COALESCE(p_documents, '[]'::jsonb))
    RETURNING id INTO v_id;
    INSERT INTO club_meeting_events (club_id, meeting_id, kind) VALUES (p_club, v_id, 'meeting_created');
  ELSE
    IF EXISTS (SELECT 1 FROM club_meeting_minutes WHERE meeting_id = p_id AND status = 'signed') THEN
      RAISE EXCEPTION 'The minutes of this meeting are signed; the meeting can no longer be changed';
    END IF;
    IF EXISTS (SELECT 1 FROM club_meetings WHERE id = p_id AND club_id = p_club AND agenda_finalized_at IS NOT NULL) THEN
      RAISE EXCEPTION 'The agenda of this meeting is final and can no longer be changed';
    END IF;
    UPDATE club_meetings SET title = v_title, meeting_at = p_meeting_at, venue = left(btrim(COALESCE(p_venue, '')), 200),
      agenda = COALESCE(p_agenda, '[]'::jsonb), documents = COALESCE(p_documents, '[]'::jsonb), updated_at = now()
    WHERE id = p_id AND club_id = p_club RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Meeting not found'; END IF;
  END IF;
  RETURN v_id;
END $$;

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
    -- A sub-point belongs to the main point above it, so the first point is always a main point.
    clean := clean || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'id', it->>'id', 'title', trim(it->>'title'), 'note', nullif(trim(coalesce(it->>'note','')), ''),
      'sub', CASE WHEN it->'sub' = 'true'::jsonb AND jsonb_array_length(clean) > 0 THEN true END)));
  END LOOP;
  -- A finalised agenda is locked; saving the meeting details with the unchanged agenda stays allowed.
  IF b.agenda_finalized_at IS NOT NULL THEN
    IF clean IS DISTINCT FROM COALESCE(b.agenda, '[]'::jsonb) THEN RAISE EXCEPTION 'The agenda is final and can no longer be changed'; END IF;
    RETURN;
  END IF;
  UPDATE agm_ballots SET agenda = clean WHERE id = b.id;
END $function$;