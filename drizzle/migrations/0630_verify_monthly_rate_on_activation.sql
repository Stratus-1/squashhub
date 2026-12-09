DO $$
DECLARE
  v_fee uuid; v_member uuid; v_club uuid; v_user uuid; v_cat uuid; v_rail text; v_mid uuid;
  v_amt numeric; v_bal0 numeric; v_bal1 numeric; v_n int;
BEGIN
  BEGIN
    SELECT f.id, m.id, m.club_id, m.user_id, m.fee_category_id INTO v_fee, v_member, v_club, v_user, v_cat
      FROM public.club_member_fee_payments f JOIN public.club_members m ON m.id = f.club_member_id
     WHERE f.invoice_number = 'INV-2027-00226' AND f.amount = 2580 AND f.paid = false AND f.recurring_rate_applied_at IS NULL;
    IF v_fee IS NULL THEN RAISE EXCEPTION 'ROLLBACK_OK'; END IF; -- nothing to trial on this database
    SELECT rail INTO v_rail FROM public.stitch_mandates WHERE rail IS NOT NULL LIMIT 1;
    SELECT COALESCE(sum(debit - credit), 0) INTO v_bal0 FROM public.club_journal_entries WHERE account = 'debtors' AND club_member_id = v_member;

    INSERT INTO public.stitch_mandates (club_id, club_member_id, user_id, gateway, rail, max_amount_cents, status, fee_category_id, debit_day)
    VALUES (v_club, v_member, v_user, 'stitch', v_rail, 23500, 'pending', v_cat, 1) RETURNING id INTO v_mid;
    UPDATE public.stitch_mandates SET status = 'active' WHERE id = v_mid;

    SELECT amount INTO v_amt FROM public.club_member_fee_payments WHERE id = v_fee;
    IF v_amt <> 2820 THEN RAISE EXCEPTION 'TEST_FAIL invoice is % not 2820', v_amt; END IF;
    SELECT COALESCE(sum(debit - credit), 0) INTO v_bal1 FROM public.club_journal_entries WHERE account = 'debtors' AND club_member_id = v_member;
    IF v_bal1 - v_bal0 <> 240 THEN RAISE EXCEPTION 'TEST_FAIL account moved by % not 240', v_bal1 - v_bal0; END IF;
    IF (SELECT COALESCE(sum(debit - credit), 0) FROM public.club_journal_entries WHERE fee_payment_id = v_fee) <> 0 THEN
      RAISE EXCEPTION 'TEST_FAIL journal does not balance';
    END IF;

    UPDATE public.stitch_mandates SET status = 'pending' WHERE id = v_mid;
    UPDATE public.stitch_mandates SET status = 'active' WHERE id = v_mid;
    SELECT amount INTO v_amt FROM public.club_member_fee_payments WHERE id = v_fee;
    IF v_amt <> 2820 THEN RAISE EXCEPTION 'TEST_FAIL second activation changed invoice to %', v_amt; END IF;
    SELECT count(*) INTO v_n FROM public.audit_events WHERE action = 'fee_monthly_rate_applied' AND entity_id = v_fee;
    IF v_n <> 1 THEN RAISE EXCEPTION 'TEST_FAIL % audit rows', v_n; END IF;

    RAISE EXCEPTION 'ROLLBACK_OK';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'ROLLBACK_OK' THEN RAISE; END IF;
  END;
END $$;