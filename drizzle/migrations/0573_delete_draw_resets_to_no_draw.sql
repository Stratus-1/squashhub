CREATE OR REPLACE FUNCTION public.delete_tournament_draw(p_champ_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  n_games int; n_played int; n_booked int; n_rounds int; v_club uuid; v_life jsonb; v_new jsonb;
BEGIN
  IF NOT public.can_manage_tournament(auth.uid(), p_champ_id) THEN
    RAISE EXCEPTION 'Not allowed to manage this tournament' USING ERRCODE = '42501';
  END IF;
  SELECT club_id, beta_lifecycle INTO v_club, v_life FROM public.tournaments WHERE id = p_champ_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unknown tournament';
  END IF;

  SELECT count(*),
         count(*) FILTER (WHERE winner_member_id IS NOT NULL
            OR COALESCE(lower(status),'') IN ('completed','confirmed','in_progress','live','walkover','forfeit')
            OR COALESCE(side_a_points,0) > 0 OR COALESCE(side_b_points,0) > 0),
         count(*) FILTER (WHERE booking_id IS NOT NULL)
    INTO n_games, n_played, n_booked
    FROM public.club_champs_matches WHERE champ_id = p_champ_id;

  IF n_games = 0 THEN
    RAISE EXCEPTION 'no_draw: this tournament has no saved games to delete';
  END IF;
  IF n_played > 0 THEN
    RAISE EXCEPTION 'results_exist: % game(s) are played or started. A draw with results cannot be deleted.', n_played;
  END IF;
  IF n_booked > 0 THEN
    RAISE EXCEPTION 'bookings_exist: % game(s) have court bookings. Cancel those bookings first, then delete the draw.', n_booked;
  END IF;

  DELETE FROM public.champ_result_notifications n
    USING public.club_champs_matches m
    WHERE n.match_id = m.id AND m.champ_id = p_champ_id;
  DELETE FROM public.match_disputes d
    USING public.club_champs_matches m
    WHERE d.match_id = m.id AND m.champ_id = p_champ_id;
  DELETE FROM public.match_correction_requests c
    USING public.club_champs_matches m
    WHERE c.match_id = m.id AND m.champ_id = p_champ_id;
  -- champ_marker_locks.match_id cascades with the matches.
  DELETE FROM public.club_champs_matches WHERE champ_id = p_champ_id;
  DELETE FROM public.club_champs_rounds WHERE champ_id = p_champ_id;
  GET DIAGNOSTICS n_rounds = ROW_COUNT;
  DELETE FROM public.tournament_divisions WHERE tournament_id = p_champ_id;

  -- Back to "no draw yet": the deleted draw's final/provisional mark and daily-release state must not
  -- cling to the next draw (released days would show a fresh provisional draw to players at once).
  IF v_life IS NOT NULL AND jsonb_typeof(v_life) = 'object' THEN
    v_new := (v_life - 'draw_status') || jsonb_build_object('daily_schedule', jsonb_build_object('enabled', false));
    IF v_new->>'stage' IN ('activate','running') THEN
      v_new := v_new || jsonb_build_object(
        'stage', 'generate',
        'completed', COALESCE((
          SELECT jsonb_agg(e ORDER BY ord)
          FROM jsonb_array_elements(CASE WHEN jsonb_typeof(v_new->'completed') = 'array' THEN v_new->'completed' ELSE '[]'::jsonb END) WITH ORDINALITY AS x(e, ord)
          WHERE e #>> '{}' NOT IN ('generate','activate','running')), '[]'::jsonb));
    END IF;
    UPDATE public.tournaments SET beta_lifecycle = v_new WHERE id = p_champ_id;
  END IF;

  INSERT INTO public.audit_events (club_id, actor_user_id, entity_type, entity_id, action, reason, before_data)
  VALUES (v_club, auth.uid(), 'tournament', p_champ_id, 'delete_draw',
          'Organiser deleted the draw to redo it',
          jsonb_build_object('games', n_games, 'rounds', n_rounds,
            'draw_status', v_life->'draw_status', 'daily_schedule', v_life->'daily_schedule', 'stage', v_life->'stage'));

  RETURN jsonb_build_object('deleted_games', n_games, 'deleted_rounds', n_rounds);
END
$function$;