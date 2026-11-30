CREATE OR REPLACE FUNCTION public.champ_match_daily_hidden(p_champ uuid, p_date date, p_is_bye boolean, p_winner uuid, p_status text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT NOT (COALESCE(p_is_bye, false) OR p_winner IS NOT NULL
              OR COALESCE(p_status, '') IN ('completed','in_progress','walkover','forfeit','void','walkover_void','cancelled'))
     AND EXISTS (
       SELECT 1 FROM public.tournaments t
        WHERE t.id = p_champ
          AND t.beta_lifecycle->'daily_schedule'->'enabled' = 'true'::jsonb
          AND (p_date IS NULL
               OR NULLIF(t.beta_lifecycle->'daily_schedule'->'released'->>(p_date::text), '') IS NULL
               OR t.beta_lifecycle->'daily_schedule'->'released'->>(p_date::text) = 'false'))
$$;
REVOKE ALL ON FUNCTION public.champ_match_daily_hidden(uuid, date, boolean, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.champ_match_daily_hidden(uuid, date, boolean, uuid, text) TO anon, authenticated, service_role;

DROP POLICY IF EXISTS "Unreleased daily games stay with organisers" ON public.club_champs_matches;
CREATE POLICY "Unreleased daily games stay with organisers" ON public.club_champs_matches
  AS RESTRICTIVE FOR SELECT TO anon, authenticated
  USING (
    NOT public.champ_match_daily_hidden(champ_id, scheduled_date, is_bye, winner_member_id, status)
    OR public.can_manage_tournament((SELECT auth.uid()), champ_id)
  );

-- Day-by-day tournaments never send draw notices automatically.
CREATE OR REPLACE FUNCTION public._champ_draw_notice_mode(p_champ_id uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN t.beta_lifecycle->'draw_notify' = 'false'::jsonb OR t.beta_lifecycle->'draw_notify' = '"off"'::jsonb THEN 'off'
    WHEN t.beta_lifecycle->'draw_notify' = '"auto"'::jsonb
         AND COALESCE(t.beta_lifecycle->'daily_schedule'->'enabled', 'false'::jsonb) <> 'true'::jsonb THEN 'auto'
    ELSE 'prompt' END
  FROM public.tournaments t WHERE t.id = p_champ_id
$$;

-- Player app payloads follow the same rule.
DO $$
DECLARE r record; v_def text; v_new text;
  v_hide_m  text := 'NOT public.champ_match_daily_hidden(m.champ_id, m.scheduled_date, m.is_bye, m.winner_member_id, m.status)';
  v_hide_m2 text := 'NOT public.champ_match_daily_hidden(m2.champ_id, m2.scheduled_date, m2.is_bye, m2.winner_member_id, m2.status)';
BEGIN
  FOR r IN SELECT p.oid, p.proname FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
            AND p.proname IN ('mobile_player_competition_payload','mobile_scoreable_tournament_matches','mobile_tournament_sync_payload') LOOP
    v_def := pg_get_functiondef(r.oid);
    IF position('champ_match_daily_hidden' in v_def) > 0 THEN CONTINUE; END IF;
    IF r.proname = 'mobile_player_competition_payload' THEN
      v_new := replace(v_def, 'WHERE m2.champ_id=c.id', 'WHERE m2.champ_id=c.id AND ' || v_hide_m2);
    ELSIF r.proname = 'mobile_scoreable_tournament_matches' THEN
      v_new := replace(v_def, 'AND COALESCE(m.is_bye, false) = false', 'AND COALESCE(m.is_bye, false) = false AND ' || v_hide_m);
    ELSE
      v_new := regexp_replace(v_def, '(from public\.club_champs_matches m\s+join public\.club_champs c on c\.id = m\.champ_id)', '\1 and ' || v_hide_m);
    END IF;
    IF v_new = v_def THEN RAISE EXCEPTION 'Could not apply daily-schedule filter to %', r.proname; END IF;
    EXECUTE v_new;
  END LOOP;
END $$;