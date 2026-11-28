-- Prospective Riverside rehearsal only; no flag, entry, balance or fee backfills.
CREATE OR REPLACE FUNCTION public._tournament_entry_pilot(p_champ uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT EXISTS (SELECT 1 FROM public.tournaments t JOIN public.club_beta_features b
 ON b.club_id=t.club_id AND b.feature='tournament_entry_safeguards'
 WHERE t.id=p_champ AND t.club_id='11111111-1111-1111-1111-111111111111'::uuid
 AND t.created_at >= '2026-11-28 17:45:00+00'::timestamptz);
$$;
REVOKE ALL ON FUNCTION public._tournament_entry_pilot(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._tournament_entry_pilot(uuid) TO service_role;
CREATE OR REPLACE FUNCTION public.guard_tournament_entry_candidate()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF coalesce(current_setting('app.tournament_join',true),'') <> '1'
 OR NOT public._tournament_entry_pilot(NEW.joined_via_tournament_id) THEN RETURN NEW; END IF;
 IF lower(coalesce(NEW.join_kind,''))='new'
 AND NOT coalesce(public.club_accepts_membership_applications(NEW.club_id),false) THEN
 RAISE EXCEPTION 'This club is not accepting new membership applications. Please contact the club.'; END IF;
 IF lower(btrim(coalesce(NEW.gender,''))) NOT IN
 ('m','male','men','mens','men''s','man','gents','f','female','ladies','lady','woman','women') THEN
 RAISE EXCEPTION 'Please confirm the player''s gender before entering'; END IF;
 IF NOT coalesce(NEW.is_pending_approval,false) OR NOT coalesce(NEW.billing_exempt,false) THEN
 RAISE EXCEPTION 'Tournament linking must retain pending club approval and subscription exemption'; END IF;
 IF NEW.person_id IS NOT NULL THEN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.club_id::text||':'||NEW.person_id::text,0));
 IF EXISTS (SELECT 1 FROM public.club_members m WHERE m.club_id=NEW.club_id
 AND m.person_id=NEW.person_id AND coalesce(m.status::text,'active')<>'resigned') THEN
 RAISE EXCEPTION 'This player already has a record at this club. Please use their existing entry or ask the organiser to review it.'; END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_tournament_entry_candidate() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS zz_tournament_entry_candidate ON public.club_members;
CREATE TRIGGER zz_tournament_entry_candidate BEFORE INSERT ON public.club_members
FOR EACH ROW EXECUTE FUNCTION public.guard_tournament_entry_candidate();
-- Preserve payment-start signature and legacy category checks. Never reject received funds here.
CREATE OR REPLACE FUNCTION public.champ_registration_payable(p_registration_id uuid)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE r record; t record; g integer;
BEGIN
 SELECT * INTO r FROM public.club_champs_registrations WHERE id=p_registration_id;
 IF NOT FOUND THEN RETURN 'This tournament entry could not be found'; END IF;
 IF lower(coalesce(r.status,'')) IN ('cancelled','declined','withdrawn') THEN
 RETURN 'This entry is no longer active, so no payment is needed'; END IF;
 SELECT * INTO t FROM public.tournaments WHERE id=r.champ_id;
 IF coalesce(cardinality(r.division_choices),0)=0 THEN
 IF t.beta_lifecycle->'category_types' IS NOT NULL AND t.beta_lifecycle->'category_types'<>'null'::jsonb THEN
 RETURN 'Please choose your category on your invitation before paying the entry fee'; END IF;
 RETURN NULL;
 END IF;
 IF public._tournament_entry_pilot(r.champ_id) THEN
 FOREACH g IN ARRAY r.division_choices LOOP
 IF coalesce(t.league_match_types->>g::text,t.match_type,'singles')='doubles'
 AND (SELECT count(*) FROM public.champ_doubles_pairs p WHERE p.champ_id=r.champ_id AND p.group_number=g
 AND r.club_member_id IN (p.member_a,p.member_b) AND p.member_a IS NOT NULL AND p.member_b IS NOT NULL
 AND p.member_a<>p.member_b AND p.status IN ('confirmed','awaiting_payment'))<>1 THEN
 RETURN 'Please complete the partner choice for every doubles category before paying'; END IF;
 END LOOP;
 END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.champ_registration_payable(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.champ_registration_payable(uuid) TO service_role;