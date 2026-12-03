-- Read-only regression: Brett can review the exact winner-changing correction.
-- No result, audit event or notification is written.
DO $$
DECLARE
  m public.club_champs_matches;
  preview jsonb;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', '2831ec53-4a7f-4af3-bd85-85b01a41b1b3', true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);

  SELECT * INTO m FROM public.club_champs_matches
  WHERE id = 'ac113e55-34c6-4a2a-b92b-3614cb812e87';
  IF NOT FOUND THEN RAISE EXCEPTION 'Lazelle v Zelda regression fixture missing'; END IF;
  IF m.score IS DISTINCT FROM '25-31' THEN
    RAISE EXCEPTION 'Live result changed independently; refusing the regression assumption';
  END IF;
  IF NOT public.can_manage_tournament(auth.uid(), m.champ_id) THEN
    RAISE EXCEPTION 'Brett lost tournament management permission';
  END IF;

  preview := public.correct_tournament_result(
    m.id,
    '[{"a":31,"b":25}]'::jsonb,
    m.updated_at,
    true,
    'QA preview only — scores were wrong way around'
  );

  IF preview->>'new_score' IS DISTINCT FROM '31-25'
     OR NOT COALESCE((preview->>'winner_changes')::boolean, false) THEN
    RAISE EXCEPTION 'Expected winner-changing 31–25 preview, got %', preview;
  END IF;
  IF jsonb_array_length(preview->'blockers') <> 0 THEN
    RAISE EXCEPTION 'Authorised organiser is still blocked: %', preview->'blockers';
  END IF;
  IF jsonb_array_length(preview->'warnings') <> 1
     OR preview->'warnings'->>0 NOT LIKE '%20 later pool game(s)%' THEN
    RAISE EXCEPTION 'Expected the exact 20-later-game impact warning, got %', preview->'warnings';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.club_champs_matches
    WHERE id = m.id AND score = '25-31' AND updated_at = m.updated_at
  ) THEN RAISE EXCEPTION 'Preview changed the live result'; END IF;

  RAISE NOTICE 'PASS: Brett can review and confirm 31–25; 20 later games are a warning, saved 25–31 is untouched';
END;
$$;
