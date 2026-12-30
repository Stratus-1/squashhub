-- "Auto-enter all those selected by admin" confirmed the players' entries, but never added them to the list the
-- draw is made from (club_champs_entries): only players who answered through the link were on it. Every entry the
-- organiser makes now also lands on that list, one row per player and category (one per pair for doubles).
-- Nothing happens once a tournament has games: from then on the draw owns that list.
CREATE OR REPLACE FUNCTION public._step_sync_entry_rows(p_registration_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  r public.club_champs_registrations;
  gn int;
  v_partner uuid;
BEGIN
  SELECT * INTO r FROM public.club_champs_registrations WHERE id = p_registration_id;
  IF NOT FOUND OR r.club_member_id IS NULL OR r.confirmed_at IS NULL
     OR lower(coalesce(r.status,'')) IN ('cancelled','declined','withdrawn')
     OR coalesce(cardinality(r.division_choices), 0) = 0 THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM public.club_champs_matches WHERE champ_id = r.champ_id) THEN RETURN; END IF;

  FOREACH gn IN ARRAY r.division_choices LOOP
    v_partner := public.registration_partner_for(r, gn);
    IF v_partner IS NULL THEN
      INSERT INTO public.club_champs_entries (champ_id, club_member_id, group_number)
      VALUES (r.champ_id, r.club_member_id, gn)
      ON CONFLICT (champ_id, club_member_id, group_number) DO NOTHING;
    ELSE
      PERFORM public.champ_sync_pair_entries(r.champ_id, gn, r.club_member_id, v_partner);
    END IF;
  END LOOP;

  -- A category the organiser moved the player out of.
  DELETE FROM public.club_champs_entries e
   WHERE e.champ_id = r.champ_id AND e.club_member_id = r.club_member_id
     AND NOT (e.group_number = ANY (r.division_choices));
END;
$function$;

REVOKE ALL ON FUNCTION public._step_sync_entry_rows(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._step_sync_entry_rows(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.step_sync_admin_entrants(p_champ_id uuid, p_entrants jsonb, p_fee_due boolean, p_confirm boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_club uuid;
  m record;
  v_ids uuid[] := '{}';
  v_added int := 0; v_updated int := 0; v_removed int := 0; v_refund int := 0;
  r record;
  v_fee record;
  v_ref uuid;
  v_partners jsonb;
  v_legacy uuid;
  v_new uuid;
BEGIN
  IF NOT public.can_manage_tournament(p_champ_id) THEN
    RAISE EXCEPTION 'Not authorised to manage this tournament';
  END IF;
  SELECT club_id INTO v_club FROM public.tournaments WHERE id = p_champ_id;

  -- One registration per person; each picked event is one item in p_entrants.
  FOR m IN
    SELECT (x->>'memberId')::uuid AS member,
           array_agg(DISTINCT coalesce((x->>'division')::int, 1) ORDER BY coalesce((x->>'division')::int, 1)) AS divs,
           coalesce(jsonb_object_agg(coalesce((x->>'division')::int, 1)::text, x->>'partnerId')
                      FILTER (WHERE nullif(x->>'partnerId','') IS NOT NULL), '{}'::jsonb) AS partners
      FROM jsonb_array_elements(coalesce(p_entrants,'[]'::jsonb)) x
     GROUP BY (x->>'memberId')::uuid
  LOOP
    v_ids := v_ids || m.member;

    -- Player-made pairs fill events the organiser left without a partner.
    SELECT coalesce(jsonb_object_agg(q.g::text, q.other), '{}'::jsonb) INTO v_partners
      FROM (
        SELECT DISTINCT ON (p.group_number) p.group_number AS g,
               CASE WHEN p.member_a = m.member THEN p.member_b ELSE p.member_a END AS other
          FROM public.champ_doubles_pairs p
         WHERE p.champ_id = p_champ_id
           AND m.member IN (p.member_a, p.member_b)
           AND p.group_number = ANY (m.divs)
           AND lower(coalesce(p.status,'')) NOT IN ('cancelled','rejected','declined','withdrawn')
         ORDER BY p.group_number, (p.status = 'confirmed') DESC, p.updated_at DESC
      ) q;
    v_partners := v_partners || m.partners;  -- organiser's explicit partner wins
    SELECT (v_partners ->> k)::uuid INTO v_legacy
      FROM jsonb_object_keys(v_partners) k ORDER BY k::int LIMIT 1;

    SELECT * INTO r FROM public.club_champs_registrations WHERE champ_id = p_champ_id AND club_member_id = m.member;
    IF NOT FOUND THEN
      -- Invitation-only setups: a selected player gets no entry (and no fee) until they confirm.
      IF NOT coalesce(p_confirm, true) THEN CONTINUE; END IF;
      INSERT INTO public.club_champs_registrations
        (champ_id, club_member_id, partner_member_id, partner_confirmed, status, invited_by_admin,
         confirmed_at, confirmation_source, registration_source, division_choices, division_partners)
      VALUES (p_champ_id, m.member, v_legacy, v_legacy IS NOT NULL,
              CASE WHEN p_fee_due THEN 'pending_payment' ELSE 'invited' END, true,
              now(), 'admin', 'admin', m.divs, v_partners)
      RETURNING id INTO v_new;
      PERFORM public._step_sync_entry_rows(v_new);
      v_added := v_added + 1;
    ELSIF lower(coalesce(r.status,'')) IN ('cancelled','declined','withdrawn') THEN
      IF NOT coalesce(p_confirm, true) THEN CONTINUE; END IF;
      UPDATE public.club_champs_registrations
         SET status = CASE WHEN paid_at IS NOT NULL OR coalesce(fee_paid_cents,0) > 0 THEN 'paid'
                           WHEN p_fee_due THEN 'pending_payment' ELSE 'invited' END,
             partner_member_id = v_legacy,
             partner_confirmed = v_legacy IS NOT NULL,
             division_choices = m.divs, division_partners = v_partners,
             invited_by_admin = true, confirmed_at = now(), confirmation_source = 'admin',
             registration_source = 'admin', declined_at = NULL
       WHERE id = r.id;
      PERFORM public.ensure_tournament_entry_fee(r.id);
      PERFORM public._step_sync_entry_rows(r.id);
      v_added := v_added + 1;
    ELSIF coalesce(p_confirm, true) AND r.confirmed_at IS NULL
          AND lower(coalesce(r.status,'')) = 'invited' THEN
      -- An invitation that was never answered: the organiser's "auto-enter" choice enters the
      -- selected player now. Never marks the entry paid.
      UPDATE public.club_champs_registrations
         SET status = CASE WHEN paid_at IS NOT NULL OR coalesce(fee_paid_cents,0) > 0 THEN 'paid'
                           WHEN p_fee_due THEN 'pending_payment' ELSE 'invited' END,
             partner_member_id = v_legacy,
             partner_confirmed = v_legacy IS NOT NULL,
             division_choices = m.divs, division_partners = v_partners,
             invited_by_admin = true, confirmed_at = now(), confirmation_source = 'admin',
             registration_source = 'admin'
       WHERE id = r.id;
      PERFORM public.ensure_tournament_entry_fee(r.id);
      PERFORM public._step_sync_entry_rows(r.id);
      v_added := v_added + 1;
    ELSIF r.partner_member_id IS DISTINCT FROM v_legacy
       OR r.division_choices IS DISTINCT FROM m.divs
       OR r.division_partners IS DISTINCT FROM v_partners THEN
      UPDATE public.club_champs_registrations
         SET partner_member_id = v_legacy,
             partner_confirmed = v_legacy IS NOT NULL,
             division_choices = m.divs, division_partners = v_partners
       WHERE id = r.id;
      -- Already entered: the draw's player list follows the new category or partner.
      IF r.confirmed_at IS NOT NULL THEN PERFORM public._step_sync_entry_rows(r.id); END IF;
      v_updated := v_updated + 1;
    END IF;
  END LOOP;

  -- Organiser-entered players no longer picked at all: withdraw (history kept).
  FOR r IN
    SELECT * FROM public.club_champs_registrations
     WHERE champ_id = p_champ_id
       AND registration_source = 'admin'
       AND lower(coalesce(status,'')) NOT IN ('cancelled','declined','withdrawn')
       AND NOT (club_member_id = ANY(v_ids))
  LOOP
    UPDATE public.club_champs_registrations
       SET status = 'cancelled', confirmation_source = 'withdrawn', declined_at = now(),
           partner_member_id = NULL, partner_confirmed = false
     WHERE id = r.id;
    v_removed := v_removed + 1;

    IF r.paid_at IS NOT NULL OR coalesce(r.fee_paid_cents,0) > 0 THEN
      v_refund := v_refund + 1;
    ELSIF r.fee_payment_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM public.club_champs_registrations o
                       WHERE o.fee_payment_id = r.fee_payment_id AND o.id <> r.id
                         AND lower(coalesce(o.status,'')) NOT IN ('cancelled','declined','withdrawn')) THEN
      SELECT * INTO v_fee FROM public.club_member_fee_payments WHERE id = r.fee_payment_id AND paid = false;
      IF FOUND AND coalesce(v_fee.amount,0) > 0 THEN
        v_ref := gen_random_uuid();
        INSERT INTO public.club_journal_entries
          (club_id, club_member_id, fee_payment_id, account, debit, credit, description, journal_ref)
        VALUES
          (v_club, v_fee.club_member_id, NULL, 'tournament_income', v_fee.amount, 0, 'Tournament entry withdrawn – charge reversed: ' || coalesce(v_fee.fee_label,''), v_ref),
          (v_club, v_fee.club_member_id, NULL, 'debtors', 0, v_fee.amount, 'Tournament entry withdrawn – charge reversed: ' || coalesce(v_fee.fee_label,''), v_ref);
        INSERT INTO public.ledger_audit_log(club_id, journal_ref, action, actor_user_id, after_json, note)
        VALUES (v_club, v_ref, 'reverse', auth.uid(),
                jsonb_build_object('registration_id', r.id, 'fee_payment_id', v_fee.id, 'amount', v_fee.amount, 'club_member_id', v_fee.club_member_id),
                'Organiser replaced/removed tournament entrant');
        UPDATE public.club_champs_registrations SET fee_payment_id = NULL WHERE id = r.id;
        DELETE FROM public.club_member_fee_payments WHERE id = v_fee.id AND paid = false;
      END IF;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('added', v_added, 'updated', v_updated, 'removed', v_removed, 'refund_needed', v_refund);
END;
$function$;

REVOKE ALL ON FUNCTION public.step_sync_admin_entrants(uuid, jsonb, boolean, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.step_sync_admin_entrants(uuid, jsonb, boolean, boolean) TO authenticated, service_role;

-- Players the organiser already auto-entered, at tournaments that have no games yet.
SELECT public._step_sync_entry_rows(r.id)
  FROM public.club_champs_registrations r
  JOIN public.tournaments t ON t.id = r.champ_id
 WHERE t.beta_lifecycle->'answers'->>'autoEnterPicks' = 'true'
   AND r.confirmed_at IS NOT NULL AND r.confirmation_source = 'admin'
   AND lower(coalesce(r.status,'')) NOT IN ('cancelled','declined','withdrawn');
