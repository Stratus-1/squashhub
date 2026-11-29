CREATE OR REPLACE FUNCTION public.cancel_doubles_pair(p_pair_id uuid, p_token text DEFAULT NULL::text, p_verify text DEFAULT NULL::text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_pair record;
  v_me uuid;
  v_club uuid;
BEGIN
  SELECT * INTO v_pair FROM public.champ_doubles_pairs WHERE id = p_pair_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'This pairing no longer exists'; END IF;
  v_me := public.champ_actor_member(v_pair.champ_id, p_token, p_verify);
  IF v_me NOT IN (v_pair.member_a, v_pair.member_b) AND v_me IS DISTINCT FROM v_pair.payer_member_id THEN
    RAISE EXCEPTION 'This pairing is not yours';
  END IF;
  IF v_pair.status NOT IN ('pending','awaiting_payment','confirmed') THEN
    RETURN jsonb_build_object('id', v_pair.id, 'status', v_pair.status, 'already', true);
  END IF;
  IF public.champ_pairing_locked(v_pair.champ_id) THEN
    RAISE EXCEPTION 'Doubles pairs are locked by the organiser — ask them to reopen pairing';
  END IF;

  -- Cancel first: the registration/pair reciprocity trigger must not restore the
  -- old partner while the two players' registration pointers are being cleared.
  UPDATE public.champ_doubles_pairs
     SET status = 'cancelled', responded_at = now(), responded_by = v_me
   WHERE id = v_pair.id;

  UPDATE public.club_champs_registrations r
     SET division_partners = COALESCE(r.division_partners, '{}'::jsonb) - v_pair.group_number::text,
         partner_member_id = CASE
           WHEN (r.club_member_id = v_pair.member_a AND r.partner_member_id = v_pair.member_b)
             OR (r.club_member_id = v_pair.member_b AND r.partner_member_id = v_pair.member_a)
           THEN NULL ELSE r.partner_member_id END
   WHERE r.champ_id = v_pair.champ_id
     AND r.club_member_id IN (v_pair.member_a, v_pair.member_b)
     AND lower(COALESCE(r.status, '')) NOT IN ('cancelled','declined','withdrawn');

  UPDATE public.club_champs_entries
     SET partner_member_id = NULL
   WHERE champ_id = v_pair.champ_id AND group_number = v_pair.group_number
     AND club_member_id IN (v_pair.member_a, v_pair.member_b);

  SELECT club_id INTO v_club FROM public.tournaments WHERE id = v_pair.champ_id;
  INSERT INTO public.audit_events (club_id, actor_user_id, entity_type, entity_id, action, reason, before_data, after_data)
  VALUES (v_club, auth.uid(), 'champ_doubles_pair', v_pair.id, 'player_partner_removed',
          'A player removed their doubles partner from their personal entry link',
          jsonb_build_object('status', v_pair.status, 'group_number', v_pair.group_number),
          jsonb_build_object('status', 'cancelled', 'removed_by_member_id', v_me));

  RETURN jsonb_build_object('id', v_pair.id, 'status', 'cancelled');
END;
$function$;

CREATE OR REPLACE FUNCTION public.withdraw_tournament_category_public(
  p_token text,
  p_group_number integer,
  p_verify text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_reg record;
  v_champ record;
  v_member record;
  v_deadline timestamptz;
  v_choices integer[];
  v_pair_ids uuid[];
  v_category_paid boolean;
  v_club uuid;
BEGIN
  IF p_token IS NULL OR length(p_token) < 32 THEN
    RAISE EXCEPTION 'This invitation link is not valid';
  END IF;

  SELECT * INTO v_reg
    FROM public.club_champs_registrations
   WHERE invite_token = p_token
   FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'This invitation link is not valid'; END IF;

  SELECT id, name, user_id INTO v_member FROM public.club_members WHERE id = v_reg.club_member_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'This invitation link is not valid'; END IF;

  IF NOT (auth.uid() IS NOT NULL AND v_member.user_id IS NOT NULL AND auth.uid() = v_member.user_id) THEN
    IF NOT public.invite_verification_ok(v_reg.club_member_id, p_verify) THEN
      RAISE EXCEPTION 'We could not verify that this invitation is yours. Please check the detail you entered.';
    END IF;
  END IF;

  SELECT * INTO v_champ FROM public.club_champs WHERE id = v_reg.champ_id;
  IF v_reg.confirmed_at IS NULL OR lower(COALESCE(v_reg.status, '')) IN ('cancelled','declined','withdrawn','withdrawn_keep_position') THEN
    RAISE EXCEPTION 'This entry is not active';
  END IF;
  IF p_group_number IS NULL OR NOT (p_group_number = ANY (COALESCE(v_reg.division_choices, '{}'::integer[]))) THEN
    RAISE EXCEPTION 'You are not entered in this category';
  END IF;

  IF NOT COALESCE(v_champ.withdrawals_allowed, true) THEN
    RAISE EXCEPTION 'This tournament does not allow players to withdraw themselves. Please contact the organiser.';
  END IF;
  v_deadline := public.tournament_withdrawal_deadline(v_champ.start_date, v_champ.withdrawal_cutoff_days);
  IF v_deadline IS NOT NULL AND now() > v_deadline THEN
    RAISE EXCEPTION 'Withdrawals for this tournament closed on %. Please contact the organiser.', to_char(v_deadline, 'DD Mon YYYY');
  END IF;

  -- A public link must never delete a played result or silently rewrite a draw.
  -- Once this player has a fixture in the category, the organiser uses the
  -- controlled withdrawal path (played results stay; future games become byes).
  IF EXISTS (
    SELECT 1 FROM public.club_champs_matches m
     WHERE m.champ_id = v_reg.champ_id AND m.group_number = p_group_number
       AND v_reg.club_member_id IN (m.player_a_member_id, m.player_b_member_id, m.partner_a_member_id, m.partner_b_member_id)
  ) THEN
    RAISE EXCEPTION 'This category already has fixtures for you. Please contact the organiser to withdraw so existing games and results stay protected.';
  END IF;

  -- Read settlement before cancelling the pair. A paid or partner-covered
  -- category is withdrawal-only: no refund, credit, recharge or fee adjustment.
  v_category_paid := COALESCE(public.champ_member_event_paid(v_reg.champ_id, v_reg.club_member_id, p_group_number), false);
  v_choices := array_remove(COALESCE(v_reg.division_choices, '{}'::integer[]), p_group_number);

  SELECT COALESCE(array_agg(p.id), '{}'::uuid[]) INTO v_pair_ids
    FROM public.champ_doubles_pairs p
   WHERE p.champ_id = v_reg.champ_id AND p.group_number = p_group_number
     AND p.status IN ('pending','awaiting_payment','confirmed')
     AND v_reg.club_member_id IN (p.member_a, p.member_b);

  UPDATE public.champ_doubles_pairs
     SET status = 'cancelled', responded_at = now(), responded_by = v_reg.club_member_id, updated_at = now()
   WHERE id = ANY (v_pair_ids);

  -- The former partner stays entered in the category but becomes unpaired.
  UPDATE public.club_champs_registrations r
     SET division_partners = COALESCE(r.division_partners, '{}'::jsonb) - p_group_number::text,
         partner_member_id = CASE WHEN EXISTS (
           SELECT 1 FROM public.champ_doubles_pairs p
            WHERE p.id = ANY (v_pair_ids)
              AND ((p.member_a = r.club_member_id AND p.member_b = r.partner_member_id)
                OR (p.member_b = r.club_member_id AND p.member_a = r.partner_member_id))
         ) THEN NULL ELSE r.partner_member_id END
   WHERE r.champ_id = v_reg.champ_id
     AND (r.club_member_id = v_reg.club_member_id OR EXISTS (
       SELECT 1 FROM public.champ_doubles_pairs p
        WHERE p.id = ANY (v_pair_ids) AND r.club_member_id IN (p.member_a, p.member_b)
     ));

  UPDATE public.club_champs_entries e
     SET partner_member_id = NULL
   WHERE e.champ_id = v_reg.champ_id AND e.group_number = p_group_number
     AND (e.club_member_id = v_reg.club_member_id OR EXISTS (
       SELECT 1 FROM public.champ_doubles_pairs p
        WHERE p.id = ANY (v_pair_ids) AND e.club_member_id IN (p.member_a, p.member_b)
     ));

  UPDATE public.club_champs_registrations r
     SET division_choices = CASE WHEN cardinality(v_choices) = 0 THEN NULL ELSE v_choices END,
         division_partners = COALESCE(r.division_partners, '{}'::jsonb) - p_group_number::text,
         status = CASE WHEN cardinality(v_choices) = 0 THEN 'cancelled' ELSE r.status END,
         confirmed_at = CASE WHEN cardinality(v_choices) = 0 THEN NULL ELSE r.confirmed_at END,
         confirmed_by = CASE WHEN cardinality(v_choices) = 0 THEN NULL ELSE r.confirmed_by END,
         confirmation_source = CASE WHEN cardinality(v_choices) = 0 THEN 'withdrawn' ELSE r.confirmation_source END,
         declined_at = CASE WHEN cardinality(v_choices) = 0 THEN now() ELSE r.declined_at END,
         invite_viewed_at = COALESCE(r.invite_viewed_at, now())
   WHERE r.id = v_reg.id;

  DELETE FROM public.club_champs_entries
   WHERE champ_id = v_reg.champ_id AND club_member_id = v_reg.club_member_id AND group_number = p_group_number;

  -- Only a wholly unpaid partial withdrawal reprices what is still owed. The
  -- existing audited writer preserves paid rows; paid withdrawals skip it entirely.
  IF NOT v_category_paid AND cardinality(v_choices) > 0 THEN
    PERFORM public.refresh_tournament_entry_fee(v_reg.id);
  END IF;

  SELECT club_id INTO v_club FROM public.tournaments WHERE id = v_reg.champ_id;
  INSERT INTO public.audit_events (club_id, actor_user_id, entity_type, entity_id, action, reason, before_data, after_data)
  VALUES (v_club, auth.uid(), 'club_champs_registration', v_reg.id, 'player_category_withdrawn',
          'A player withdrew from one category using their personal entry link',
          jsonb_build_object('division_choices', v_reg.division_choices, 'group_number', p_group_number, 'category_paid', v_category_paid),
          jsonb_build_object('remaining_divisions', v_choices, 'cancelled_pair_ids', v_pair_ids,
                             'registration_status', CASE WHEN cardinality(v_choices) = 0 THEN 'cancelled' ELSE v_reg.status END,
                             'fee_refreshed', NOT v_category_paid AND cardinality(v_choices) > 0));

  RETURN jsonb_build_object(
    'status', CASE WHEN cardinality(v_choices) = 0 THEN 'cancelled' ELSE 'category_withdrawn' END,
    'champ_id', v_reg.champ_id,
    'registration_id', v_reg.id,
    'group_number', p_group_number,
    'remaining_divisions', v_choices,
    'paid_withdrawal_only', v_category_paid
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.cancel_doubles_pair(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cancel_doubles_pair(uuid, text, text) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.withdraw_tournament_category_public(text, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.withdraw_tournament_category_public(text, integer, text) TO anon, authenticated, service_role;
