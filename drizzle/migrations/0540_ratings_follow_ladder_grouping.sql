CREATE OR REPLACE FUNCTION public._ladder_start_rating(_club_id uuid, _member_id uuid)
 RETURNS numeric LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE lc RECORD; v_pos int; v_g text; v_mixed boolean; v_n int; v_rank int;
BEGIN
  SELECT rating_top, rating_bottom INTO lc FROM public.ladder_configs WHERE club_id = _club_id;
  IF NOT FOUND THEN RETURN 600; END IF;
  SELECT ladder_position, coalesce(gender::text,'') INTO v_pos, v_g FROM public.club_members WHERE id = _member_id;
  IF v_pos IS NULL THEN RETURN lc.rating_bottom; END IF;
  SELECT coalesce(mixed_ladder_enabled, false) INTO v_mixed FROM public.clubs WHERE id = _club_id;
  SELECT count(*) INTO v_n FROM public.club_members WHERE club_id = _club_id AND ladder_position IS NOT NULL
    AND (v_mixed OR coalesce(gender::text,'') = v_g);
  SELECT count(*) + 1 INTO v_rank FROM public.club_members WHERE club_id = _club_id AND ladder_position IS NOT NULL
    AND ladder_position < v_pos AND (v_mixed OR coalesce(gender::text,'') = v_g);
  IF v_n <= 1 THEN RETURN lc.rating_top; END IF;
  RETURN round(lc.rating_top - (lc.rating_top - lc.rating_bottom) * (v_rank - 1)::numeric / (v_n - 1), 1);
END $function$;

-- Redo starting ratings for the current ladder grouping. Only players with no rated results are reset.
CREATE OR REPLACE FUNCTION public.ladder_redo_start_ratings(_club_id uuid)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_n int;
BEGIN
  IF NOT (public.is_club_admin(auth.uid(), _club_id) OR public.has_role(auth.uid(), 'admin')) THEN
    RAISE EXCEPTION 'Only club admins can redo starting ratings';
  END IF;
  UPDATE public.club_member_ratings r
     SET rating = public._ladder_start_rating(_club_id, r.club_member_id), updated_at = now()
    FROM public.club_members cm
   WHERE r.club_id = _club_id AND cm.id = r.club_member_id AND cm.club_id = _club_id
     AND coalesce(r.rated_results,0) = 0;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n + public.ladder_seed_ratings(_club_id);
END $function$;
REVOKE ALL ON FUNCTION public.ladder_redo_start_ratings(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.ladder_redo_start_ratings(uuid) TO authenticated;