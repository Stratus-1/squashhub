ALTER TABLE public.ladder_configs ADD COLUMN IF NOT EXISTS legacy_points_awarding boolean NOT NULL DEFAULT true;

DO $mig$
DECLARE
  v_def text;
  v_anchor text := 'IF v_w <= 0 THEN RETURN NULL; END IF;';
  v_guard text := '
  -- Club opted out of the old points: keep existing points, award nothing new.
  IF EXISTS (SELECT 1 FROM public.ladder_configs x WHERE x.club_id = _club_id AND x.legacy_points_awarding IS FALSE) THEN
    RETURN NULL;
  END IF;';
BEGIN
  v_def := pg_get_functiondef('public.award_ranking_points_for_result(uuid,uuid,uuid,text,uuid,numeric)'::regprocedure);
  IF position('legacy_points_awarding' in v_def) > 0 THEN RETURN; END IF;
  IF position(v_anchor in v_def) = 0 THEN RAISE EXCEPTION 'award_ranking_points_for_result anchor not found'; END IF;
  EXECUTE replace(v_def, v_anchor, v_anchor || v_guard);
END
$mig$;