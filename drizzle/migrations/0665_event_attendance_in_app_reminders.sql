ALTER TABLE public.club_event_instances
  ADD COLUMN IF NOT EXISTS attendance_notice_sent_at timestamptz;

COMMENT ON COLUMN public.club_event_instances.attendance_notice_sent_at IS
  'When the organiser was reminded in-app to confirm who played for this occurrence.';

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

  -- Claim the occurrence before inserting. A concurrent lights-off update then
  -- finds the timestamp and cannot create a second reminder.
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
        'occurrence_date', v_event.instance_date
      )
    );
END;
$function$;

REVOKE ALL ON FUNCTION public._notify_event_light_attendance(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._notify_event_light_attendance(uuid) TO service_role;

-- The old fee-splitting trigger is now notification-only. It never submits
-- attendance or charges anyone.
CREATE OR REPLACE FUNCTION public.split_event_light_fees()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_instance_id uuid;
BEGIN
  IF NEW.status = 'completed'
    AND OLD.status IS DISTINCT FROM 'completed'
    AND NEW.booking_id IS NOT NULL THEN
    FOR v_instance_id IN
      SELECT i.id
      FROM public.bookings b
      JOIN public.club_events ce
        ON ce.club_id = b.club_id
       AND (
         b.event_id = ce.id
         OR (
           b.event_id IS NULL
           AND b.source = 'club_event'
           AND b.start_time = ce.start_time
           AND EXISTS (
             SELECT 1 FROM public.club_event_courts ec
             WHERE ec.event_id = ce.id AND ec.court_id = b.court_id
           )
         )
       )
      JOIN public.club_event_instances i
        ON i.event_id = ce.id
       AND i.instance_date = b.date
      WHERE b.id = NEW.booking_id
    LOOP
      PERFORM public._notify_event_light_attendance(v_instance_id);
    END LOOP;
  END IF;

  RETURN NEW;
END;
$function$;

-- Catch occurrences that ended before this notification trigger was added.
SELECT public._notify_event_light_attendance(i.id)
FROM public.club_event_instances i
JOIN public.club_events ce ON ce.id = i.event_id
WHERE ce.light_fee_split = 'attendees'
  AND i.instance_date >= DATE '2026-12-11'
  AND ((i.instance_date + ce.end_time) AT TIME ZONE 'Africa/Johannesburg') <= now()
  AND i.attendance_notice_sent_at IS NULL;