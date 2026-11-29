\set QUIET on
\pset tuples_only on

-- A confirmed, paid Mixed entry adding Ladies must use the normal additional-fee
-- writer (R100 in this fixture), not the prepaid-before-category shortcut.
SELECT public.respond_tournament_invite_public(repeat('a', 64), true, 'Barnard', ARRAY[3, 2]);

DO $$
BEGIN
  IF (SELECT count(*) FROM public.ensure_calls) <> 1 THEN
    RAISE EXCEPTION 'Confirmed paid entry did not use the additional-fee writer';
  END IF;
  IF (SELECT division_choices FROM public.club_champs_registrations WHERE id = '00000000-0000-0000-0000-000000000003') <> ARRAY[2, 3] THEN
    RAISE EXCEPTION 'Ladies was not added while retaining Mixed';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.club_member_fee_payments
    WHERE id = '00000000-0000-0000-0000-000000000101' AND amount = 210 AND paid
  ) THEN
    RAISE EXCEPTION 'The original paid R210 Mixed fee was changed';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.club_member_fee_payments
    WHERE id = '00000000-0000-0000-0000-000000000102' AND amount = 100 AND NOT paid
  ) THEN
    RAISE EXCEPTION 'The separate R100 additional-category fee is missing';
  END IF;
END $$;

TRUNCATE public.ensure_calls, public.refresh_calls, public.applied_choices;

-- Even a crafted request omitting the existing category may not remove it.
SELECT public.respond_tournament_invite_public(repeat('a', 64), true, 'Barnard', ARRAY[2]);
DO $$
BEGIN
  IF (SELECT division_choices FROM public.club_champs_registrations WHERE id = '00000000-0000-0000-0000-000000000003') <> ARRAY[2, 3] THEN
    RAISE EXCEPTION 'An additive request removed an existing category';
  END IF;
END $$;

-- A genuinely prepaid, not-yet-confirmed invitation keeps its no-second-charge path.
UPDATE public.club_champs_registrations
SET confirmed_at = NULL, division_choices = NULL, status = 'pending_payment',
    fee_payment_id = '00000000-0000-0000-0000-000000000101'
WHERE id = '00000000-0000-0000-0000-000000000003';
TRUNCATE public.ensure_calls, public.refresh_calls, public.applied_choices;
SELECT public.respond_tournament_invite_public(repeat('a', 64), true, 'Barnard', ARRAY[3]);
DO $$
BEGIN
  IF (SELECT count(*) FROM public.ensure_calls) <> 0 THEN
    RAISE EXCEPTION 'Prepaid first category was charged again';
  END IF;
  IF (SELECT status FROM public.club_champs_registrations WHERE id = '00000000-0000-0000-0000-000000000003') <> 'paid' THEN
    RAISE EXCEPTION 'Prepaid first category did not complete as paid';
  END IF;
END $$;
