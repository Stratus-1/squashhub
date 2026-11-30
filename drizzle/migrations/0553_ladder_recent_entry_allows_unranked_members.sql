CREATE OR REPLACE FUNCTION public.refresh_recent_competition_ladder()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE mids uuid[]; mid uuid; cid uuid; lc public.ladder_configs%ROWTYPE; member_row public.club_members%ROWTYPE; n int; next_pos int; mixed boolean;
BEGIN
 IF TG_TABLE_NAME='club_champs_matches' THEN
  mids:=ARRAY[NEW.player_a_member_id,NEW.player_b_member_id,NEW.partner_a_member_id,NEW.partner_b_member_id];
 ELSIF TG_TABLE_NAME='league_match_results' THEN
  mids:=ARRAY[NEW.home_player_member_id,NEW.away_player_member_id,NEW.home_player2_member_id,NEW.away_player2_member_id];
 ELSE
  mids:=ARRAY[NEW.player_a_member_id,NEW.player_b_member_id];
 END IF;
 FOREACH mid IN ARRAY mids LOOP
  SELECT * INTO member_row FROM public.club_members WHERE id=mid;
  IF NOT FOUND OR member_row.role='visitor' OR member_row.status<>'active' OR coalesce(member_row.billing_exempt,false) OR member_row.ladder_position IS NOT NULL THEN CONTINUE; END IF;
  cid:=member_row.club_id;
  SELECT * INTO lc FROM public.ladder_configs WHERE club_id=cid;
  IF NOT FOUND OR NOT lc.active_only OR lc.unranked_entry_approval<>'auto' OR lc.unranked_entry_mode<>'after_results' THEN CONTINUE; END IF;
  SELECT a.results INTO n FROM public._club_recent_competition_activity(cid) a WHERE a.club_member_id=mid;
  IF coalesce(n,0)<lc.unranked_entry_results THEN CONTINUE; END IF;
  SELECT mixed_ladder_enabled INTO mixed FROM public.clubs WHERE id=cid FOR UPDATE;
  SELECT coalesce(max(cm.ladder_position),0)+1 INTO next_pos FROM public.club_members cm
  WHERE cm.club_id=cid AND (coalesce(mixed,false) OR
    (lower(coalesce(cm.gender,'')) IN ('female','ladies','f'))=(lower(coalesce(member_row.gender,'')) IN ('female','ladies','f')));
  PERFORM set_config('app.ladder_change_source','competition_entry',true);
  UPDATE public.club_members SET ladder_position=next_pos WHERE id=mid AND club_id=cid AND ladder_position IS NULL;
 END LOOP;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.refresh_recent_competition_ladder() FROM PUBLIC,anon,authenticated;