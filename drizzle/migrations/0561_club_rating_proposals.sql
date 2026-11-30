CREATE TABLE public.club_rating_proposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  title text NOT NULL,
  model_version text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  decided_at timestamptz,
  decided_by uuid,
  applied_count integer
);
CREATE INDEX club_rating_proposals_club_idx ON public.club_rating_proposals (club_id, created_at DESC);

GRANT SELECT ON public.club_rating_proposals TO authenticated;
GRANT ALL ON public.club_rating_proposals TO service_role;

ALTER TABLE public.club_rating_proposals ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Club admins view rating proposals"
  ON public.club_rating_proposals FOR SELECT TO authenticated
  USING (public.is_club_admin(auth.uid(), club_id));

CREATE OR REPLACE FUNCTION public.club_rating_proposal_decide(_proposal uuid, _approve boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v public.club_rating_proposals%ROWTYPE;
  v_n int := 0;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Please sign in again';
  END IF;
  SELECT * INTO v FROM public.club_rating_proposals WHERE id = _proposal FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Rating proposal not found';
  END IF;
  IF NOT public.is_club_admin(auth.uid(), v.club_id) THEN
    RAISE EXCEPTION 'Only club admins can decide a rating proposal';
  END IF;
  IF v.status <> 'pending' THEN
    RAISE EXCEPTION 'This rating proposal was already %', v.status;
  END IF;

  IF _approve THEN
    -- Only players who are on this club's ladder today receive the proposed rating.
    WITH rows AS (
      SELECT (r->>'id')::uuid AS member_id,
             (r->>'proposedRating')::numeric AS rating,
             coalesce((r->>'games')::int, 0) AS games
      FROM jsonb_array_elements(v.payload->'rows') r
    ), eligible AS (
      SELECT rows.*, cur.rating AS old_rating
      FROM rows
      JOIN public.club_members cm ON cm.id = rows.member_id
      LEFT JOIN public.club_member_ratings cur ON cur.club_member_id = cm.id
      WHERE cm.club_id = v.club_id AND cm.status = 'active' AND cm.role <> 'visitor'
        AND cm.ladder_position IS NOT NULL AND rows.rating IS NOT NULL
    ), hist AS (
      INSERT INTO public.club_member_rating_history (club_id, club_member_id, old_rating, new_rating, source, source_id, created_by)
      SELECT v.club_id, member_id, old_rating, rating, 'proposal', v.id, auth.uid() FROM eligible
      ON CONFLICT DO NOTHING
      RETURNING 1
    )
    INSERT INTO public.club_member_ratings (club_member_id, club_id, rating, rated_results, seeded_from_ladder, updated_at)
    SELECT member_id, v.club_id, rating, games, games = 0, now() FROM eligible
    ON CONFLICT (club_member_id) DO UPDATE
      SET rating = EXCLUDED.rating, rated_results = EXCLUDED.rated_results,
          seeded_from_ladder = EXCLUDED.seeded_from_ladder, updated_at = now();
    GET DIAGNOSTICS v_n = ROW_COUNT;
  END IF;

  UPDATE public.club_rating_proposals
     SET status = CASE WHEN _approve THEN 'approved' ELSE 'rejected' END,
         decided_at = now(), decided_by = auth.uid(),
         applied_count = CASE WHEN _approve THEN v_n ELSE NULL END
   WHERE id = v.id;

  RETURN jsonb_build_object('status', CASE WHEN _approve THEN 'approved' ELSE 'rejected' END, 'applied', v_n);
END $function$;

REVOKE ALL ON FUNCTION public.club_rating_proposal_decide(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.club_rating_proposal_decide(uuid, boolean) TO authenticated;