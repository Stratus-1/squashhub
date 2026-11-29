\set QUIET on
\pset tuples_only on

-- Removing a partner preserves both entries and all fees, but clears both sides.
CALL public.seed_scenario();
SELECT public.cancel_doubles_pair('00000000-0000-0000-0000-000000000200', repeat('a', 64), 'Barnard');
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.champ_doubles_pairs WHERE id = '00000000-0000-0000-0000-000000000200' AND status = 'cancelled') THEN
    RAISE EXCEPTION 'The old pair was not cancelled';
  END IF;
  IF (SELECT division_choices FROM public.club_champs_registrations WHERE id = '00000000-0000-0000-0000-000000000020') <> ARRAY[2,3]
     OR (SELECT division_choices FROM public.club_champs_registrations WHERE id = '00000000-0000-0000-0000-000000000021') <> ARRAY[2] THEN
    RAISE EXCEPTION 'Partner removal changed a category entry';
  END IF;
  IF (SELECT division_partners ? '2' FROM public.club_champs_registrations WHERE id = '00000000-0000-0000-0000-000000000020')
     OR (SELECT division_partners ? '2' FROM public.club_champs_registrations WHERE id = '00000000-0000-0000-0000-000000000021') THEN
    RAISE EXCEPTION 'A reciprocal partner pointer survived removal';
  END IF;
  IF (SELECT count(*) FROM public.club_champs_entries WHERE group_number = 2 AND partner_member_id IS NOT NULL) <> 0 THEN
    RAISE EXCEPTION 'An entry still points at the removed partner';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.club_member_fee_payments WHERE id = '00000000-0000-0000-0000-000000000100' AND amount = 310 AND paid) THEN
    RAISE EXCEPTION 'Partner removal changed the paid fee';
  END IF;
  IF (SELECT count(*) FROM public.refresh_calls) <> 0 THEN
    RAISE EXCEPTION 'Partner removal unexpectedly repriced fees';
  END IF;
END $$;

-- Paid Ladies withdrawal removes only Ladies; Mixed and Neill remain reciprocal.
CALL public.seed_scenario();
SELECT public.withdraw_tournament_category_public(repeat('a', 64), 2, 'Barnard');
DO $$
BEGIN
  IF (SELECT division_choices FROM public.club_champs_registrations WHERE id = '00000000-0000-0000-0000-000000000020') <> ARRAY[3] THEN
    RAISE EXCEPTION 'Paid withdrawal did not retain only Mixed';
  END IF;
  IF (SELECT status FROM public.club_champs_registrations WHERE id = '00000000-0000-0000-0000-000000000020') <> 'paid' THEN
    RAISE EXCEPTION 'Partial withdrawal cancelled the whole registration';
  END IF;
  IF (SELECT division_choices FROM public.club_champs_registrations WHERE id = '00000000-0000-0000-0000-000000000021') <> ARRAY[2]
     OR (SELECT division_partners ? '2' FROM public.club_champs_registrations WHERE id = '00000000-0000-0000-0000-000000000021') THEN
    RAISE EXCEPTION 'The former partner did not stay entered and unpaired';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.champ_doubles_pairs WHERE id = '00000000-0000-0000-0000-000000000200' AND status = 'cancelled')
     OR NOT EXISTS (SELECT 1 FROM public.champ_doubles_pairs WHERE id = '00000000-0000-0000-0000-000000000201' AND status = 'confirmed') THEN
    RAISE EXCEPTION 'Withdrawal changed the wrong pair';
  END IF;
  IF EXISTS (SELECT 1 FROM public.club_champs_entries WHERE club_member_id = '00000000-0000-0000-0000-000000000002' AND group_number = 2)
     OR NOT EXISTS (SELECT 1 FROM public.club_champs_entries WHERE club_member_id = '00000000-0000-0000-0000-000000000002' AND group_number = 3) THEN
    RAISE EXCEPTION 'Category entries were not removed selectively';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.club_member_fee_payments WHERE id = '00000000-0000-0000-0000-000000000100' AND amount = 310 AND paid)
     OR (SELECT count(*) FROM public.club_member_fee_payments) <> 1 THEN
    RAISE EXCEPTION 'Paid withdrawal changed, refunded or recharged a fee';
  END IF;
  IF (SELECT count(*) FROM public.refresh_calls) <> 0 THEN
    RAISE EXCEPTION 'Paid withdrawal triggered a fee or balance recalculation';
  END IF;
  IF (SELECT count(*) FROM public.audit_events WHERE action = 'player_category_withdrawn') <> 1 THEN
    RAISE EXCEPTION 'Category withdrawal was not audited';
  END IF;
END $$;

-- An entirely unpaid partial withdrawal uses the existing fee refresh once.
CALL public.seed_scenario();
UPDATE public.club_member_fee_payments SET paid = false;
UPDATE public.club_champs_registrations SET status = 'pending_payment', fee_paid_cents = 0
WHERE id = '00000000-0000-0000-0000-000000000020';
SELECT public.withdraw_tournament_category_public(repeat('a', 64), 2, 'Barnard');
DO $$
BEGIN
  IF (SELECT count(*) FROM public.refresh_calls WHERE registration_id = '00000000-0000-0000-0000-000000000020') <> 1 THEN
    RAISE EXCEPTION 'Unpaid partial withdrawal did not reprice exactly once';
  END IF;
END $$;

-- A saved fixture blocks public withdrawal and leaves the complete pair intact.
CALL public.seed_scenario();
INSERT INTO public.club_champs_matches(champ_id, group_number, player_a_member_id, player_b_member_id)
VALUES ('00000000-0000-0000-0000-000000000001', 2,
        '00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000003');
DO $$
BEGIN
  BEGIN
    PERFORM public.withdraw_tournament_category_public(repeat('a', 64), 2, 'Barnard');
    RAISE EXCEPTION 'Fixture-bearing category withdrawal unexpectedly succeeded';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%already has fixtures%' THEN RAISE; END IF;
  END;
  IF (SELECT division_choices FROM public.club_champs_registrations WHERE id = '00000000-0000-0000-0000-000000000020') <> ARRAY[2,3]
     OR NOT EXISTS (SELECT 1 FROM public.champ_doubles_pairs WHERE id = '00000000-0000-0000-0000-000000000200' AND status = 'confirmed') THEN
    RAISE EXCEPTION 'Blocked withdrawal changed entries or pairs';
  END IF;
END $$;

-- Wrong identity proof cannot remove a category.
CALL public.seed_scenario();
DO $$
BEGIN
  BEGIN
    PERFORM public.withdraw_tournament_category_public(repeat('a', 64), 2, 'Wrong');
    RAISE EXCEPTION 'Wrong verification unexpectedly succeeded';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%could not verify%' THEN RAISE; END IF;
  END;
  IF (SELECT division_choices FROM public.club_champs_registrations WHERE id = '00000000-0000-0000-0000-000000000020') <> ARRAY[2,3] THEN
    RAISE EXCEPTION 'Failed verification changed the entry';
  END IF;
END $$;

-- Removing the final category cancels the entry but never alters its paid fee.
CALL public.seed_scenario();
UPDATE public.champ_doubles_pairs SET status = 'cancelled' WHERE id = '00000000-0000-0000-0000-000000000201';
UPDATE public.club_champs_registrations SET division_choices = ARRAY[2], division_partners = division_partners - '3'
WHERE id = '00000000-0000-0000-0000-000000000020';
DELETE FROM public.club_champs_entries WHERE club_member_id = '00000000-0000-0000-0000-000000000002' AND group_number = 3;
SELECT public.withdraw_tournament_category_public(repeat('a', 64), 2, 'Barnard');
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.club_champs_registrations WHERE id = '00000000-0000-0000-0000-000000000020' AND status = 'cancelled' AND division_choices IS NULL) THEN
    RAISE EXCEPTION 'Final-category withdrawal did not cancel the registration';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.club_member_fee_payments WHERE id = '00000000-0000-0000-0000-000000000100' AND amount = 310 AND paid)
     OR (SELECT count(*) FROM public.refresh_calls) <> 0 THEN
    RAISE EXCEPTION 'Final paid-category withdrawal changed money';
  END IF;
END $$;
