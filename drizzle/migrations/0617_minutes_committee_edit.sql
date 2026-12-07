CREATE OR REPLACE FUNCTION public.can_edit_club_minutes(p_club uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND p_club IS NOT NULL AND (public.can_manage_club_meetings(p_club) OR public.can_use_club_approvals(p_club))
$$;
REVOKE EXECUTE ON FUNCTION public.can_edit_club_minutes(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.can_edit_club_minutes(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.meeting_context(p_club uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.can_use_club_approvals(p_club) AND NOT public.can_manage_club_meetings(p_club) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  RETURN jsonb_build_object(
    'can_manage', public.can_manage_club_meetings(p_club),
    'can_edit_minutes', public.can_edit_club_minutes(p_club),
    'can_sign', public.can_sign_club_minutes(p_club),
    'has_chairman', public.club_has_chairman(p_club),
    'my_name', (SELECT name FROM club_members WHERE id = public._meeting_my_member(p_club)));
END $$;

CREATE OR REPLACE FUNCTION public.meeting_minutes_save(p_club uuid, p_meeting uuid, p_ballot uuid, p_content jsonb, p_members_visible boolean, p_approved_on date)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid; v_status text; v_new boolean := false; v_manager boolean := public.can_manage_club_meetings(p_club);
BEGIN
  IF NOT public.can_edit_club_minutes(p_club) THEN RAISE EXCEPTION 'Only committee members can edit minutes'; END IF;
  IF (p_meeting IS NOT NULL) = (p_ballot IS NOT NULL) THEN RAISE EXCEPTION 'Choose one meeting'; END IF;
  IF p_meeting IS NOT NULL AND NOT EXISTS (SELECT 1 FROM club_meetings WHERE id = p_meeting AND club_id = p_club) THEN RAISE EXCEPTION 'Meeting not found'; END IF;
  IF p_ballot IS NOT NULL AND NOT EXISTS (SELECT 1 FROM agm_ballots WHERE id = p_ballot AND club_id = p_club AND runoff_parent_id IS NULL) THEN RAISE EXCEPTION 'AGM not found'; END IF;
  IF jsonb_typeof(p_content) IS DISTINCT FROM 'object' OR octet_length(p_content::text) > 400000 THEN RAISE EXCEPTION 'The minutes are empty or too long'; END IF;
  SELECT id, status INTO v_id, v_status FROM club_meeting_minutes
   WHERE (p_meeting IS NOT NULL AND meeting_id = p_meeting) OR (p_ballot IS NOT NULL AND agm_ballot_id = p_ballot) FOR UPDATE;
  IF v_status = 'signed' THEN RAISE EXCEPTION 'These minutes are signed and can no longer be changed'; END IF;
  IF v_id IS NULL THEN
    IF NOT v_manager THEN RAISE EXCEPTION 'Only the Secretary, Chairman or a club admin can generate the minutes'; END IF;
    INSERT INTO club_meeting_minutes (club_id, meeting_id, agm_ballot_id, content, members_visible, approved_on)
    VALUES (p_club, p_meeting, p_ballot, p_content, COALESCE(p_members_visible, p_ballot IS NOT NULL), p_approved_on) RETURNING id INTO v_id;
    v_new := true;
  ELSIF v_manager THEN
    UPDATE club_meeting_minutes SET content = p_content, members_visible = COALESCE(p_members_visible, members_visible),
      approved_on = p_approved_on, updated_at = now() WHERE id = v_id;
  ELSE
    -- Other committee members change the wording only; visibility and the approval date stay with the managers.
    UPDATE club_meeting_minutes SET content = p_content, updated_at = now() WHERE id = v_id;
  END IF;
  INSERT INTO club_meeting_events (club_id, meeting_id, minutes_id, kind) VALUES (p_club, p_meeting, v_id, CASE WHEN v_new THEN 'minutes_created' ELSE 'minutes_saved' END);
  RETURN v_id;
END $$;