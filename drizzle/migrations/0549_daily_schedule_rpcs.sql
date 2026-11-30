CREATE OR REPLACE FUNCTION public.champ_set_day_slot(p_match uuid, p_date date, p_time time, p_court integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m public.club_champs_matches%ROWTYPE; t_club uuid;
BEGIN
  SELECT * INTO m FROM public.club_champs_matches WHERE id = p_match FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Game not found'; END IF;
  IF NOT public.can_manage_tournament(auth.uid(), m.champ_id) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF coalesce(m.is_bye,false) OR m.winner_member_id IS NOT NULL
     OR coalesce(m.status,'') IN ('completed','in_progress','walkover','forfeit','void','walkover_void','cancelled') THEN
    RAISE EXCEPTION 'Played or started games cannot be moved';
  END IF;
  IF p_date IS NOT NULL AND (p_time IS NULL OR p_court IS NULL) THEN RAISE EXCEPTION 'Choose a time and court'; END IF;
  IF p_date IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM public.club_champs_matches o WHERE o.champ_id = m.champ_id AND o.id <> m.id
               AND o.scheduled_date = p_date AND o.scheduled_time = p_time AND o.court_id = p_court) THEN
      RAISE EXCEPTION 'That court slot already has a game';
    END IF;
    IF EXISTS (SELECT 1 FROM public.club_champs_matches o WHERE o.champ_id = m.champ_id AND o.id <> m.id
               AND o.scheduled_date = p_date AND o.scheduled_time = p_time
               AND ARRAY[o.player_a_member_id,o.partner_a_member_id,o.player_b_member_id,o.partner_b_member_id]
                   && array_remove(ARRAY[m.player_a_member_id,m.partner_a_member_id,m.player_b_member_id,m.partner_b_member_id], NULL)) THEN
      RAISE EXCEPTION 'A player in this game already plays at that time';
    END IF;
  END IF;
  UPDATE public.club_champs_matches SET scheduled_date = p_date, scheduled_time = p_time, court_id = p_court, updated_at = now() WHERE id = p_match;
  SELECT club_id INTO t_club FROM public.tournaments WHERE id = m.champ_id;
  INSERT INTO public.audit_events(club_id, actor_user_id, entity_type, entity_id, action, before_data, after_data)
  VALUES (t_club, auth.uid(), 'club_champs_match', p_match, 'daily_schedule_slot',
    jsonb_build_object('date', m.scheduled_date, 'time', m.scheduled_time, 'court', m.court_id),
    jsonb_build_object('date', p_date, 'time', p_time, 'court', p_court));
END $$;

CREATE OR REPLACE FUNCTION public.champ_daily_schedule_set(p_tournament uuid, p_enabled boolean, p_date date DEFAULT NULL, p_released boolean DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cur jsonb; nxt jsonb; t_club uuid;
BEGIN
  IF NOT public.can_manage_tournament(auth.uid(), p_tournament) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  SELECT coalesce(beta_lifecycle->'daily_schedule','{}'::jsonb), club_id INTO cur, t_club FROM public.tournaments WHERE id = p_tournament FOR UPDATE;
  nxt := jsonb_set(cur, '{enabled}', to_jsonb(coalesce(p_enabled, (cur->>'enabled')::boolean, false)));
  IF p_date IS NOT NULL THEN
    nxt := jsonb_set(nxt, '{released}', coalesce(nxt->'released','{}'::jsonb)
      || jsonb_build_object(p_date::text, CASE WHEN coalesce(p_released,false) THEN to_jsonb(now()) ELSE 'null'::jsonb END));
  END IF;
  UPDATE public.tournaments SET beta_lifecycle = jsonb_set(coalesce(beta_lifecycle,'{}'::jsonb), '{daily_schedule}', nxt) WHERE id = p_tournament;
  INSERT INTO public.audit_events(club_id, actor_user_id, entity_type, entity_id, action, before_data, after_data)
  VALUES (t_club, auth.uid(), 'tournament', p_tournament, 'daily_schedule_settings', cur, nxt);
  RETURN nxt;
END $$;

REVOKE ALL ON FUNCTION public.champ_set_day_slot(uuid,date,time,integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.champ_daily_schedule_set(uuid,boolean,date,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.champ_set_day_slot(uuid,date,time,integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.champ_daily_schedule_set(uuid,boolean,date,boolean) TO authenticated;