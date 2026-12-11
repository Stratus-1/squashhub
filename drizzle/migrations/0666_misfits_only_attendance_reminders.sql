ALTER TABLE public.club_events
  ADD COLUMN IF NOT EXISTS attendance_reminder_enabled boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.club_events.attendance_reminder_enabled IS
  'In-app post-event attendance reminders; currently enabled only for MisFits Doubles by owner decision.';

UPDATE public.club_events
SET attendance_reminder_enabled = (id = '307d11f7-d778-4051-95f1-9599cc631ec6')
WHERE attendance_reminder_enabled IS DISTINCT FROM (id = '307d11f7-d778-4051-95f1-9599cc631ec6');

-- Remove only the unintended MF Fridays reminder created by migration 0665.
DELETE FROM public.notifications
WHERE id = 'd3693a2c-b0bb-4b22-b7a1-4ca389779d64'
  AND data->>'event_light_instance_id' = '9a533183-7f75-4531-9f2e-c5cef3a91b96';

UPDATE public.club_event_instances
SET attendance_notice_sent_at = NULL
WHERE id = '9a533183-7f75-4531-9f2e-c5cef3a91b96'
  AND event_id = 'c4897c72-0be1-4dd3-8e3c-d18d11388a43';

CREATE OR REPLACE FUNCTION public._notify_event_light_attendance(_instance_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_event record;
  v_total numeric;
  v_active integer;
  v_member_id uuid;
BEGIN
  SELECT
    ce.id AS event_id,
    ce.created_by,
    ce.title,
    i.instance_date
  INTO v_event
  FROM public.club_event_instances i
  JOIN public.club_events ce ON ce.id = i.event_id
  WHERE i.id = _instance_id
    AND ce.light_fee_split = 'attendees'
    AND ce.attendance_reminder_enabled
    AND ce.created_by IS NOT NULL
    AND i.instance_date >= DATE '2026-12-11'
    AND ((i.instance_date + ce.end_time) AT TIME ZONE 'Africa/Johannesburg') <= now()
    AND i.attendance_notice_sent_at IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.club_event_light_settlements s
      WHERE s.instance_id = i.id
    );

  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT
    COALESCE(SUM(s.fee_charged) FILTER (WHERE s.status = 'completed'), 0),
    COUNT(*) FILTER (WHERE s.status = 'active')
  INTO v_total, v_active
  FROM public._event_instance_light_sessions(_instance_id) s;

  IF v_total <= 0 OR v_active > 0 THEN
    RETURN;
  END IF;

  SELECT m.id INTO v_member_id
  FROM public.club_members m
  WHERE m.club_id = (SELECT ce.club_id FROM public.club_events ce WHERE ce.id = v_event.event_id)
    AND m.user_id = v_event.created_by
    AND m.status::text = 'active'
  ORDER BY m.joined_at
  LIMIT 1;

  UPDATE public.club_event_instances
  SET attendance_notice_sent_at = now()
  WHERE id = _instance_id
    AND attendance_notice_sent_at IS NULL;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  INSERT INTO public.notifications
    (user_id, club_member_id, title, message, type, url, data)
  VALUES
    (
      v_event.created_by,
      v_member_id,
      'Confirm who played',
      v_event.title || ' · ' || to_char(v_event.instance_date, 'DD Mon YYYY')
        || ': select everyone who played to share the R'
        || to_char(v_total, 'FM999999990.00')
        || ' court-light fee. No one has been charged yet.',
      'event',
      '/events',
      jsonb_build_object(
        'event_id', v_event.event_id,
        'event_light_instance_id', _instance_id,
        'occurrence_date', v_event.instance_date,
        'suppress_email', true,
        'suppress_push', true
      )
    );
END;
$function$;

REVOKE ALL ON FUNCTION public._notify_event_light_attendance(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._notify_event_light_attendance(uuid) TO service_role;