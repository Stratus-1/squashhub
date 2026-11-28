CREATE OR REPLACE FUNCTION public.champ_pair_sync_partner_categories(p_pair_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
DECLARE p record; r record; v_other uuid;
BEGIN
  SELECT * INTO p FROM public.champ_doubles_pairs WHERE id = p_pair_id;
  IF NOT FOUND OR p.status IN ('cancelled','rejected','declined') OR p.group_number IS NULL THEN RETURN; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tournaments t WHERE t.id = p.champ_id
                  AND t.beta_lifecycle->'category_types' IS NOT NULL
                  AND t.beta_lifecycle->'category_types' <> 'null'::jsonb) THEN RETURN; END IF;
  FOR r IN SELECT id, club_member_id, division_choices, division_partners
             FROM public.club_champs_registrations
            WHERE champ_id = p.champ_id AND club_member_id IN (p.member_a, p.member_b)
              AND lower(coalesce(status,'')) NOT IN ('cancelled','declined','withdrawn')
              AND coalesce(registration_status,'') <> 'declined' LOOP
    v_other := CASE WHEN r.club_member_id = p.member_a THEN p.member_b ELSE p.member_a END;
    IF NOT (p.group_number = ANY (coalesce(r.division_choices, '{}'::int[])))
       OR coalesce(r.division_partners, '{}'::jsonb) ->> p.group_number::text IS NULL THEN
      UPDATE public.club_champs_registrations
         SET division_choices = CASE WHEN p.group_number = ANY (coalesce(division_choices, '{}'::int[]))
                                     THEN division_choices
                                     ELSE array_append(coalesce(division_choices, '{}'::int[]), p.group_number) END,
             division_partners = CASE WHEN coalesce(division_partners, '{}'::jsonb) ->> p.group_number::text IS NULL
                                       THEN coalesce(
                                              division_partners,
                                              CASE WHEN partner_member_id IS NULL THEN '{}'::jsonb
                                                   ELSE coalesce((
                                                     SELECT jsonb_object_agg(d::text, partner_member_id)
                                                     FROM unnest(division_choices) AS d
                                                   ), '{}'::jsonb)
                                              END
                                            ) || jsonb_build_object(p.group_number::text, v_other)
                                       ELSE division_partners END
       WHERE id = r.id;
    END IF;
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.champ_pair_sync_partner_categories(uuid) FROM PUBLIC, anon, authenticated;

-- A pair may exist before either player's registration. Reapply the canonical
-- pair-to-entry rule when either registration is inserted or its pairing fields change.
CREATE OR REPLACE FUNCTION public.tg_registration_sync_pair_categories()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
DECLARE p record;
BEGIN
  -- The canonical sync updates registrations itself; do not recurse.
  IF pg_trigger_depth() > 1 THEN RETURN NEW; END IF;
  IF lower(coalesce(NEW.status,'')) IN ('cancelled','declined','withdrawn')
     OR coalesce(NEW.registration_status,'') = 'declined' THEN RETURN NEW; END IF;
  FOR p IN
    SELECT id FROM public.champ_doubles_pairs
     WHERE champ_id = NEW.champ_id
       AND NEW.club_member_id IN (member_a, member_b)
       AND lower(coalesce(status,'')) NOT IN ('cancelled','rejected','declined','withdrawn')
       AND group_number IS NOT NULL
  LOOP
    PERFORM public.champ_pair_sync_partner_categories(p.id);
  END LOOP;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_registration_sync_pair_categories() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_registration_sync_pair_categories ON public.club_champs_registrations;
CREATE TRIGGER trg_registration_sync_pair_categories
  AFTER INSERT OR UPDATE OF division_choices, division_partners, partner_member_id, status, registration_status
  ON public.club_champs_registrations
  FOR EACH ROW EXECUTE FUNCTION public.tg_registration_sync_pair_categories();