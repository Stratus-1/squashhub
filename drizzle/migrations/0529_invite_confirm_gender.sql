CREATE OR REPLACE FUNCTION public.champ_confirm_gender(p_champ_id uuid, p_token text, p_verify text, p_gender text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_member uuid; v_old text; v_new text; v_club uuid;
BEGIN
  v_new := CASE lower(coalesce(p_gender,'')) WHEN 'men' THEN 'Men' WHEN 'ladies' THEN 'Ladies' ELSE NULL END;
  IF v_new IS NULL THEN RAISE EXCEPTION 'Please choose Men or Ladies'; END IF;
  v_member := public.champ_actor_member(p_champ_id, p_token, p_verify);
  IF v_member IS NULL THEN RAISE EXCEPTION 'We could not find your entry'; END IF;
  SELECT gender, club_id INTO v_old, v_club FROM public.club_members WHERE id = v_member;
  IF v_old IS DISTINCT FROM v_new THEN
    UPDATE public.club_members SET gender = v_new WHERE id = v_member;
    INSERT INTO public.audit_events(club_id, actor_user_id, entity_type, entity_id, action, reason, before_data, after_data)
    VALUES (v_club, auth.uid(), 'club_member', v_member, 'tournament_gender_confirmed', 'Player confirmed gender on tournament entry',
            jsonb_build_object('gender', v_old), jsonb_build_object('gender', v_new, 'champ_id', p_champ_id));
  END IF;
  RETURN v_new;
END $$;
REVOKE ALL ON FUNCTION public.champ_confirm_gender(uuid,text,text,text) FROM public;
GRANT EXECUTE ON FUNCTION public.champ_confirm_gender(uuid,text,text,text) TO anon, authenticated;