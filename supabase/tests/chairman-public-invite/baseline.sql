CREATE OR REPLACE FUNCTION public.respond_tournament_invite_public(p_token text, p_accept boolean, p_verify text DEFAULT NULL::text, p_divisions integer[] DEFAULT NULL::integer[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_reg record;
  v_champ record;
  v_member record;
  v_fee_id uuid;
  v_amount numeric;
  v_next_status text;
  v_label text;
  v_status text;
  v_allowed int[];
  v_choices int[];
BEGIN
  IF p_token IS NULL OR length(p_token) < 32 THEN
    RAISE EXCEPTION 'This invitation link is not valid';
  END IF;

  SELECT * INTO v_reg FROM public.club_champs_registrations WHERE invite_token = p_token;
  IF NOT FOUND THEN RAISE EXCEPTION 'This invitation link is not valid'; END IF;
  IF v_reg.invite_revoked_at IS NOT NULL THEN RAISE EXCEPTION 'This invitation has been withdrawn'; END IF;

  SELECT id, name, phone, user_id INTO v_member FROM public.club_members WHERE id = v_reg.club_member_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'This invitation link is not valid'; END IF;

  IF NOT (auth.uid() IS NOT NULL AND v_member.user_id IS NOT NULL AND auth.uid() = v_member.user_id) THEN
    IF NOT public.invite_verification_ok(v_reg.club_member_id, p_verify) THEN
      RAISE EXCEPTION 'We could not verify that this invitation is yours. Please check the detail you entered.';
    END IF;
  END IF;

  SELECT * INTO v_champ FROM public.club_champs WHERE id = v_reg.champ_id;
  v_status := lower(COALESCE(v_reg.status, ''));

  IF p_accept AND v_reg.confirmed_at IS NOT NULL
     AND v_status IN ('paid','waived','registered','active','pending_payment','pending_eft')
     AND p_divisions IS NULL THEN
    RETURN jsonb_build_object('status', v_reg.status, 'champ_id', v_reg.champ_id, 'registration_id', v_reg.id, 'already', true);
  END IF;
  IF NOT p_accept AND v_status = 'cancelled' THEN
    RETURN jsonb_build_object('status', 'cancelled', 'champ_id', v_reg.champ_id, 'registration_id', v_reg.id, 'already', true);
  END IF;

  IF p_accept AND v_champ.registration_closes_at IS NOT NULL AND now() > v_champ.registration_closes_at THEN
    RAISE EXCEPTION 'Entries for this tournament have closed';
  END IF;

  IF NOT p_accept THEN
    UPDATE public.club_champs_registrations
       SET status = 'cancelled', confirmed_at = NULL, confirmed_by = NULL,
           confirmation_source = NULL, declined_at = COALESCE(declined_at, now()),
           invite_viewed_at = COALESCE(invite_viewed_at, now())
     WHERE id = v_reg.id;
    RETURN jsonb_build_object('status', 'cancelled', 'champ_id', v_reg.champ_id, 'registration_id', v_reg.id);
  END IF;

  IF p_divisions IS NOT NULL AND array_length(p_divisions, 1) > 0 THEN
    SELECT array_agg((d ->> 'group_number')::int)
      INTO v_allowed
      FROM jsonb_array_elements(public.tournament_division_options(v_reg.champ_id, v_reg.club_member_id)) d;
    SELECT array_agg(DISTINCT x) INTO v_choices
      FROM unnest(p_divisions) x WHERE x = ANY (COALESCE(v_allowed, '{}'));
    IF COALESCE(array_length(v_choices, 1), 0) = 0 THEN
      RAISE EXCEPTION 'Please choose at least one division you are eligible for';
    END IF;
    -- An existing self-service entry may add categories through its link, never remove them.
    IF v_reg.confirmed_at IS NOT NULL THEN
      SELECT array_agg(DISTINCT x ORDER BY x)
        INTO v_choices
        FROM unnest(COALESCE(v_reg.division_choices, '{}'::int[]) || COALESCE(v_choices, '{}'::int[])) AS x;
    END IF;
    UPDATE public.club_champs_registrations SET division_choices = v_choices WHERE id = v_reg.id;
  END IF;

  v_amount := COALESCE(v_champ.entry_fee_cents, 0)::numeric / 100;

  -- A card payment that arrived before a category was chosen is already recorded
  -- as a paid fee on this entry (champ_hold_unentered_payment): accepting completes
  -- the entry without raising a second charge.
  IF v_reg.confirmed_at IS NULL
     AND COALESCE(v_reg.fee_paid_cents, 0) > 0 AND v_reg.fee_payment_id IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.club_member_fee_payments f WHERE f.id = v_reg.fee_payment_id AND f.paid) THEN
    v_fee_id := v_reg.fee_payment_id;
    v_next_status := 'paid';
  ELSIF COALESCE(v_champ.payment_required, false) AND v_amount > 0 THEN
    -- Charge what this player owes for the categories they pay for themselves
    -- (package price, less any partner cover), via the one idempotent fee writer.
    v_fee_id := public.ensure_tournament_entry_fee(v_reg.id);
    v_next_status := CASE WHEN v_status = 'pending_eft' THEN 'pending_eft' ELSE 'pending_payment' END;
  ELSE
    v_next_status := 'paid';
  END IF;

  UPDATE public.club_champs_registrations
     SET status = v_next_status,
         fee_payment_id = COALESCE(v_fee_id, fee_payment_id),
         confirmed_at = COALESCE(confirmed_at, now()),
         confirmed_by = COALESCE(confirmed_by, auth.uid(), confirmed_by),
         confirmation_source = COALESCE(confirmation_source, 'invite_link'),
         declined_at = NULL,
         invite_viewed_at = COALESCE(invite_viewed_at, now())
   WHERE id = v_reg.id;

  PERFORM public.apply_registration_division_choices(v_reg.id);
  -- Now confirmed: bring an existing unpaid fee in line with the categories and covers.
  PERFORM public.refresh_tournament_entry_fee(v_reg.id);

  RETURN jsonb_build_object('status', v_next_status, 'fee_payment_id', v_fee_id,
                            'champ_id', v_reg.champ_id, 'registration_id', v_reg.id);
END;
$function$;
