DO $$
DECLARE f record;
BEGIN
  FOR f IN SELECT oid FROM pg_proc
           WHERE pronamespace = 'public'::regnamespace AND proname IN ('event_lights_attendance', 'event_lights_settle')
  LOOP
    EXECUTE replace(pg_get_functiondef(f.oid), 'ORDER BY m.created_at LIMIT 1', 'ORDER BY m.joined_at LIMIT 1');
  END LOOP;
END $$;
CREATE INDEX IF NOT EXISTS club_event_light_settlements_club_idx ON public.club_event_light_settlements (club_id);