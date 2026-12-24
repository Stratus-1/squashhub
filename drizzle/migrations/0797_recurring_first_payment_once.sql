-- A recurring arrangement's first charge is one payment: record it once,
-- whichever of the payment confirmation or the activation arrives first,
-- and when two activation reports arrive together.
CREATE OR REPLACE FUNCTION public.record_mandate_initial_payment(_mandate_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  m public.stitch_mandates%ROWTYPE;
  v_when timestamptz;
  v_total numeric;
  v_remaining numeric;
  v_tx_id uuid;
  v_existing_tx uuid;
  v_existing_col uuid;
  v_fee record;
  v_part_ref uuid;
  v_settled integer := 0;
BEGIN
  -- Lock the arrangement: the provider notice, the member's screen and the
  -- five-minute sweep can all report the activation at the same moment.
  SELECT * INTO m FROM public.stitch_mandates WHERE id = _mandate_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'reason', 'not_found'); END IF;
  IF m.status <> 'active' THEN RETURN jsonb_build_object('ok', false, 'reason', 'not_active'); END IF;
  IF m.initial_payment_tx_id IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'already', true);
  END IF;

  -- The first charge is one payment. When its payment confirmation has
  -- already been recorded (settling fees or as credit), only link to it.
  SELECT c.id,
         (SELECT t.id FROM public.member_credit_transactions t
           WHERE t.reference = 'stitch-col:' || c.id::text
           ORDER BY t.created_at ASC LIMIT 1)
    INTO v_existing_col, v_existing_tx
  FROM public.stitch_collections c
  WHERE c.mandate_id = m.id
    AND c.posted_at IS NOT NULL
    AND COALESCE(c.amount_cents, 0) > 0
  ORDER BY COALESCE(c.settled_at, c.posted_at) ASC
  LIMIT 1;
  IF v_existing_col IS NOT NULL THEN
    UPDATE public.stitch_mandates
      SET initial_payment_tx_id = COALESCE(v_existing_tx, v_existing_col)
    WHERE id = m.id;
    RETURN jsonb_build_object('ok', true, 'already', true, 'reason', 'collection_recorded');
  END IF;

  v_when := COALESCE(m.authorised_at, m.updated_at, now());

  v_total := COALESCE(
    m.initial_amount_cents,
    CASE WHEN m.mandate_type = 'subscription' THEN m.max_amount_cents ELSE 0 END
  )::numeric / 100.0;
  IF v_total <= 0 THEN RETURN jsonb_build_object('ok', true, 'skipped', 'no_initial_charge'); END IF;

  IF EXISTS (
    SELECT 1 FROM public.member_credit_transactions
    WHERE club_member_id = m.club_member_id
      AND method = 'card'
      AND reference = COALESCE(m.stitch_mandate_id, m.id::text)
  ) THEN
    RETURN jsonb_build_object('ok', true, 'already', true);
  END IF;

  v_remaining := v_total;

  FOR v_fee IN
    SELECT id, amount, fee_label
    FROM public.club_member_fee_payments
    WHERE club_member_id = m.club_member_id
      AND paid IS NOT TRUE
      AND COALESCE(amount, 0) > 0
    ORDER BY created_at ASC
  LOOP
    EXIT WHEN v_remaining <= 0;
    IF v_fee.amount <= v_remaining THEN
      UPDATE public.club_member_fee_payments
        SET paid = true, paid_at = v_when
      WHERE id = v_fee.id;
      UPDATE public.club_journal_entries
        SET created_at = v_when
      WHERE fee_payment_id = v_fee.id AND credit > 0 AND account = 'debtors';
      UPDATE public.club_journal_entries
        SET created_at = v_when
      WHERE fee_payment_id = v_fee.id AND debit > 0 AND account = 'bank_current';
      v_remaining := v_remaining - v_fee.amount;
      v_settled := v_settled + 1;
    ELSE
      -- Partial instalment: reduce the outstanding fee and book the payment.
      v_part_ref := gen_random_uuid();
      INSERT INTO public.club_journal_entries
        (club_id, club_member_id, fee_payment_id, account, debit, credit, description, journal_ref, created_at)
      VALUES
        (m.club_id, m.club_member_id, v_fee.id, 'bank_current', v_remaining, 0,
         'Part payment: ' || COALESCE(v_fee.fee_label, 'membership') || ' [Stitch]', v_part_ref, v_when),
        (m.club_id, m.club_member_id, v_fee.id, 'debtors', 0, v_remaining,
         'Part payment: ' || COALESCE(v_fee.fee_label, 'membership') || ' [Stitch]', v_part_ref, v_when);
      UPDATE public.club_member_fee_payments SET amount = amount - v_remaining WHERE id = v_fee.id;
      v_remaining := 0;
      v_settled := v_settled + 1;
    END IF;
  END LOOP;

  IF v_remaining > 0 THEN
    INSERT INTO public.member_credit_transactions
      (user_id, club_id, club_member_id, amount, type, method, status,
       description, reference, created_at, confirmed_at)
    VALUES
      (m.user_id, m.club_id, m.club_member_id, v_remaining, 'debit', 'card', 'confirmed',
       'Recurring payment setup - first charge [Stitch]',
       COALESCE(m.stitch_mandate_id, m.id::text), v_when, v_when)
    RETURNING id INTO v_tx_id;

    UPDATE public.club_journal_entries
      SET created_at = v_when
    WHERE transaction_id = v_tx_id;
  END IF;

  PERFORM public.post_gateway_fee(m.club_id, m.id, v_total, 'Recurring payment setup - first charge [Stitch]', m.club_member_id);

  UPDATE public.stitch_mandates
    SET initial_payment_tx_id = COALESCE(v_tx_id, m.id),
        initial_amount_cents = COALESCE(initial_amount_cents, (v_total * 100)::int)
  WHERE id = m.id;

  RETURN jsonb_build_object(
    'ok', true, 'amount', v_total, 'fees_settled', v_settled,
    'on_account', v_remaining, 'effective_date', v_when
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.record_collection_payment(_collection_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  c public.stitch_collections%ROWTYPE;
  m public.stitch_mandates%ROWTYPE;
  v_when timestamptz;
  v_total numeric;
  v_remaining numeric;
  v_tx_id uuid;
  v_fee record;
  v_ref text;
  v_part_ref uuid;
  v_settled integer := 0;
BEGIN
  SELECT * INTO c FROM public.stitch_collections WHERE id = _collection_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'reason', 'not_found'); END IF;

  IF c.posted_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'already', true);
  END IF;

  SELECT * INTO m FROM public.stitch_mandates WHERE id = c.mandate_id FOR UPDATE;

  -- The first charge is one payment. When the activation already recorded
  -- it, this unscheduled confirmation of the same charge only links to it.
  IF m.id IS NOT NULL
     AND m.initial_payment_tx_id IS NOT NULL
     AND m.authorised_at IS NOT NULL
     AND COALESCE(m.mandate_type, '') = 'subscription'
     AND COALESCE(c.gateway, 'stitch') = 'stitch'
     AND c.submitted_at IS NULL
     AND c.retry_of IS NULL
     AND c.fee_payable_id IS NULL
     AND c.amount_cents = COALESCE(m.initial_amount_cents, m.max_amount_cents)
     AND c.created_at <= m.authorised_at + interval '2 hours'
     AND (m.initial_payment_tx_id = m.id
          OR EXISTS (SELECT 1 FROM public.member_credit_transactions t
                     WHERE t.id = m.initial_payment_tx_id
                       AND COALESCE(t.reference, '') NOT LIKE 'stitch-col:%'))
     AND NOT EXISTS (SELECT 1 FROM public.stitch_collections o
                     WHERE o.mandate_id = m.id AND o.id <> c.id AND o.posted_at IS NOT NULL)
  THEN
    UPDATE public.stitch_collections SET posted_at = now() WHERE id = c.id;
    RETURN jsonb_build_object('ok', true, 'already', true, 'reason', 'initial_charge_recorded');
  END IF;

  v_ref := 'stitch-col:' || c.id::text;
  IF EXISTS (
    SELECT 1 FROM public.member_credit_transactions WHERE reference = v_ref
  ) THEN
    UPDATE public.stitch_collections SET posted_at = COALESCE(posted_at, now()) WHERE id = c.id;
    RETURN jsonb_build_object('ok', true, 'already', true);
  END IF;

  v_when := COALESCE(c.settled_at, now());
  v_total := COALESCE(c.amount_cents, 0)::numeric / 100.0;
  IF v_total <= 0 THEN
    UPDATE public.stitch_collections SET posted_at = now() WHERE id = c.id;
    RETURN jsonb_build_object('ok', true, 'skipped', 'zero_amount');
  END IF;

  v_remaining := v_total;

  IF c.fee_payable_id IS NOT NULL THEN
    SELECT id, amount INTO v_fee
    FROM public.club_member_fee_payments
    WHERE id = c.fee_payable_id AND paid IS NOT TRUE;
    IF FOUND AND v_fee.amount <= v_remaining THEN
      UPDATE public.club_member_fee_payments SET paid = true, paid_at = v_when WHERE id = v_fee.id;
      UPDATE public.club_journal_entries SET created_at = v_when
        WHERE fee_payment_id = v_fee.id AND credit > 0 AND account = 'debtors';
      UPDATE public.club_journal_entries SET created_at = v_when
        WHERE fee_payment_id = v_fee.id AND debit > 0 AND account = 'bank_current';
      v_remaining := v_remaining - v_fee.amount;
      v_settled := v_settled + 1;
    END IF;
  END IF;

  FOR v_fee IN
    SELECT id, amount, fee_label
    FROM public.club_member_fee_payments
    WHERE club_member_id = c.club_member_id
      AND paid IS NOT TRUE
      AND COALESCE(amount, 0) > 0
    ORDER BY created_at ASC
  LOOP
    EXIT WHEN v_remaining <= 0;
    IF v_fee.amount <= v_remaining THEN
      UPDATE public.club_member_fee_payments SET paid = true, paid_at = v_when WHERE id = v_fee.id;
      UPDATE public.club_journal_entries SET created_at = v_when
        WHERE fee_payment_id = v_fee.id AND credit > 0 AND account = 'debtors';
      UPDATE public.club_journal_entries SET created_at = v_when
        WHERE fee_payment_id = v_fee.id AND debit > 0 AND account = 'bank_current';
      v_remaining := v_remaining - v_fee.amount;
      v_settled := v_settled + 1;
    ELSE
      -- Partial instalment: reduce the outstanding fee and book the payment.
      v_part_ref := gen_random_uuid();
      INSERT INTO public.club_journal_entries
        (club_id, club_member_id, fee_payment_id, account, debit, credit, description, journal_ref, created_at)
      VALUES
        (c.club_id, c.club_member_id, v_fee.id, 'bank_current', v_remaining, 0,
         'Part payment: ' || COALESCE(v_fee.fee_label, 'membership') || ' [Stitch]', v_part_ref, v_when),
        (c.club_id, c.club_member_id, v_fee.id, 'debtors', 0, v_remaining,
         'Part payment: ' || COALESCE(v_fee.fee_label, 'membership') || ' [Stitch]', v_part_ref, v_when);
      UPDATE public.club_member_fee_payments SET amount = amount - v_remaining WHERE id = v_fee.id;
      v_remaining := 0;
      v_settled := v_settled + 1;
    END IF;
  END LOOP;

  IF v_remaining > 0 THEN
    INSERT INTO public.member_credit_transactions
      (user_id, club_id, club_member_id, amount, type, method, status,
       description, reference, created_at, confirmed_at)
    VALUES
      (COALESCE(m.user_id, NULL), c.club_id, c.club_member_id, v_remaining, 'debit', 'card', 'confirmed',
       'Recurring card payment [Stitch]', v_ref, v_when, v_when)
    RETURNING id INTO v_tx_id;

    UPDATE public.club_journal_entries SET created_at = v_when WHERE transaction_id = v_tx_id;
  END IF;

  -- Card transaction: book the payment gateway fee against the bank account
  PERFORM public.post_gateway_fee(c.club_id, c.id, v_total, 'Recurring card payment [Stitch]', c.club_member_id);

  UPDATE public.stitch_collections SET posted_at = now() WHERE id = c.id;

  RETURN jsonb_build_object('ok', true, 'settled_fees', v_settled, 'credited', v_remaining, 'tx_id', v_tx_id);
END;
$function$;
