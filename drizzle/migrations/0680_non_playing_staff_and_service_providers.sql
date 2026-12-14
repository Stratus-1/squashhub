ALTER TABLE public.member_fee_categories ADD COLUMN is_non_playing boolean NOT NULL DEFAULT false;
ALTER TABLE public.club_members ADD COLUMN is_non_playing boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.member_fee_categories.is_non_playing IS 'Non-playing staff/service category. Access and work permissions are assigned separately.';
COMMENT ON COLUMN public.club_members.is_non_playing IS 'Derived from the club-scoped fee category by guard_non_playing_member; never a permission grant.';

CREATE FUNCTION public.guard_non_playing_category() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.is_non_playing THEN
  NEW.annual_fee:=0; NEW.monthly_fee:=NULL; NEW.pro_rate:=false;
  NEW.recurring_enabled:=false; NEW.debit_order_eligible:=false;
  NEW.free_court_lights:=false; NEW.show_on_landing:=false;
  NEW.qualifying_min_age:=NULL; NEW.qualifying_under_age:=NULL; NEW.age_move_to_category_id:=NULL;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_non_playing_category() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER zzzz_guard_non_playing_category BEFORE INSERT OR UPDATE ON public.member_fee_categories FOR EACH ROW EXECUTE FUNCTION public.guard_non_playing_category();

CREATE FUNCTION public.guard_non_playing_member() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE staff boolean; actor uuid:=auth.uid(); was_staff boolean:=false;
BEGIN
 SELECT COALESCE(f.is_non_playing,false) INTO staff FROM public.member_fee_categories f WHERE f.id=NEW.fee_category_id AND f.club_id=NEW.club_id;
 staff:=COALESCE(staff,false);
 IF TG_OP='UPDATE' THEN was_staff:=OLD.is_non_playing; END IF;
 IF staff IS DISTINCT FROM was_staff AND actor IS NOT NULL AND NOT (
  public.is_club_admin_or_permitted(actor,NEW.club_id,'members.edit') OR public.is_club_admin_or_permitted(actor,NEW.club_id,'fees')
 ) THEN RAISE EXCEPTION 'Only an authorised member or fee manager may change a non-playing staff category' USING ERRCODE='42501'; END IF;
 NEW.is_non_playing:=staff;
 IF staff THEN
  NEW.billing_exempt:=true; NEW.plays_league:=false; NEW.ladder_position:=NULL; NEW.cross_gender_ladder_position:=NULL;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_non_playing_member() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER zzzz_guard_non_playing_member BEFORE INSERT OR UPDATE ON public.club_members FOR EACH ROW EXECUTE FUNCTION public.guard_non_playing_member();

CREATE FUNCTION public.sync_non_playing_category_members() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.is_non_playing IS DISTINCT FROM OLD.is_non_playing THEN
  UPDATE public.club_members SET fee_category_id=NEW.id WHERE club_id=NEW.club_id AND fee_category_id=NEW.id;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.sync_non_playing_category_members() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER sync_non_playing_category_members AFTER UPDATE OF is_non_playing ON public.member_fee_categories FOR EACH ROW EXECUTE FUNCTION public.sync_non_playing_category_members();

CREATE FUNCTION public.guard_non_playing_participants() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE j jsonb:=to_jsonb(NEW); k text; mid uuid; uid uuid; cid uuid;
BEGIN
 IF TG_TABLE_NAME='bookings' THEN
  IF COALESCE(j->>'status','active')<>'active' OR j->>'booking_type' IN ('ops','event') OR j->>'event_id' IS NOT NULL THEN RETURN NEW; END IF;
  cid:=NULLIF(j->>'club_id','')::uuid;
  IF cid IS NULL THEN SELECT club_id INTO cid FROM public.courts WHERE id=NULLIF(j->>'court_id','')::uuid; END IF;
  FOREACH k IN ARRAY ARRAY['user_id','opponent_id'] LOOP
   uid:=NULLIF(j->>k,'')::uuid;
   mid:=NULLIF(j->>CASE k WHEN 'user_id' THEN 'club_member_id' ELSE 'opponent_member_id' END,'')::uuid;
   IF mid IS NULL AND uid IS NOT NULL AND EXISTS(SELECT 1 FROM public.club_members m WHERE m.club_id=cid AND m.user_id=uid AND m.is_non_playing)
      AND NOT EXISTS(SELECT 1 FROM public.club_members m WHERE m.club_id=cid AND m.user_id=uid AND NOT m.is_non_playing AND m.status='active') THEN
    RAISE EXCEPTION 'Staff and service providers cannot be booked as players' USING ERRCODE='42501';
   END IF;
  END LOOP;
 END IF;
 FOREACH k IN ARRAY ARRAY['club_member_id','opponent_member_id','partner_member_id','challenger_member_id','member_a','member_b'] LOOP
  mid:=NULLIF(j->>k,'')::uuid;
  IF mid IS NOT NULL AND EXISTS(SELECT 1 FROM public.club_members m WHERE m.id=mid AND m.is_non_playing) THEN
   RAISE EXCEPTION 'Staff and service providers do not have playing membership' USING ERRCODE='42501';
  END IF;
 END LOOP;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_non_playing_participants() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER zzzz_non_playing_booking BEFORE INSERT OR UPDATE OF club_member_id,opponent_member_id,user_id,opponent_id,booking_type,event_id ON public.bookings FOR EACH ROW EXECUTE FUNCTION public.guard_non_playing_participants();
CREATE TRIGGER zzzz_non_playing_league BEFORE INSERT OR UPDATE OF club_member_id ON public.member_league_registrations FOR EACH ROW EXECUTE FUNCTION public.guard_non_playing_participants();
CREATE TRIGGER zzzz_non_playing_champs_registration BEFORE INSERT OR UPDATE OF club_member_id,partner_member_id ON public.club_champs_registrations FOR EACH ROW EXECUTE FUNCTION public.guard_non_playing_participants();
CREATE TRIGGER zzzz_non_playing_champs_entry BEFORE INSERT OR UPDATE OF club_member_id,partner_member_id ON public.club_champs_entries FOR EACH ROW EXECUTE FUNCTION public.guard_non_playing_participants();
CREATE TRIGGER zzzz_non_playing_doubles_pair BEFORE INSERT OR UPDATE OF member_a,member_b ON public.champ_doubles_pairs FOR EACH ROW EXECUTE FUNCTION public.guard_non_playing_participants();
CREATE TRIGGER zzzz_non_playing_challenge BEFORE INSERT OR UPDATE OF challenger_member_id,opponent_member_id ON public.challenges FOR EACH ROW EXECUTE FUNCTION public.guard_non_playing_participants();

CREATE FUNCTION public.skip_non_playing_membership_fee() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.club_members m WHERE m.id=NEW.club_member_id AND m.is_non_playing) THEN RETURN NULL; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.skip_non_playing_membership_fee() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER aaaa_skip_non_playing_membership_fee BEFORE INSERT ON public.club_member_fee_payments FOR EACH ROW EXECUTE FUNCTION public.skip_non_playing_membership_fee();