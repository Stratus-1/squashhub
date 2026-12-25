-- The entry-fee basis is part of tournament setup: whoever may create and edit the
-- tournament (champs.setup) may save it. Posting charges and reviewing payments keep
-- their own finance checks.
CREATE OR REPLACE FUNCTION public.champ_set_entry_fee_basis(p_champ uuid, p_basis text, p_mixed_rule text, p_tiers jsonb DEFAULT NULL::jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_club uuid; v_old jsonb; v_n int; v_keys int;
BEGIN
  SELECT club_id, jsonb_build_object('basis', entry_fee_basis, 'mixed_rule', entry_fee_mixed_rule, 'tiers', entry_fee_tiers)
    INTO v_club, v_old FROM public.tournaments WHERE id = p_champ;
  IF v_club IS NULL OR auth.uid() IS NULL OR NOT (
       public.is_club_admin(auth.uid(), v_club)
    OR public.is_club_finance_writer(auth.uid(), v_club)
    OR public.is_club_admin_or_permitted(auth.uid(), v_club, 'champs.setup')
  ) THEN RAISE EXCEPTION 'You do not have permission to set up tournaments at this club'; END IF;
  IF p_basis = 'tiered' THEN
    IF p_tiers IS NULL OR jsonb_typeof(p_tiers) <> 'object' OR NOT (p_tiers ? '1') THEN
      RAISE EXCEPTION 'Enter the price for 1 category';
    END IF;
    SELECT max(k::int), count(*) INTO v_n, v_keys FROM jsonb_object_keys(p_tiers) k WHERE k ~ '^[1-9][0-9]*$';
    IF v_keys <> (SELECT count(*) FROM jsonb_object_keys(p_tiers)) OR v_n <> v_keys THEN
      RAISE EXCEPTION 'Package prices must be for 1, 2, 3 ... categories with no gaps';
    END IF;
    IF EXISTS (SELECT 1 FROM jsonb_each(p_tiers) e WHERE jsonb_typeof(e.value) <> 'number' OR (e.value)::numeric < 0) THEN
      RAISE EXCEPTION 'Package prices must be zero or more';
    END IF;
  END IF;
  UPDATE public.tournaments SET entry_fee_basis = p_basis, entry_fee_mixed_rule = p_mixed_rule,
         entry_fee_tiers = CASE WHEN p_basis = 'tiered' THEN p_tiers ELSE entry_fee_tiers END,
         entry_fee_basis_set_at = now(), entry_fee_basis_set_by = auth.uid() WHERE id = p_champ;
  INSERT INTO public.audit_events (club_id, actor_user_id, action, entity_type, entity_id, before_data, after_data)
  VALUES (v_club, auth.uid(), 'champ_fee_basis_set', 'tournament', p_champ, v_old,
          jsonb_build_object('basis', p_basis, 'mixed_rule', p_mixed_rule, 'tiers', CASE WHEN p_basis = 'tiered' THEN p_tiers END));
END $function$;