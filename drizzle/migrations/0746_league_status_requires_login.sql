DO $$
DECLARE f text;
BEGIN
  FOR f IN SELECT pg_get_functiondef(p.oid) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public' AND p.proname IN ('member_league_status', 'set_league_interest')
  LOOP
    EXECUTE replace(f, 'cm.user_id = auth.uid()', 'coalesce(cm.user_id = auth.uid(), false)');
  END LOOP;
END $$;