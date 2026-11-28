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
 IF NOT coalesce(NEW.billing_exempt,false)
 OR (coalesce(NEW.join_kind,'')='guest' AND
   (NEW.role::text IS DISTINCT FROM 'visitor' OR NOT EXISTS
     (SELECT 1 FROM public.tournaments t WHERE t.id=NEW.joined_via_tournament_id AND t.club_id=NEW.club_id)))
 OR (coalesce(NEW.join_kind,'')<>'guest' AND NOT coalesce(NEW.is_pending_approval,false)) THEN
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
CREATE OR REPLACE FUNCTION public.champ_registration_payable(p_registration_id uuid)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE r record; t record; g integer; v_family boolean; v_pairs integer;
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
 v_family := coalesce(public.champ_is_family_doubles(r.champ_id),false);
 FOREACH g IN ARRAY r.division_choices LOOP
 IF coalesce(t.league_match_types->>g::text,t.match_type,'singles')='doubles' THEN
 SELECT count(*) INTO v_pairs FROM public.champ_doubles_pairs p WHERE p.champ_id=r.champ_id AND p.group_number=g
 AND (r.club_member_id IN (p.member_a,p.member_b)
   OR (v_family AND p.payer_member_id=r.club_member_id AND p.origin='family'))
 AND p.member_a IS NOT NULL AND p.member_b IS NOT NULL
 AND p.member_a<>p.member_b AND p.status IN ('confirmed','awaiting_payment');
 IF (NOT v_family AND v_pairs<>1) OR (v_family AND v_pairs<1) THEN
 RETURN 'Please complete the partner choice for every doubles category before paying'; END IF;
 END IF;
 END LOOP;
 END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.champ_registration_payable(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.champ_registration_payable(uuid) TO service_role;