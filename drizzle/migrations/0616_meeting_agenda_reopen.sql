CREATE OR REPLACE FUNCTION public.meeting_reopen_agenda(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m club_meetings;
BEGIN
  SELECT * INTO m FROM club_meetings WHERE id = p_id FOR UPDATE;
  IF m.id IS NULL OR NOT public.can_sign_club_minutes(m.club_id) THEN RAISE EXCEPTION 'Only the Chairman can reopen a finalised agenda'; END IF;
  IF m.agenda_finalized_at IS NULL THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM club_meeting_minutes WHERE meeting_id = p_id AND status = 'signed') THEN
    RAISE EXCEPTION 'The minutes of this meeting are signed; the agenda can no longer be reopened';
  END IF;
  UPDATE club_meetings SET agenda_finalized_at = NULL, agenda_finalized_by = NULL, updated_at = now() WHERE id = p_id;
  INSERT INTO club_meeting_events (club_id, meeting_id, kind) VALUES (m.club_id, p_id, 'agenda_reopened');
END $$;
REVOKE EXECUTE ON FUNCTION public.meeting_reopen_agenda(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.meeting_reopen_agenda(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.agm_reopen_agenda(p_ballot_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b agm_ballots;
BEGIN
  SELECT * INTO b FROM agm_ballots WHERE id = p_ballot_id FOR UPDATE;
  IF b.id IS NULL OR NOT public.can_sign_club_minutes(b.club_id) THEN RAISE EXCEPTION 'Only the Chairman can reopen a finalised agenda'; END IF;
  IF b.status NOT IN ('draft', 'open') THEN RAISE EXCEPTION 'This AGM is done; its agenda can no longer be changed'; END IF;
  IF b.agenda_finalized_at IS NULL THEN RETURN; END IF;
  UPDATE agm_ballots SET agenda_finalized_at = NULL, agenda_finalized_by = NULL WHERE id = b.id;
  INSERT INTO club_meeting_events (club_id, kind, note) VALUES (b.club_id, 'agm_agenda_reopened', b.id::text);
END $$;
REVOKE EXECUTE ON FUNCTION public.agm_reopen_agenda(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.agm_reopen_agenda(uuid) TO authenticated, service_role;