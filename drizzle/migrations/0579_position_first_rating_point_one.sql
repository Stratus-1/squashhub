CREATE OR REPLACE FUNCTION public._ladder_position_rating_adjust(_club_id uuid, _winner uuid, _source text, _source_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE nb_below uuid; below numeric; cur numeric; newr numeric;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.ladder_configs WHERE club_id = _club_id AND rating_enabled IS TRUE) THEN RETURN; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(_winner::text, 0));
  IF _source_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.club_member_rating_history
      WHERE club_member_id = _winner AND source = 'position_adjustment' AND source_id = _source_id) THEN RETURN; END IF;
  -- Called only after a successful upward insert; the defeated player is now directly below the winner.
  nb_below := public._ladder_neighbour(_club_id, _winner, false);
  IF nb_below IS NULL THEN RETURN; END IF;
  below := public._ladder_rating_of(_club_id, nb_below);
  cur := public._ladder_rating_of(_club_id, _winner);
  IF cur IS NULL OR below IS NULL THEN RETURN; END IF;
  newr := round(below + 0.1, 2);
  IF newr = cur THEN RETURN; END IF;
  INSERT INTO public.club_member_ratings(club_member_id, club_id, rating, rated_results, updated_at, rating_exact)
    VALUES (_winner, _club_id, newr, 0, now(), newr)
    ON CONFLICT (club_member_id) DO UPDATE SET rating = EXCLUDED.rating, rating_exact = EXCLUDED.rating_exact, updated_at = now();
  INSERT INTO public.club_member_rating_history(club_id, club_member_id, old_rating, new_rating, source, source_id, model_version, old_rating_exact, new_rating_exact, created_by)
    VALUES (_club_id, _winner, cur, newr, 'position_adjustment', _source_id, 'position-1.1', cur, newr, auth.uid());
END $$;
REVOKE ALL ON FUNCTION public._ladder_position_rating_adjust(uuid, uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._ladder_position_rating_adjust(uuid, uuid, text, uuid) TO service_role;