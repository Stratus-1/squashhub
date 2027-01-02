-- Stitch report: also recognise bar card fees booked hours after payment, and collection fees whose payment line was not fetched.
CREATE OR REPLACE FUNCTION public._gateway_report_match(_club_id uuid, _provider text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
DECLARE r public.club_gateway_report_items%ROWTYPE;
  v_src text; v_ref uuid; v_amt numeric; v_done timestamptz; v_day date;
  v_pext text; v_ppext text; v_pat timestamptz; v_psrc text; v_pref text; v_pamt numeric;
BEGIN
  UPDATE public.club_gateway_report_items
     SET state = 'new', matched_source = NULL, matched_journal_ref = NULL, recorded_amount = NULL, updated_at = now()
   WHERE club_id = _club_id AND provider = _provider AND (state = 'matched' OR (state = 'new' AND matched_journal_ref IS NOT NULL));

  -- Payments: already recorded when the app finalised them.
  FOR r IN SELECT * FROM public.club_gateway_report_items
           WHERE club_id = _club_id AND provider = _provider AND kind = 'payment' AND state = 'new' ORDER BY occurred_at, external_id LOOP
    v_src := NULL; v_ref := NULL;
    IF EXISTS (SELECT 1 FROM public.stitch_payment_sessions s
               WHERE s.club_id = _club_id AND s.stitch_request_id = r.external_id AND s.status = 'completed' AND NOT coalesce(s.is_test, false)) THEN
      v_src := 'session';
      SELECT e.journal_ref INTO v_ref
      FROM public.member_credit_transactions t
      JOIN public.club_journal_entries e ON e.transaction_id = t.id AND e.club_id = _club_id AND e.account = 'bank_current'::public.gl_account
      WHERE t.club_id = _club_id AND t.reference = r.external_id LIMIT 1;
    ELSIF EXISTS (SELECT 1 FROM public.bar_visitor_sales b
                  WHERE b.club_id = _club_id AND b.payment_reference = r.external_id AND b.payment_status = 'paid') THEN
      v_src := 'bar';
    ELSIF EXISTS (SELECT 1 FROM public.stitch_collections c
                  WHERE c.club_id = _club_id AND c.status = 'paid'
                    AND (c.stitch_collection_id IN (r.external_id, coalesce(r.payment_external_id, r.external_id))
                         OR r.reference = 'COL-' || left(c.id::text, 8))) THEN
      v_src := 'collection';
    END IF;
    IF v_src IS NOT NULL THEN
      UPDATE public.club_gateway_report_items
         SET state = 'matched', matched_source = v_src, matched_journal_ref = v_ref, recorded_amount = r.amount, updated_at = now()
       WHERE id = r.id;
    END IF;
  END LOOP;

  -- Percentage fees: the fee entry booked with the payment, else the same amount booked shortly before Stitch billed it.
  FOR r IN SELECT * FROM public.club_gateway_report_items
           WHERE club_id = _club_id AND provider = _provider AND kind = 'fee' AND state = 'new'
             AND coalesce(fee_type, '') <> 'WITHDRAWAL' ORDER BY occurred_at, external_id LOOP
    v_ref := NULL; v_amt := NULL; v_done := NULL;
    v_pext := NULL; v_ppext := NULL; v_pat := NULL; v_psrc := NULL; v_pref := NULL; v_pamt := NULL;
    IF r.payment_external_id IS NOT NULL THEN
      SELECT p.external_id, p.payment_external_id, p.occurred_at, p.matched_source, p.reference, p.amount INTO v_pext, v_ppext, v_pat, v_psrc, v_pref, v_pamt
      FROM public.club_gateway_report_items p
      WHERE p.club_id = _club_id AND p.provider = _provider AND p.kind = 'payment'
        AND (p.payment_external_id = r.payment_external_id OR p.external_id = r.payment_external_id)
      ORDER BY p.occurred_at LIMIT 1;
    END IF;
    IF r.payment_external_id IS NOT NULL THEN
      SELECT s.completed_at INTO v_done
      FROM public.club_gateway_report_items p
      JOIN public.stitch_payment_sessions s ON s.club_id = p.club_id AND s.stitch_request_id = p.external_id AND s.status = 'completed'
      WHERE p.club_id = _club_id AND p.provider = _provider AND p.kind = 'payment'
        AND (p.payment_external_id = r.payment_external_id OR p.external_id = r.payment_external_id)
      LIMIT 1;
    END IF;
    IF v_done IS NOT NULL THEN
      SELECT j.ref, j.amt INTO v_ref, v_amt FROM (
        SELECT e.journal_ref AS ref, round(sum(e.debit - e.credit), 2) AS amt, min(e.created_at) AS ts
        FROM public.club_journal_entries e
        WHERE e.club_id = _club_id AND e.account = 'gateway_fees'::public.gl_account
          AND e.created_at BETWEEN v_done - interval '15 seconds' AND v_done + interval '15 seconds'
          AND e.description LIKE '% — gateway fee%'
        GROUP BY e.journal_ref) j
      WHERE NOT EXISTS (SELECT 1 FROM public.club_gateway_report_items i
                        WHERE i.club_id = _club_id AND i.id <> r.id AND (i.matched_journal_ref = j.ref AND i.kind = 'fee' OR i.posted_journal_ref = j.ref))
      ORDER BY abs(j.amt - r.amount), abs(extract(epoch FROM j.ts - v_done)) LIMIT 1;
    END IF;
    -- A recurring collection books its fee under the collection's own reference, whenever it was recorded.
    IF v_ref IS NULL AND r.payment_external_id IS NOT NULL THEN
      SELECT j.ref, j.amt INTO v_ref, v_amt FROM (
        SELECT e.journal_ref AS ref, round(sum(e.debit - e.credit), 2) AS amt
        FROM public.stitch_collections c
        JOIN public.club_journal_entries e ON e.club_id = c.club_id AND e.journal_ref = c.id
             AND e.account = 'gateway_fees'::public.gl_account
        WHERE c.club_id = _club_id AND c.status = 'paid'
          AND c.stitch_collection_id IN (coalesce(v_pext, r.payment_external_id), coalesce(v_ppext, r.payment_external_id), r.payment_external_id)
        GROUP BY e.journal_ref) j
      WHERE NOT EXISTS (SELECT 1 FROM public.club_gateway_report_items i
                        WHERE i.club_id = _club_id AND i.id <> r.id AND (i.matched_journal_ref = j.ref AND i.kind = 'fee' OR i.posted_journal_ref = j.ref))
      LIMIT 1;
    END IF;
    -- The first charge of a monthly payment books its fee under the arrangement's own reference.
    IF v_ref IS NULL AND v_pref ~ '^USC-[0-9a-f]{8}$' AND v_pat IS NOT NULL THEN
      SELECT j.ref, j.amt INTO v_ref, v_amt FROM (
        SELECT e.journal_ref AS ref, round(sum(e.debit - e.credit), 2) AS amt
        FROM public.stitch_mandates m
        JOIN public.club_journal_entries e ON e.club_id = m.club_id AND e.journal_ref = m.id
             AND e.account = 'gateway_fees'::public.gl_account
             AND e.created_at BETWEEN v_pat - interval '1 minute' AND v_pat + interval '1 day'
        WHERE m.club_id = _club_id AND left(m.id::text, 8) = substr(v_pref, 5)
        GROUP BY e.journal_ref) j
      WHERE NOT EXISTS (SELECT 1 FROM public.club_gateway_report_items i
                        WHERE i.club_id = _club_id AND i.id <> r.id AND (i.matched_journal_ref = j.ref AND i.kind = 'fee' OR i.posted_journal_ref = j.ref))
      LIMIT 1;
    END IF;
    -- A bar card sale may be booked hours after Stitch was paid: its fee sits in the same entry as the bank receipt of that amount.
    IF v_ref IS NULL AND v_psrc = 'bar' AND v_pat IS NOT NULL AND v_pamt IS NOT NULL THEN
      SELECT j.ref, j.amt INTO v_ref, v_amt FROM (
        SELECT e.journal_ref AS ref, round(sum(e.debit - e.credit), 2) AS amt, min(e.created_at) AS ts
        FROM public.club_journal_entries e
        WHERE e.club_id = _club_id AND e.account = 'gateway_fees'::public.gl_account
          AND e.created_at BETWEEN v_pat - interval '1 minute' AND v_pat + interval '24 hours'
          AND e.description LIKE '% — gateway fee%'
        GROUP BY e.journal_ref) j
      WHERE (SELECT round(sum(b.debit), 2) FROM public.club_journal_entries b
             WHERE b.club_id = _club_id AND b.journal_ref = j.ref AND b.account = 'bank_current'::public.gl_account) = v_pamt
        AND NOT EXISTS (SELECT 1 FROM public.club_gateway_report_items i
                        WHERE i.club_id = _club_id AND i.id <> r.id AND (i.matched_journal_ref = j.ref AND i.kind = 'fee' OR i.posted_journal_ref = j.ref))
      ORDER BY abs(extract(epoch FROM j.ts - v_pat)) LIMIT 1;
    END IF;
    -- Any other payment already in the books (bar card sale, first monthly charge): the fee booked in the minutes after Stitch was paid.
    IF v_ref IS NULL AND v_psrc IS NOT NULL AND v_pat IS NOT NULL THEN
      SELECT j.ref, j.amt INTO v_ref, v_amt FROM (
        SELECT e.journal_ref AS ref, round(sum(e.debit - e.credit), 2) AS amt, min(e.created_at) AS ts
        FROM public.club_journal_entries e
        WHERE e.club_id = _club_id AND e.account = 'gateway_fees'::public.gl_account
          AND e.created_at BETWEEN v_pat - interval '1 minute' AND v_pat + interval '10 minutes'
          AND e.description LIKE '% — gateway fee%'
        GROUP BY e.journal_ref) j
      WHERE abs(j.amt - r.amount) <= greatest(0.50, r.amount * 0.25)
        AND NOT EXISTS (SELECT 1 FROM public.club_gateway_report_items i
                        WHERE i.club_id = _club_id AND i.id <> r.id AND (i.matched_journal_ref = j.ref AND i.kind = 'fee' OR i.posted_journal_ref = j.ref))
      ORDER BY abs(j.amt - r.amount), abs(extract(epoch FROM j.ts - v_pat)) LIMIT 1;
    END IF;
    IF v_ref IS NULL THEN
      SELECT j.ref, j.amt INTO v_ref, v_amt FROM (
        SELECT e.journal_ref AS ref, round(sum(e.debit - e.credit), 2) AS amt, min(e.created_at) AS ts
        FROM public.club_journal_entries e
        WHERE e.club_id = _club_id AND e.account = 'gateway_fees'::public.gl_account
          AND e.created_at BETWEEN r.occurred_at - interval '72 hours' AND r.occurred_at + interval '24 hours'
          AND e.description LIKE '% — gateway fee%'
        GROUP BY e.journal_ref) j
      WHERE j.amt = r.amount
        AND NOT EXISTS (SELECT 1 FROM public.club_gateway_report_items i
                        WHERE i.club_id = _club_id AND i.id <> r.id AND (i.matched_journal_ref = j.ref AND i.kind = 'fee' OR i.posted_journal_ref = j.ref))
      ORDER BY j.ts DESC LIMIT 1;
    END IF;
    IF v_ref IS NOT NULL THEN
      UPDATE public.club_gateway_report_items
         SET matched_source = 'fee_journal', matched_journal_ref = v_ref, recorded_amount = v_amt,
             state = CASE WHEN v_amt = r.amount THEN 'matched' ELSE 'new' END, updated_at = now()
       WHERE id = r.id;
    END IF;
  END LOOP;

  -- Payout (withdrawal) fees: the fee booked with a confirmed payout, else a calendar estimate near that day.
  FOR r IN SELECT * FROM public.club_gateway_report_items
           WHERE club_id = _club_id AND provider = _provider AND kind = 'fee' AND state = 'new'
             AND fee_type = 'WITHDRAWAL' ORDER BY occurred_at, external_id LOOP
    v_ref := NULL; v_amt := NULL; v_src := NULL;
    v_day := (r.occurred_at AT TIME ZONE 'Africa/Johannesburg')::date;
    SELECT p.adjust_journal_ref, p.payout_fee INTO v_ref, v_amt
    FROM public.club_gateway_payouts p
    WHERE p.club_id = _club_id AND p.provider = _provider AND p.status = 'confirmed' AND p.payout_fee > 0
      AND p.adjust_journal_ref IS NOT NULL AND p.deposit_date BETWEEN v_day AND v_day + 4
      AND NOT EXISTS (SELECT 1 FROM public.club_gateway_report_items i
                      WHERE i.club_id = _club_id AND i.id <> r.id AND i.kind = 'fee' AND i.matched_journal_ref = p.adjust_journal_ref)
    ORDER BY p.deposit_date LIMIT 1;
    IF v_ref IS NOT NULL THEN
      v_src := 'payout';
    ELSE
      SELECT j.ref, j.amt INTO v_ref, v_amt FROM (
        SELECT e.journal_ref AS ref, round(sum(e.debit - e.credit), 2) AS amt,
               (min(e.created_at) AT TIME ZONE 'Africa/Johannesburg')::date AS d
        FROM public.club_journal_entries e
        WHERE e.club_id = _club_id AND e.account = 'gateway_fees'::public.gl_account
          AND e.description ~ ('^' || initcap(_provider) || ' payout fee — ')
          AND e.created_at BETWEEN r.occurred_at - interval '5 days' AND r.occurred_at + interval '5 days'
        GROUP BY e.journal_ref) j
      WHERE NOT EXISTS (SELECT 1 FROM public.club_gateway_report_items i
                        WHERE i.club_id = _club_id AND i.id <> r.id AND (i.matched_journal_ref = j.ref AND i.kind = 'fee' OR i.posted_journal_ref = j.ref))
      ORDER BY abs(j.d - v_day), j.d LIMIT 1;
      IF v_ref IS NOT NULL THEN v_src := 'estimate'; END IF;
    END IF;
    IF v_ref IS NOT NULL THEN
      UPDATE public.club_gateway_report_items
         SET matched_source = v_src, matched_journal_ref = v_ref, recorded_amount = round(v_amt, 2),
             state = CASE WHEN round(v_amt, 2) = r.amount THEN 'matched' ELSE 'new' END, updated_at = now()
       WHERE id = r.id;
    END IF;
  END LOOP;
END $fn$;
REVOKE ALL ON FUNCTION public._gateway_report_match(uuid, text) FROM PUBLIC, anon, authenticated;
