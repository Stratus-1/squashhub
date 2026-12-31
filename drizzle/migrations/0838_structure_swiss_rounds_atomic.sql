CREATE OR REPLACE FUNCTION public.sync_structure_swiss_rounds(p_tid uuid, p_expected_answers jsonb, p_rounds jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t public.tournaments%ROWTYPE; d jsonb; s jsonb; ds jsonb='[]'; ss jsonb; counts jsonb; k text; g text; n int; planned int; own jsonb; changed boolean=false;
BEGIN
 IF auth.uid() IS NULL OR NOT public.can_manage_tournament(auth.uid(),p_tid) THEN RAISE EXCEPTION 'Only authorised tournament organisers can save this plan' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT t FROM public.tournaments WHERE id=p_tid FOR UPDATE;
 IF t.builder_architecture <> 'structured' OR t.builder_spec IS NULL THEN RAISE EXCEPTION 'No structured tournament plan found'; END IF;
 IF t.beta_lifecycle->'answers' IS DISTINCT FROM p_expected_answers THEN RAISE EXCEPTION 'Setup changed elsewhere. Reload before saving'; END IF;
 IF jsonb_typeof(p_rounds) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Invalid round counts'; END IF;
 counts=coalesce(t.swiss_rounds,'{}'::jsonb);
 FOR d IN SELECT value FROM jsonb_array_elements(t.builder_spec->'divisions') LOOP
  g=d->>'groupNumber'; ss='[]';
  FOR s IN SELECT value FROM jsonb_array_elements(d->'stages') LOOP
   IF s->>'kind'='swiss' AND coalesce((s->>'order')::int,0)=0 AND p_rounds ? g THEN
    n=(p_rounds->>g)::int;
    IF n < 1 OR n > 20 THEN RAISE EXCEPTION 'Swiss rounds must be between 1 and 20'; END IF;
    k=p_expected_answers->'originalStructure'->'_unit_keys'->>((g::int)-1);
    IF k IS NULL THEN k=replace(split_part(d->>'label',' · ',1),' › ','::'); END IF;
    own=coalesce(p_expected_answers->'stagePlans'->k, p_expected_answers->'stagePlans'->split_part(k,'::',1));
    planned=coalesce((own->0->>'endAfterRound')::int,(own->0->>'rounds')::int,
     nullif(p_expected_answers->'formatOverrides'->k->>'swissRoundsConfirmed','')::int,
     nullif(p_expected_answers->'formatOverrides'->k->>'swissRounds','')::int,
     nullif(p_expected_answers->'format'->>'swissRoundsConfirmed','')::int,
     nullif(p_expected_answers->'format'->>'swissRounds','')::int);
    IF planned IS DISTINCT FROM n THEN RAISE EXCEPTION 'Round count must match saved Structure'; END IF;
    IF (s->>'swissRounds')::int IS DISTINCT FROM n THEN
     IF EXISTS(SELECT 1 FROM public.club_champs_matches WHERE champ_id=p_tid AND group_number=g::int) THEN RAISE EXCEPTION 'This category already has games. Use the reviewed live-stage change before changing its rounds'; END IF;
     s=jsonb_set(s,'{swissRounds}',to_jsonb(n)); changed=true;
    END IF;
    UPDATE public.tournament_stages st SET config=jsonb_set(coalesce(st.config,'{}'),'{swissRounds}',to_jsonb(n)) WHERE st.tournament_id=p_tid AND st.spec_key=s->>'id' AND st.division_id IN (SELECT id FROM public.tournament_divisions WHERE tournament_id=p_tid AND spec_key=d->>'divisionId');
    counts=jsonb_set(counts,ARRAY[g],to_jsonb(n));
   END IF;
   ss=ss||jsonb_build_array(s);
  END LOOP;
  ds=ds||jsonb_build_array(jsonb_set(d,'{stages}',ss));
 END LOOP;
 UPDATE public.tournaments SET builder_spec=jsonb_set(t.builder_spec,'{divisions}',ds),swiss_rounds=counts WHERE id=p_tid;
 IF changed THEN INSERT INTO public.audit_events(club_id,actor_user_id,entity_type,entity_id,action,reason,before_data,after_data) VALUES(t.club_id,auth.uid(),'tournament',p_tid,'structure_swiss_rounds','Organiser saved Structure round counts',t.builder_spec,jsonb_set(t.builder_spec,'{divisions}',ds)); END IF;
END $$;
REVOKE ALL ON FUNCTION public.sync_structure_swiss_rounds(uuid,jsonb,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.sync_structure_swiss_rounds(uuid,jsonb,jsonb) TO authenticated;