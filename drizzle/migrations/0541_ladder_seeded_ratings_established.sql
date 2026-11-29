ALTER TABLE public.club_member_ratings ADD COLUMN IF NOT EXISTS seeded_from_ladder boolean NOT NULL DEFAULT false;
UPDATE public.club_member_ratings r SET seeded_from_ladder = true
  FROM public.club_members cm WHERE cm.id = r.club_member_id AND cm.ladder_position IS NOT NULL AND coalesce(r.rated_results,0) = 0;
CREATE OR REPLACE FUNCTION public.ladder_seed_ratings(_club_id uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_n int;
BEGIN
  IF NOT (public.is_club_admin(auth.uid(), _club_id) OR public.has_role(auth.uid(), 'admin')) THEN
    RAISE EXCEPTION 'Only club admins can set starting ratings';
  END IF;
  INSERT INTO public.club_member_ratings (club_member_id, club_id, rating, rated_results, seeded_from_ladder)
  SELECT cm.id, _club_id, public._ladder_start_rating(_club_id, cm.id), 0, true
    FROM public.club_members cm
   WHERE cm.club_id = _club_id AND cm.ladder_position IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.club_member_ratings r WHERE r.club_member_id = cm.id)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END $$;
REVOKE ALL ON FUNCTION public.ladder_seed_ratings(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ladder_seed_ratings(uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.ladder_redo_start_ratings(_club_id uuid)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_n int;
BEGIN
  IF NOT (public.is_club_admin(auth.uid(), _club_id) OR public.has_role(auth.uid(), 'admin')) THEN
    RAISE EXCEPTION 'Only club admins can redo starting ratings';
  END IF;
  UPDATE public.club_member_ratings r
     SET rating = public._ladder_start_rating(_club_id, r.club_member_id), updated_at = now(),
         seeded_from_ladder = (cm.ladder_position IS NOT NULL)
    FROM public.club_members cm
   WHERE r.club_id = _club_id AND cm.id = r.club_member_id AND cm.club_id = _club_id
     AND coalesce(r.rated_results,0) = 0;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n + public.ladder_seed_ratings(_club_id);
END $function$;
REVOKE ALL ON FUNCTION public.ladder_redo_start_ratings(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.ladder_redo_start_ratings(uuid) TO authenticated;