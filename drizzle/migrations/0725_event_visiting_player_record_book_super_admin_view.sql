-- Owner rule (Willem, 17 Dec 2026): Super Admin may view the organiser's record book to check it; only the organiser writes.
CREATE OR REPLACE FUNCTION public.event_guest_ledger(_event_id uuid)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE ce public.club_events; v_players jsonb; v_owner uuid; v_is_owner boolean;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Please log in again'; END IF;
  SELECT * INTO ce FROM public.club_events WHERE id = _event_id;
  v_is_owner := ce.id IS NOT NULL AND ce.created_by = auth.uid();
  IF ce.id IS NULL OR NOT (v_is_owner OR public.is_platform_admin(auth.uid())) THEN
    RETURN jsonb_build_object('organiser', false, 'can_edit', false, 'players', '[]'::jsonb);
  END IF;
  v_owner := ce.created_by;
  WITH my_events AS (
    SELECT e.id, e.title FROM public.club_events e WHERE e.club_id = ce.club_id AND e.created_by = v_owner
  ), lines AS (
    SELECT s.guest_member_id AS gm, s.guest_name AS name, s.home_club_name AS club, 'share'::text AS kind, s.id,
           s.occurrence_date AS day, s.amount, me.title AS label, NULL::text AS method, NULL::text AS note, s.created_at
    FROM public.club_event_light_guest_shares s JOIN my_events me ON me.id = s.event_id
    WHERE s.guest_member_id IS NOT NULL
    UNION ALL
    SELECT p.guest_member_id, p.guest_name, p.home_club_name, 'payment', p.id, p.paid_on, p.amount, NULL, p.method, p.note, p.created_at
    FROM public.club_event_guest_payments p
    WHERE p.organiser_user_id = v_owner AND p.club_id = ce.club_id
  ), people AS (
    SELECT g.guest_member_id AS gm, g.guest_name AS name, g.home_club_name AS club
    FROM public.club_event_guests g WHERE g.event_id = ce.id
    UNION
    SELECT DISTINCT ON (l.gm) l.gm, l.name, l.club FROM lines l
    WHERE l.gm NOT IN (SELECT g.guest_member_id FROM public.club_event_guests g WHERE g.event_id = ce.id)
    ORDER BY 1
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'guest_member_id', p.gm, 'name', p.name, 'club_name', p.club,
      'lines', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', l.id, 'kind', l.kind, 'date', l.day, 'amount', l.amount,
                 'label', l.label, 'method', l.method, 'note', l.note) ORDER BY l.day, l.created_at)
               FROM lines l WHERE l.gm = p.gm), '[]'::jsonb)
    ) ORDER BY p.name), '[]'::jsonb)
  INTO v_players FROM people p;
  RETURN jsonb_build_object('organiser', true, 'can_edit', v_is_owner, 'players', v_players);
END $function$;