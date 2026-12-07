CREATE TABLE public.club_meetings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'committee',
  title text NOT NULL,
  meeting_at timestamptz,
  venue text NOT NULL DEFAULT '',
  agenda jsonb NOT NULL DEFAULT '[]'::jsonb,
  documents jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX club_meetings_club_idx ON public.club_meetings (club_id, meeting_at DESC);
GRANT SELECT ON public.club_meetings TO authenticated;
GRANT ALL ON public.club_meetings TO service_role;
ALTER TABLE public.club_meetings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Committee reads meetings" ON public.club_meetings FOR SELECT TO authenticated USING (public.can_use_club_approvals(club_id));

CREATE TABLE public.club_meeting_minutes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  meeting_id uuid UNIQUE REFERENCES public.club_meetings(id) ON DELETE CASCADE,
  agm_ballot_id uuid UNIQUE REFERENCES public.agm_ballots(id) ON DELETE RESTRICT,
  content jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'draft',
  members_visible boolean NOT NULL DEFAULT false,
  approved_on date,
  draft_circulated_at timestamptz,
  signed_by_member_id uuid,
  signed_name text,
  signature_path text,
  signed_at timestamptz,
  document_id uuid,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT club_meeting_minutes_one_parent CHECK ((meeting_id IS NOT NULL) <> (agm_ballot_id IS NOT NULL)),
  CONSTRAINT club_meeting_minutes_status CHECK (status IN ('draft','awaiting_signature','signed'))
);
CREATE INDEX club_meeting_minutes_club_idx ON public.club_meeting_minutes (club_id);
GRANT SELECT ON public.club_meeting_minutes TO authenticated;
GRANT ALL ON public.club_meeting_minutes TO service_role;
ALTER TABLE public.club_meeting_minutes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Committee reads minutes" ON public.club_meeting_minutes FOR SELECT TO authenticated USING (public.can_use_club_approvals(club_id));

CREATE TABLE public.club_meeting_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id uuid NOT NULL,
  meeting_id uuid,
  minutes_id uuid,
  kind text NOT NULL,
  note text,
  actor_user_id uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX club_meeting_events_minutes_idx ON public.club_meeting_events (minutes_id, created_at);
GRANT SELECT ON public.club_meeting_events TO authenticated;
GRANT ALL ON public.club_meeting_events TO service_role;
ALTER TABLE public.club_meeting_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Committee reads meeting history" ON public.club_meeting_events FOR SELECT TO authenticated USING (public.can_use_club_approvals(club_id));

-- Recordings: no client access at all (the transcript stays server-side); read through meeting_recordings_list.
CREATE TABLE public.club_meeting_recordings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  minutes_id uuid NOT NULL REFERENCES public.club_meeting_minutes(id) ON DELETE CASCADE,
  agenda_item_id text,
  path text NOT NULL,
  file_name text NOT NULL DEFAULT '',
  mime_type text,
  size_bytes bigint,
  status text NOT NULL DEFAULT 'uploaded',
  error text,
  transcript text,
  draft jsonb,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  CONSTRAINT club_meeting_recordings_status CHECK (status IN ('uploaded','processing','drafted','applied','failed'))
);
CREATE INDEX club_meeting_recordings_minutes_idx ON public.club_meeting_recordings (minutes_id, created_at);
GRANT ALL ON public.club_meeting_recordings TO service_role;
ALTER TABLE public.club_meeting_recordings ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.can_manage_club_meetings(p_club uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND p_club IS NOT NULL AND (
    public.is_club_admin(auth.uid(), p_club)
    OR public.is_platform_admin(auth.uid())
    OR EXISTS (SELECT 1 FROM club_members m
      WHERE m.club_id = p_club AND m.user_id = auth.uid() AND COALESCE(m.status::text, 'active') = 'active'
        AND public._approval_member_offices(m.id, p_club) ~ '(^|, )(chairman|secretary)(,|$)'))
$$;

CREATE OR REPLACE FUNCTION public.can_sign_club_minutes(p_club uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND p_club IS NOT NULL AND (
    public.is_club_chairman_strict(auth.uid(), p_club)
    OR (NOT public.club_has_chairman(p_club) AND EXISTS (SELECT 1 FROM club_members m
      WHERE m.club_id = p_club AND m.user_id = auth.uid() AND m.role::text = 'admin' AND COALESCE(m.status::text, 'active') = 'active')))
$$;

CREATE OR REPLACE FUNCTION public._meeting_my_member(p_club uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT m.id FROM club_members m WHERE m.club_id = p_club AND m.user_id = auth.uid()
  ORDER BY (COALESCE(public._approval_member_offices(m.id, p_club), '') ~ 'chairman') DESC, (m.role::text = 'admin') DESC, m.id LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.meeting_context(p_club uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.can_use_club_approvals(p_club) AND NOT public.can_manage_club_meetings(p_club) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  RETURN jsonb_build_object(
    'can_manage', public.can_manage_club_meetings(p_club),
    'can_sign', public.can_sign_club_minutes(p_club),
    'has_chairman', public.club_has_chairman(p_club),
    'my_name', (SELECT name FROM club_members WHERE id = public._meeting_my_member(p_club)));
END $$;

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
    UPDATE club_meetings SET title = v_title, meeting_at = p_meeting_at, venue = left(btrim(COALESCE(p_venue, '')), 200),
      agenda = COALESCE(p_agenda, '[]'::jsonb), documents = COALESCE(p_documents, '[]'::jsonb), updated_at = now()
    WHERE id = p_id AND club_id = p_club RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Meeting not found'; END IF;
  END IF;
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION public.meeting_delete(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_club uuid;
BEGIN
  SELECT club_id INTO v_club FROM club_meetings WHERE id = p_id;
  IF v_club IS NULL OR NOT public.can_manage_club_meetings(v_club) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF EXISTS (SELECT 1 FROM club_meeting_minutes WHERE meeting_id = p_id AND status = 'signed') THEN
    RAISE EXCEPTION 'A meeting with signed minutes cannot be removed';
  END IF;
  DELETE FROM club_meetings WHERE id = p_id;
  INSERT INTO club_meeting_events (club_id, meeting_id, kind) VALUES (v_club, p_id, 'meeting_removed');
END $$;

-- AGMs of the club for the committee (the ballot rows themselves stay readable only to AGM managers).
CREATE OR REPLACE FUNCTION public.meeting_agm_list(p_club uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.can_use_club_approvals(p_club) AND NOT public.can_manage_club_meetings(p_club) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  RETURN COALESCE((SELECT jsonb_agg(jsonb_build_object('id', b.id, 'title', b.title, 'status', b.status, 'meeting_at', b.meeting_at,
      'meeting_venue', b.meeting_venue, 'agenda', COALESCE(b.agenda, '[]'::jsonb), 'documents', COALESCE(b.documents, '[]'::jsonb),
      'completed_at', b.completed_at, 'created_at', b.created_at,
      'can_edit', public.can_manage_agm(auth.uid(), b.club_id) AND b.status <> 'completed') ORDER BY b.created_at DESC)
    FROM agm_ballots b WHERE b.club_id = p_club AND b.runoff_parent_id IS NULL), '[]'::jsonb);
END $$;

CREATE OR REPLACE FUNCTION public.meeting_minutes_save(p_club uuid, p_meeting uuid, p_ballot uuid, p_content jsonb, p_members_visible boolean, p_approved_on date)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid; v_status text; v_new boolean := false;
BEGIN
  IF NOT public.can_manage_club_meetings(p_club) THEN RAISE EXCEPTION 'Only the Secretary, Chairman or a club admin can edit minutes'; END IF;
  IF (p_meeting IS NOT NULL) = (p_ballot IS NOT NULL) THEN RAISE EXCEPTION 'Choose one meeting'; END IF;
  IF p_meeting IS NOT NULL AND NOT EXISTS (SELECT 1 FROM club_meetings WHERE id = p_meeting AND club_id = p_club) THEN RAISE EXCEPTION 'Meeting not found'; END IF;
  IF p_ballot IS NOT NULL AND NOT EXISTS (SELECT 1 FROM agm_ballots WHERE id = p_ballot AND club_id = p_club AND runoff_parent_id IS NULL) THEN RAISE EXCEPTION 'AGM not found'; END IF;
  IF jsonb_typeof(p_content) IS DISTINCT FROM 'object' OR octet_length(p_content::text) > 400000 THEN RAISE EXCEPTION 'The minutes are empty or too long'; END IF;
  SELECT id, status INTO v_id, v_status FROM club_meeting_minutes
   WHERE (p_meeting IS NOT NULL AND meeting_id = p_meeting) OR (p_ballot IS NOT NULL AND agm_ballot_id = p_ballot) FOR UPDATE;
  IF v_status = 'signed' THEN RAISE EXCEPTION 'These minutes are signed and can no longer be changed'; END IF;
  IF v_id IS NULL THEN
    INSERT INTO club_meeting_minutes (club_id, meeting_id, agm_ballot_id, content, members_visible, approved_on)
    VALUES (p_club, p_meeting, p_ballot, p_content, COALESCE(p_members_visible, p_ballot IS NOT NULL), p_approved_on) RETURNING id INTO v_id;
    v_new := true;
  ELSE
    UPDATE club_meeting_minutes SET content = p_content, members_visible = COALESCE(p_members_visible, members_visible),
      approved_on = p_approved_on, updated_at = now() WHERE id = v_id;
  END IF;
  INSERT INTO club_meeting_events (club_id, meeting_id, minutes_id, kind) VALUES (p_club, p_meeting, v_id, CASE WHEN v_new THEN 'minutes_created' ELSE 'minutes_saved' END);
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION public.meeting_minutes_set_status(p_minutes uuid, p_status text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m club_meeting_minutes%ROWTYPE;
BEGIN
  SELECT * INTO m FROM club_meeting_minutes WHERE id = p_minutes FOR UPDATE;
  IF m.id IS NULL OR NOT public.can_manage_club_meetings(m.club_id) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF m.status = 'signed' THEN RAISE EXCEPTION 'These minutes are signed and can no longer be changed'; END IF;
  IF p_status NOT IN ('draft', 'awaiting_signature') THEN RAISE EXCEPTION 'Unknown status'; END IF;
  IF p_status = 'awaiting_signature' AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(m.content->'sections', '[]'::jsonb)) s WHERE btrim(COALESCE(s->>'text', '')) <> '') THEN
    RAISE EXCEPTION 'Write the minutes before sending them for signature';
  END IF;
  UPDATE club_meeting_minutes SET status = p_status, updated_at = now() WHERE id = p_minutes;
  INSERT INTO club_meeting_events (club_id, meeting_id, minutes_id, kind) VALUES (m.club_id, m.meeting_id, m.id, 'status_' || p_status);
END $$;

-- Files the minutes PDF in the club's Documents under the standard "Meeting minutes" category (one row per minutes).
CREATE OR REPLACE FUNCTION public._meeting_minutes_doc(p_minutes uuid, p_title text, p_path text, p_name text, p_size bigint, p_visible boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m club_meeting_minutes%ROWTYPE; v_cat uuid; v_doc uuid; v_date date; v_ref text := 'minutes:' || p_minutes::text;
BEGIN
  SELECT * INTO m FROM club_meeting_minutes WHERE id = p_minutes;
  IF COALESCE(p_path, '') NOT LIKE m.club_id::text || '/library/minutes/%' THEN RAISE EXCEPTION 'The minutes file does not belong to this club'; END IF;
  IF char_length(btrim(COALESCE(p_title, ''))) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'Give the minutes a title'; END IF;
  SELECT id INTO v_cat FROM club_document_categories WHERE club_id = m.club_id AND standard_key = 'minutes' LIMIT 1;
  IF v_cat IS NULL THEN
    INSERT INTO club_document_categories (club_id, name, standard_key, sort_order, members_visible)
    VALUES (m.club_id, 'Meeting minutes', 'minutes', 40, true) RETURNING id INTO v_cat;
  END IF;
  v_date := COALESCE((SELECT (meeting_at AT TIME ZONE 'Africa/Johannesburg')::date FROM club_meetings WHERE id = m.meeting_id),
                     (SELECT (meeting_at AT TIME ZONE 'Africa/Johannesburg')::date FROM agm_ballots WHERE id = m.agm_ballot_id));
  SELECT id INTO v_doc FROM club_documents WHERE club_id = m.club_id AND source_ref = v_ref LIMIT 1;
  IF v_doc IS NULL THEN
    INSERT INTO club_documents (club_id, category_id, title, file_path, file_name, mime_type, size_bytes, members_visible, uploaded_by, source_ref, document_date)
    VALUES (m.club_id, v_cat, btrim(p_title), p_path, COALESCE(NULLIF(p_name, ''), 'minutes.pdf'), 'application/pdf', p_size, COALESCE(p_visible, false), auth.uid(), v_ref, v_date)
    RETURNING id INTO v_doc;
  ELSE
    UPDATE club_documents SET title = btrim(p_title), file_path = p_path, file_name = COALESCE(NULLIF(p_name, ''), 'minutes.pdf'),
      mime_type = 'application/pdf', size_bytes = p_size, members_visible = COALESCE(p_visible, false), document_date = v_date, updated_at = now()
    WHERE id = v_doc;
  END IF;
  RETURN v_doc;
END $$;

CREATE OR REPLACE FUNCTION public.meeting_minutes_publish_draft(p_minutes uuid, p_title text, p_file_path text, p_file_name text, p_size_bytes bigint)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m club_meeting_minutes%ROWTYPE; v_doc uuid;
BEGIN
  SELECT * INTO m FROM club_meeting_minutes WHERE id = p_minutes FOR UPDATE;
  IF m.id IS NULL OR NOT public.can_manage_club_meetings(m.club_id) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF m.status = 'signed' THEN RAISE EXCEPTION 'These minutes are already signed'; END IF;
  IF m.agm_ballot_id IS NULL THEN RAISE EXCEPTION 'Only AGM minutes are shared with members as a draft'; END IF;
  v_doc := public._meeting_minutes_doc(p_minutes, p_title, p_file_path, p_file_name, p_size_bytes, true);
  UPDATE club_meeting_minutes SET document_id = v_doc, draft_circulated_at = now(), updated_at = now() WHERE id = p_minutes;
  INSERT INTO club_meeting_events (club_id, meeting_id, minutes_id, kind) VALUES (m.club_id, m.meeting_id, m.id, 'draft_published');
  RETURN v_doc;
END $$;

CREATE OR REPLACE FUNCTION public.meeting_minutes_sign(p_minutes uuid, p_signature_path text, p_title text, p_file_path text, p_file_name text, p_size_bytes bigint)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m club_meeting_minutes%ROWTYPE; v_doc uuid; v_member uuid;
BEGIN
  SELECT * INTO m FROM club_meeting_minutes WHERE id = p_minutes FOR UPDATE;
  IF m.id IS NULL THEN RAISE EXCEPTION 'Minutes not found'; END IF;
  IF NOT public.can_sign_club_minutes(m.club_id) THEN RAISE EXCEPTION 'Only the Chairman can sign the minutes'; END IF;
  IF m.status = 'signed' THEN RAISE EXCEPTION 'These minutes are already signed'; END IF;
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(m.content->'sections', '[]'::jsonb)) s WHERE btrim(COALESCE(s->>'text', '')) <> '') THEN
    RAISE EXCEPTION 'There is nothing in the minutes to sign yet';
  END IF;
  IF COALESCE(p_signature_path, '') NOT LIKE m.club_id::text || '/signatures/%' THEN RAISE EXCEPTION 'Signature missing'; END IF;
  v_member := public._meeting_my_member(m.club_id);
  v_doc := public._meeting_minutes_doc(p_minutes, p_title, p_file_path, p_file_name, p_size_bytes, m.members_visible);
  UPDATE club_meeting_minutes SET status = 'signed', signed_at = now(), signed_by_member_id = v_member,
    signed_name = COALESCE((SELECT name FROM club_members WHERE id = v_member), 'Chairman'),
    signature_path = p_signature_path, document_id = v_doc, updated_at = now()
  WHERE id = p_minutes;
  INSERT INTO club_meeting_events (club_id, meeting_id, minutes_id, kind) VALUES (m.club_id, m.meeting_id, m.id, 'signed');
  RETURN v_doc;
END $$;

-- Signed minutes are final: no change and no removal.
CREATE OR REPLACE FUNCTION public.guard_signed_meeting_minutes()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF OLD.status = 'signed' THEN RAISE EXCEPTION 'Signed minutes are final and cannot be changed or removed'; END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
CREATE TRIGGER guard_signed_meeting_minutes BEFORE UPDATE OR DELETE ON public.club_meeting_minutes
  FOR EACH ROW EXECUTE FUNCTION public.guard_signed_meeting_minutes();

CREATE OR REPLACE FUNCTION public.meeting_recording_add(p_minutes uuid, p_item text, p_path text, p_name text, p_mime text, p_size bigint)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m club_meeting_minutes%ROWTYPE; v_id uuid;
BEGIN
  SELECT * INTO m FROM club_meeting_minutes WHERE id = p_minutes;
  IF m.id IS NULL OR NOT public.can_manage_club_meetings(m.club_id) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF m.status = 'signed' THEN RAISE EXCEPTION 'These minutes are signed'; END IF;
  IF COALESCE(p_path, '') NOT LIKE m.club_id::text || '/recordings/%' THEN RAISE EXCEPTION 'The recording does not belong to this club'; END IF;
  IF (SELECT count(*) FROM club_meeting_recordings WHERE minutes_id = p_minutes) >= 40 THEN RAISE EXCEPTION 'Too many recordings for one meeting'; END IF;
  INSERT INTO club_meeting_recordings (club_id, minutes_id, agenda_item_id, path, file_name, mime_type, size_bytes)
  VALUES (m.club_id, p_minutes, NULLIF(p_item, ''), p_path, left(COALESCE(p_name, ''), 200), left(p_mime, 100), p_size) RETURNING id INTO v_id;
  INSERT INTO club_meeting_events (club_id, meeting_id, minutes_id, kind) VALUES (m.club_id, m.meeting_id, m.id, 'recording_added');
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION public.meeting_recordings_list(p_minutes uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_club uuid;
BEGIN
  SELECT club_id INTO v_club FROM club_meeting_minutes WHERE id = p_minutes;
  IF v_club IS NULL OR NOT public.can_manage_club_meetings(v_club) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  RETURN COALESCE((SELECT jsonb_agg(jsonb_build_object('id', r.id, 'agenda_item_id', r.agenda_item_id, 'file_name', r.file_name,
      'size_bytes', r.size_bytes, 'status', r.status, 'error', r.error, 'draft', r.draft, 'path', r.path, 'created_at', r.created_at) ORDER BY r.created_at)
    FROM club_meeting_recordings r WHERE r.minutes_id = p_minutes), '[]'::jsonb);
END $$;

CREATE OR REPLACE FUNCTION public.meeting_recording_mark_applied(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_club uuid;
BEGIN
  SELECT club_id INTO v_club FROM club_meeting_recordings WHERE id = p_id;
  IF v_club IS NULL OR NOT public.can_manage_club_meetings(v_club) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  UPDATE club_meeting_recordings SET status = 'applied' WHERE id = p_id AND status = 'drafted';
END $$;

CREATE OR REPLACE FUNCTION public.meeting_recording_delete(p_id uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r club_meeting_recordings%ROWTYPE;
BEGIN
  SELECT * INTO r FROM club_meeting_recordings WHERE id = p_id;
  IF r.id IS NULL OR NOT public.can_manage_club_meetings(r.club_id) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF r.status = 'processing' THEN RAISE EXCEPTION 'This recording is still being written up'; END IF;
  DELETE FROM club_meeting_recordings WHERE id = p_id;
  INSERT INTO club_meeting_events (club_id, minutes_id, kind) VALUES (r.club_id, r.minutes_id, 'recording_removed');
  RETURN r.path;
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'can_manage_club_meetings(uuid)', 'can_sign_club_minutes(uuid)', '_meeting_my_member(uuid)', 'meeting_context(uuid)',
    'meeting_save(uuid, uuid, text, timestamptz, text, jsonb, jsonb)', 'meeting_delete(uuid)', 'meeting_agm_list(uuid)',
    'meeting_minutes_save(uuid, uuid, uuid, jsonb, boolean, date)', 'meeting_minutes_set_status(uuid, text)',
    '_meeting_minutes_doc(uuid, text, text, text, bigint, boolean)',
    'meeting_minutes_publish_draft(uuid, text, text, text, bigint)', 'meeting_minutes_sign(uuid, text, text, text, text, bigint)',
    'meeting_recording_add(uuid, text, text, text, text, bigint)', 'meeting_recordings_list(uuid)',
    'meeting_recording_mark_applied(uuid)', 'meeting_recording_delete(uuid)']
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    IF f LIKE '\_meeting\_minutes\_doc%' THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
    ELSE
      EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', f);
    END IF;
  END LOOP;
END $$;

-- Private committee files: agenda files and signatures for the committee, recordings only for meeting managers.
CREATE POLICY "Club meeting files read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'club-meetings' AND (
    public.can_manage_club_meetings(((storage.foldername(name))[1])::uuid)
    OR ((storage.foldername(name))[2] IN ('files', 'signatures') AND public.can_use_club_approvals(((storage.foldername(name))[1])::uuid))));
CREATE POLICY "Club meeting files upload" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'club-meetings' AND (
    public.can_manage_club_meetings(((storage.foldername(name))[1])::uuid)
    OR ((storage.foldername(name))[2] = 'signatures' AND public.can_sign_club_minutes(((storage.foldername(name))[1])::uuid))));
CREATE POLICY "Club meeting files delete" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'club-meetings' AND public.can_manage_club_meetings(((storage.foldername(name))[1])::uuid));
-- Minutes PDFs are filed in the document library by whoever manages or signs the minutes.
CREATE POLICY "Meeting minutes filed in club library" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'club-documents' AND (storage.foldername(name))[2] = 'library' AND (storage.foldername(name))[3] = 'minutes'
    AND (public.can_manage_club_meetings(((storage.foldername(name))[1])::uuid) OR public.can_sign_club_minutes(((storage.foldername(name))[1])::uuid)));