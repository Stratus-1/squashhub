CREATE TABLE public.club_gateway_report_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  provider text NOT NULL,
  kind text NOT NULL,
  external_id text NOT NULL,
  fee_type text,
  amount numeric NOT NULL,
  payment_external_id text,
  statement_id text,
  occurred_at timestamptz NOT NULL,
  reference text,
  payer_name text,
  state text NOT NULL DEFAULT 'new',
  matched_source text,
  matched_journal_ref uuid,
  recorded_amount numeric,
  posted_journal_ref uuid,
  posted_account text,
  posted_custom_account_id uuid,
  note text,
  resolved_by uuid,
  actor_name text,
  resolved_at timestamptz,
  request_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT club_gateway_report_items_kind_chk CHECK (kind IN ('payment','fee')),
  CONSTRAINT club_gateway_report_items_state_chk CHECK (state IN ('new','matched','posted','ignored')),
  CONSTRAINT club_gateway_report_items_amount_chk CHECK (amount >= 0),
  CONSTRAINT club_gateway_report_items_key UNIQUE (club_id, provider, kind, external_id)
);
CREATE INDEX club_gateway_report_items_club_idx ON public.club_gateway_report_items (club_id, provider, occurred_at DESC);
CREATE UNIQUE INDEX club_gateway_report_items_fee_claim ON public.club_gateway_report_items (club_id, matched_journal_ref)
  WHERE matched_journal_ref IS NOT NULL AND kind = 'fee';
CREATE UNIQUE INDEX club_gateway_report_items_request_key ON public.club_gateway_report_items (request_id) WHERE request_id IS NOT NULL;

CREATE TABLE public.club_gateway_report_syncs (
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  provider text NOT NULL,
  last_synced_at timestamptz NOT NULL DEFAULT now(),
  last_synced_by uuid,
  balance numeric,
  payments_seen int NOT NULL DEFAULT 0,
  fees_seen int NOT NULL DEFAULT 0,
  PRIMARY KEY (club_id, provider)
);

GRANT SELECT ON public.club_gateway_report_items, public.club_gateway_report_syncs TO authenticated;
GRANT ALL ON public.club_gateway_report_items, public.club_gateway_report_syncs TO service_role;
ALTER TABLE public.club_gateway_report_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_gateway_report_syncs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Finance readers view gateway report items" ON public.club_gateway_report_items
  FOR SELECT TO authenticated USING (club_id IN (SELECT public.journal_read_club_ids()));
CREATE POLICY "Finance readers view gateway report fetches" ON public.club_gateway_report_syncs
  FOR SELECT TO authenticated USING (club_id IN (SELECT public.journal_read_club_ids()));

-- Matches what the gateway reported against what the books already hold. Posts nothing.
CREATE OR REPLACE FUNCTION public._gateway_report_match(_club_id uuid, _provider text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $fn$
DECLARE r public.club_gateway_report_items%ROWTYPE;
  v_src text; v_ref uuid; v_amt numeric; v_done timestamptz; v_day date;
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

-- Stores what the gateway returned (server only) and matches it. Never posts to the ledger.
CREATE OR REPLACE FUNCTION public.gateway_report_ingest(_club_id uuid, _provider text, _payments jsonb, _fees jsonb, _balance numeric, _by uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $fn$
DECLARE v_provider text := lower(btrim(coalesce(_provider, ''))); v_p int := 0; v_f int := 0;
BEGIN
  IF v_provider <> 'stitch' THEN RAISE EXCEPTION 'Only Stitch reports can be fetched for now'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.clubs WHERE id = _club_id) THEN RAISE EXCEPTION 'Club not found'; END IF;

  INSERT INTO public.club_gateway_report_items (club_id, provider, kind, external_id, amount, payment_external_id, occurred_at, reference, payer_name)
  SELECT _club_id, v_provider, 'payment', x->>'id', round((x->>'amount_cents')::numeric / 100, 2), nullif(x->>'payment_id', ''),
         (x->>'paid_at')::timestamptz, nullif(left(x->>'reference', 80), ''), nullif(left(x->>'payer_name', 80), '')
  FROM jsonb_array_elements(coalesce(_payments, '[]'::jsonb)) x
  WHERE coalesce(x->>'id', '') <> '' AND x->>'paid_at' IS NOT NULL AND (x->>'amount_cents') ~ '^\d+$'
  ON CONFLICT (club_id, provider, kind, external_id) DO UPDATE
    SET amount = EXCLUDED.amount, payment_external_id = EXCLUDED.payment_external_id, occurred_at = EXCLUDED.occurred_at,
        reference = EXCLUDED.reference, payer_name = EXCLUDED.payer_name, updated_at = now()
    WHERE public.club_gateway_report_items.state IN ('new','matched');
  GET DIAGNOSTICS v_p = ROW_COUNT;

  INSERT INTO public.club_gateway_report_items (club_id, provider, kind, external_id, fee_type, amount, payment_external_id, statement_id, occurred_at)
  SELECT _club_id, v_provider, 'fee', x->>'id', upper(nullif(left(x->>'type', 40), '')), round((x->>'amount_cents')::numeric / 100, 2),
         nullif(x->>'payment_id', ''), nullif(x->>'statement_id', ''), (x->>'created_at')::timestamptz
  FROM jsonb_array_elements(coalesce(_fees, '[]'::jsonb)) x
  WHERE coalesce(x->>'id', '') <> '' AND x->>'created_at' IS NOT NULL AND (x->>'amount_cents') ~ '^\d+$'
  ON CONFLICT (club_id, provider, kind, external_id) DO UPDATE
    SET fee_type = EXCLUDED.fee_type, amount = EXCLUDED.amount, payment_external_id = EXCLUDED.payment_external_id,
        statement_id = EXCLUDED.statement_id, occurred_at = EXCLUDED.occurred_at, updated_at = now()
    WHERE public.club_gateway_report_items.state IN ('new','matched');
  GET DIAGNOSTICS v_f = ROW_COUNT;

  INSERT INTO public.club_gateway_report_syncs (club_id, provider, last_synced_at, last_synced_by, balance, payments_seen, fees_seen)
  VALUES (_club_id, v_provider, now(), _by, _balance,
          jsonb_array_length(coalesce(_payments, '[]'::jsonb)), jsonb_array_length(coalesce(_fees, '[]'::jsonb)))
  ON CONFLICT (club_id, provider) DO UPDATE
    SET last_synced_at = now(), last_synced_by = EXCLUDED.last_synced_by, balance = EXCLUDED.balance,
        payments_seen = EXCLUDED.payments_seen, fees_seen = EXCLUDED.fees_seen;

  PERFORM public._gateway_report_match(_club_id, v_provider);
  RETURN jsonb_build_object('ok', true, 'payments', v_p, 'fees', v_f,
    'needs_review', (SELECT count(*) FROM public.club_gateway_report_items WHERE club_id = _club_id AND provider = v_provider AND state = 'new'));
END $fn$;
REVOKE ALL ON FUNCTION public.gateway_report_ingest(uuid, text, jsonb, jsonb, numeric, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.gateway_report_ingest(uuid, text, jsonb, jsonb, numeric, uuid) TO service_role;

-- Re-check the report against the books after the books changed (e.g. a payout was confirmed).
CREATE OR REPLACE FUNCTION public.gateway_report_rematch(_club_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $fn$
BEGIN
  PERFORM public._gateway_payout_guard(_club_id);
  PERFORM public._gateway_report_match(_club_id, 'stitch');
  RETURN jsonb_build_object('ok', true);
END $fn$;
REVOKE ALL ON FUNCTION public.gateway_report_rematch(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gateway_report_rematch(uuid) TO authenticated, service_role;

-- Treasurer: post a reported item that is not in the books (a payment to a chosen account, or the real fee).
CREATE OR REPLACE FUNCTION public.admin_post_gateway_report_item(_item_id uuid, _account text, _custom_account_id uuid, _note text, _request_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $fn$
DECLARE it public.club_gateway_report_items%ROWTYPE; g public.club_gl_accounts%ROWTYPE;
  v_acct text; v_cust uuid; v_note text := nullif(btrim(coalesce(_note, '')), '');
  v_ref uuid := gen_random_uuid(); v_desc text; v_delta numeric; v_actor text; v_name text; v_day text;
BEGIN
  SELECT * INTO it FROM public.club_gateway_report_items WHERE id = _item_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Report item not found'; END IF;
  PERFORM public._gateway_payout_guard(it.club_id);
  IF _request_id IS NOT NULL AND it.request_id = _request_id AND it.state = 'posted' THEN
    RETURN jsonb_build_object('ok', true, 'journal_ref', it.posted_journal_ref, 'repeat', true);
  END IF;
  IF it.state <> 'new' THEN RAISE EXCEPTION 'This item was already dealt with; refresh the list'; END IF;
  -- The books may have changed since the list was shown: never post what is now recorded.
  PERFORM public._gateway_report_match(it.club_id, it.provider);
  SELECT * INTO it FROM public.club_gateway_report_items WHERE id = _item_id;
  IF it.state <> 'new' THEN RAISE EXCEPTION 'This item is already in the books; nothing was posted'; END IF;

  v_actor := public._ledger_actor_name(it.club_id, auth.uid());
  v_name := initcap(it.provider);
  v_day := to_char(it.occurred_at AT TIME ZONE 'Africa/Johannesburg', 'DD Mon YYYY');

  IF it.kind = 'payment' THEN
    IF it.amount <= 0 THEN RAISE EXCEPTION 'Nothing to post'; END IF;
    IF v_note IS NULL THEN RAISE EXCEPTION 'Add a note saying what this payment was for'; END IF;
    v_cust := _custom_account_id;
    IF v_cust IS NOT NULL THEN
      SELECT * INTO g FROM public.club_gl_accounts WHERE id = v_cust AND club_id = it.club_id AND is_active;
      IF NOT FOUND THEN RAISE EXCEPTION 'That club account is not available'; END IF;
      v_acct := coalesce(g.base_account::text, CASE g.category WHEN 'Asset' THEN 'other_assets' WHEN 'Liability' THEN 'creditors'
                                                               WHEN 'Income' THEN 'fee_income' ELSE 'general_expense' END);
    ELSE
      v_acct := nullif(btrim(coalesce(_account, '')), '');
      IF v_acct IS NULL OR NOT (v_acct = ANY (enum_range(NULL::public.gl_account)::text[])) THEN RAISE EXCEPTION 'Choose a valid account'; END IF;
    END IF;
    IF v_acct IN ('bank','bank_current','cash') THEN RAISE EXCEPTION 'The account cannot be the bank account itself'; END IF;
    IF v_acct = 'member_credits' THEN
      RAISE EXCEPTION 'Member credit needs a member. Record it as a member payment instead, then refresh this list.';
    END IF;
    v_desc := v_name || ' payment ' || v_day || coalesce(' — ' || it.payer_name, '') || coalesce(' (' || it.reference || ')', '')
              || ' — not recorded before: ' || left(v_note, 160) || ' [' || v_name || ']';
    INSERT INTO public.club_journal_entries (club_id, journal_ref, account, custom_account_id, debit, credit, description, created_at, created_by)
    VALUES (it.club_id, v_ref, 'bank_current'::public.gl_account, NULL, it.amount, 0, v_desc, it.occurred_at, auth.uid()),
           (it.club_id, v_ref, v_acct::public.gl_account, v_cust, 0, it.amount, v_desc, it.occurred_at, auth.uid());
  ELSE
    v_delta := round(it.amount - coalesce(it.recorded_amount, 0), 2);
    IF v_delta = 0 THEN RAISE EXCEPTION 'This fee is already in the books at the right amount'; END IF;
    v_acct := 'gateway_fees'; v_cust := NULL;
    v_desc := CASE WHEN it.fee_type = 'WITHDRAWAL'
                THEN v_name || ' payout fee — ' || v_day || ' (actual, from ' || v_name || ')'
                ELSE v_name || ' fee ' || v_day || ' — gateway fee actual fee correction' END
              || coalesce(' (original journal ' || it.matched_journal_ref::text || ')', '');
    INSERT INTO public.club_journal_entries (club_id, journal_ref, account, debit, credit, description, created_at, created_by)
    VALUES (it.club_id, v_ref, 'gateway_fees'::public.gl_account, greatest(v_delta, 0), greatest(-v_delta, 0), v_desc, it.occurred_at, auth.uid()),
           (it.club_id, v_ref, 'bank_current'::public.gl_account, greatest(-v_delta, 0), greatest(v_delta, 0), v_desc, it.occurred_at, auth.uid());
  END IF;

  UPDATE public.club_gateway_report_items
     SET state = 'posted', posted_journal_ref = v_ref, posted_account = v_acct, posted_custom_account_id = v_cust, note = v_note,
         resolved_by = auth.uid(), actor_name = v_actor, resolved_at = now(), request_id = _request_id, updated_at = now()
   WHERE id = it.id;
  INSERT INTO public.audit_events (club_id, actor_user_id, actor_label, entity_type, entity_id, action, reason, before_data, after_data)
  VALUES (it.club_id, auth.uid(), v_actor, 'gateway_report_item', it.id, 'posted', v_note, to_jsonb(it),
          (SELECT to_jsonb(n) FROM public.club_gateway_report_items n WHERE n.id = it.id));
  RETURN jsonb_build_object('ok', true, 'journal_ref', v_ref);
END $fn$;
REVOKE ALL ON FUNCTION public.admin_post_gateway_report_item(uuid, text, uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_post_gateway_report_item(uuid, text, uuid, text, uuid) TO authenticated, service_role;

-- Treasurer: set an item aside (with a reason), bring it back, or undo a posting made from this list.
CREATE OR REPLACE FUNCTION public.admin_resolve_gateway_report_item(_item_id uuid, _action text, _note text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $fn$
DECLARE it public.club_gateway_report_items%ROWTYPE; v_note text := nullif(btrim(coalesce(_note, '')), ''); v_actor text;
BEGIN
  SELECT * INTO it FROM public.club_gateway_report_items WHERE id = _item_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Report item not found'; END IF;
  PERFORM public._gateway_payout_guard(it.club_id);
  v_actor := public._ledger_actor_name(it.club_id, auth.uid());

  IF _action = 'ignore' THEN
    IF it.state <> 'new' THEN RAISE EXCEPTION 'Only an item that still needs attention can be set aside'; END IF;
    IF v_note IS NULL THEN RAISE EXCEPTION 'Add a note saying why it is set aside'; END IF;
    UPDATE public.club_gateway_report_items
       SET state = 'ignored', note = v_note, resolved_by = auth.uid(), actor_name = v_actor, resolved_at = now(), updated_at = now()
     WHERE id = it.id;
  ELSIF _action = 'restore' THEN
    IF it.state <> 'ignored' THEN RAISE EXCEPTION 'This item is not set aside'; END IF;
    UPDATE public.club_gateway_report_items
       SET state = 'new', note = NULL, resolved_by = NULL, actor_name = NULL, resolved_at = NULL, updated_at = now()
     WHERE id = it.id;
    PERFORM public._gateway_report_match(it.club_id, it.provider);
  ELSIF _action = 'unpost' THEN
    IF it.state <> 'posted' OR it.posted_journal_ref IS NULL THEN RAISE EXCEPTION 'This item was not posted from this list'; END IF;
    IF EXISTS (SELECT 1 FROM public.club_gateway_payout_lines l WHERE l.club_id = it.club_id AND l.journal_ref = it.posted_journal_ref) THEN
      RAISE EXCEPTION 'This entry is part of a confirmed payout. Reopen the payout first.';
    END IF;
    PERFORM set_config('app.ledger_note', 'Gateway report posting undone' || coalesce(': ' || v_note, ''), true);
    DELETE FROM public.club_journal_entries WHERE club_id = it.club_id AND journal_ref = it.posted_journal_ref;
    DELETE FROM public.club_journal_reconciliations WHERE club_id = it.club_id AND journal_ref = it.posted_journal_ref;
    PERFORM set_config('app.ledger_note', '', true);
    UPDATE public.club_gateway_report_items
       SET state = 'new', posted_journal_ref = NULL, posted_account = NULL, posted_custom_account_id = NULL, note = NULL,
           resolved_by = NULL, actor_name = NULL, resolved_at = NULL, request_id = NULL, updated_at = now()
     WHERE id = it.id;
    PERFORM public._gateway_report_match(it.club_id, it.provider);
  ELSE
    RAISE EXCEPTION 'Unknown action';
  END IF;

  INSERT INTO public.audit_events (club_id, actor_user_id, actor_label, entity_type, entity_id, action, reason, before_data, after_data)
  VALUES (it.club_id, auth.uid(), v_actor, 'gateway_report_item', it.id, _action, v_note, to_jsonb(it),
          (SELECT to_jsonb(n) FROM public.club_gateway_report_items n WHERE n.id = it.id));
  RETURN jsonb_build_object('ok', true);
END $fn$;
REVOKE ALL ON FUNCTION public.admin_resolve_gateway_report_item(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_resolve_gateway_report_item(uuid, text, text) TO authenticated, service_role;

-- Treasurer: remove a calendar-estimated payout fee that no real gateway fee stands behind.
CREATE OR REPLACE FUNCTION public.admin_remove_estimated_payout_fee(_club_id uuid, _journal_ref uuid, _note text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $fn$
DECLARE v_note text := nullif(btrim(coalesce(_note, '')), ''); v_lines int; v_bad int; v_amt numeric; v_desc text; v_actor text;
BEGIN
  PERFORM public._gateway_payout_guard(_club_id);
  IF NOT EXISTS (SELECT 1 FROM public.club_gateway_report_syncs WHERE club_id = _club_id) THEN
    RAISE EXCEPTION 'Fetch the gateway report first, so real fees are known';
  END IF;
  PERFORM 1 FROM public.club_journal_entries WHERE club_id = _club_id AND journal_ref = _journal_ref FOR UPDATE;
  SELECT count(*), count(*) FILTER (WHERE account NOT IN ('gateway_fees','bank_current') OR created_by IS NOT NULL
                                        OR description !~ '^(Stitch|Payfast|Yoco) payout fee — \d{2} [A-Za-z]{3} \d{4}$'),
         coalesce(sum(debit) FILTER (WHERE account = 'gateway_fees'), 0), min(description)
    INTO v_lines, v_bad, v_amt, v_desc
  FROM public.club_journal_entries WHERE club_id = _club_id AND journal_ref = _journal_ref;
  IF v_lines <> 2 OR v_bad > 0 THEN RAISE EXCEPTION 'Only an estimated payout fee can be removed here'; END IF;
  IF EXISTS (SELECT 1 FROM public.club_gateway_payout_lines l WHERE l.club_id = _club_id AND l.journal_ref = _journal_ref) THEN
    RAISE EXCEPTION 'This fee is part of a confirmed payout. Reopen the payout first.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.club_gateway_report_items i WHERE i.club_id = _club_id AND i.matched_journal_ref = _journal_ref AND i.kind = 'fee') THEN
    RAISE EXCEPTION 'A real gateway fee is matched to this entry; it stays';
  END IF;
  v_actor := public._ledger_actor_name(_club_id, auth.uid());
  PERFORM set_config('app.ledger_note', 'Estimated payout fee removed: no gateway fee behind it' || coalesce(' — ' || v_note, ''), true);
  DELETE FROM public.club_journal_entries WHERE club_id = _club_id AND journal_ref = _journal_ref;
  DELETE FROM public.club_journal_reconciliations WHERE club_id = _club_id AND journal_ref = _journal_ref;
  PERFORM set_config('app.ledger_note', '', true);
  INSERT INTO public.audit_events (club_id, actor_user_id, actor_label, entity_type, entity_id, action, reason, before_data)
  VALUES (_club_id, auth.uid(), v_actor, 'gateway_payout_fee_estimate', _journal_ref, 'removed', v_note,
          jsonb_build_object('journal_ref', _journal_ref, 'amount', v_amt, 'description', v_desc));
  RETURN jsonb_build_object('ok', true, 'amount', v_amt);
END $fn$;
REVOKE ALL ON FUNCTION public.admin_remove_estimated_payout_fee(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_remove_estimated_payout_fee(uuid, uuid, text) TO authenticated, service_role;

-- The calendar estimate stops once real payouts are confirmed or the gateway's own report has been fetched.
CREATE OR REPLACE FUNCTION public.post_gateway_payout_fees(_on date DEFAULT ((now() AT TIME ZONE 'Africa/Johannesburg'::text))::date)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r record; v_ref uuid; v_desc text; v_n int := 0; v_day int := extract(day FROM _on);
  v_at timestamptz := (_on::timestamp + time '08:00') AT TIME ZONE 'Africa/Johannesburg';
BEGIN
  FOR r IN SELECT s.* FROM public.club_gateway_payout_settings s
           WHERE s.fee_per_payout > 0 AND (
             (s.payouts_per_month = 1 AND v_day = 1) OR
             (s.payouts_per_month = 2 AND v_day IN (1,15)) OR
             (s.payouts_per_month = 4 AND v_day IN (1,8,15,22))) LOOP
    CONTINUE WHEN EXISTS (SELECT 1 FROM public.club_gateway_payouts p
                          WHERE p.club_id = r.club_id AND p.provider = r.provider AND p.status = 'confirmed');
    CONTINUE WHEN EXISTS (SELECT 1 FROM public.club_gateway_report_syncs y
                          WHERE y.club_id = r.club_id AND y.provider = r.provider);
    v_ref := md5(r.club_id::text || ':payout:' || r.provider || ':' || _on::text)::uuid;
    CONTINUE WHEN EXISTS (SELECT 1 FROM public.club_journal_entries WHERE journal_ref = v_ref);
    v_desc := initcap(r.provider) || ' payout fee — ' || to_char(_on, 'DD Mon YYYY');
    INSERT INTO public.club_journal_entries (club_id, journal_ref, account, debit, credit, description, created_at)
    VALUES (r.club_id, v_ref, 'gateway_fees'::public.gl_account, r.fee_per_payout, 0, v_desc, v_at),
           (r.club_id, v_ref, 'bank_current'::public.gl_account, 0, r.fee_per_payout, v_desc, v_at);
    v_n := v_n + 1;
  END LOOP;
  RETURN v_n;
END $function$;
REVOKE ALL ON FUNCTION public.post_gateway_payout_fees(date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.post_gateway_payout_fees(date) TO service_role;