CREATE TABLE public.club_gateway_payouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  provider text NOT NULL,
  bank_transaction_id uuid NOT NULL REFERENCES public.club_bank_transactions(id) ON DELETE CASCADE,
  deposit_date date NOT NULL,
  deposit_amount numeric NOT NULL,
  bank_reference text,
  payments_total numeric NOT NULL DEFAULT 0,
  payout_fee numeric NOT NULL DEFAULT 0,
  difference numeric NOT NULL DEFAULT 0,
  difference_account text,
  adjust_journal_ref uuid,
  note text,
  status text NOT NULL DEFAULT 'confirmed',
  request_id uuid,
  confirmed_by uuid,
  actor_name text,
  confirmed_at timestamptz NOT NULL DEFAULT now(),
  reopened_by uuid,
  reopened_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT club_gateway_payouts_status_chk CHECK (status IN ('confirmed','reopened')),
  CONSTRAINT club_gateway_payouts_fee_chk CHECK (payout_fee >= 0 AND payout_fee <= 1000),
  CONSTRAINT club_gateway_payouts_bank_txn_key UNIQUE (bank_transaction_id)
);
CREATE INDEX club_gateway_payouts_club_idx ON public.club_gateway_payouts (club_id, deposit_date DESC);
CREATE UNIQUE INDEX club_gateway_payouts_request_key ON public.club_gateway_payouts (request_id) WHERE request_id IS NOT NULL;

CREATE TABLE public.club_gateway_payout_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payout_id uuid NOT NULL REFERENCES public.club_gateway_payouts(id) ON DELETE CASCADE,
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  journal_ref uuid NOT NULL,
  amount numeric NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT club_gateway_payout_lines_one_payout UNIQUE (club_id, journal_ref)
);
CREATE INDEX club_gateway_payout_lines_payout_idx ON public.club_gateway_payout_lines (payout_id);

GRANT SELECT ON public.club_gateway_payouts, public.club_gateway_payout_lines TO authenticated;
GRANT ALL ON public.club_gateway_payouts, public.club_gateway_payout_lines TO service_role;
ALTER TABLE public.club_gateway_payouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_gateway_payout_lines ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Finance readers view gateway payouts" ON public.club_gateway_payouts
  FOR SELECT TO authenticated USING (club_id IN (SELECT public.journal_read_club_ids()));
CREATE POLICY "Finance readers view gateway payout lines" ON public.club_gateway_payout_lines
  FOR SELECT TO authenticated USING (club_id IN (SELECT public.journal_read_club_ids()));

-- Gateway-related ledger journals (net bank movement per journal), for finance readers only.
CREATE OR REPLACE FUNCTION public.gateway_payout_candidates(_club_id uuid, _since date DEFAULT NULL)
RETURNS TABLE (journal_ref uuid, created_at timestamptz, net_bank numeric, description text, member_name text, has_fee boolean, payout_id uuid)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $fn$
BEGIN
  IF _club_id IS NULL OR NOT (_club_id IN (SELECT public.journal_read_club_ids())) THEN
    RAISE EXCEPTION 'Only people who can view club finance can see gateway payouts' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  WITH j AS (
    SELECT e.journal_ref AS ref,
           min(e.created_at) AS ts,
           round(sum(e.debit - e.credit) FILTER (WHERE e.account = 'bank_current'::public.gl_account), 2) AS net,
           coalesce(min(e.description) FILTER (WHERE e.account = 'bank_current'::public.gl_account), min(e.description)) AS descr,
           (array_agg(e.club_member_id) FILTER (WHERE e.club_member_id IS NOT NULL))[1] AS member_id,
           bool_or(e.account = 'gateway_fees'::public.gl_account) AS fee,
           bool_or(e.description ~* '(stitch|payfast|yoco)') AS tagged
    FROM public.club_journal_entries e
    WHERE e.club_id = _club_id
      AND (_since IS NULL OR e.created_at >= _since::timestamp AT TIME ZONE 'Africa/Johannesburg')
    GROUP BY e.journal_ref
  )
  SELECT j.ref, j.ts, j.net, j.descr, m.name, j.fee, l.payout_id
  FROM j
  LEFT JOIN public.club_members m ON m.id = j.member_id
  LEFT JOIN public.club_gateway_payout_lines l ON l.club_id = _club_id AND l.journal_ref = j.ref
  WHERE coalesce(j.net, 0) <> 0 AND (j.fee OR j.tagged)
    AND NOT EXISTS (SELECT 1 FROM public.club_gateway_payouts p WHERE p.club_id = _club_id AND p.adjust_journal_ref = j.ref)
  ORDER BY j.ts, j.ref;
END $fn$;
REVOKE ALL ON FUNCTION public.gateway_payout_candidates(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gateway_payout_candidates(uuid, date) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public._gateway_payout_guard(_club_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $fn$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_club_finance_writer(auth.uid(), _club_id) THEN
    RAISE EXCEPTION 'Only club admins or people with Finance permission can confirm gateway payouts' USING ERRCODE = '42501';
  END IF;
  IF NOT public.chairman_financial_write_allowed(_club_id) THEN
    RAISE EXCEPTION 'Chairman financial access is view-only' USING ERRCODE = '42501';
  END IF;
END $fn$;
REVOKE ALL ON FUNCTION public._gateway_payout_guard(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._gateway_payout_snapshot(_payout_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $fn$
  SELECT to_jsonb(p) || jsonb_build_object('lines',
           coalesce((SELECT jsonb_agg(jsonb_build_object('journal_ref', l.journal_ref, 'amount', l.amount) ORDER BY l.journal_ref)
                     FROM public.club_gateway_payout_lines l WHERE l.payout_id = p.id), '[]'::jsonb))
  FROM public.club_gateway_payouts p WHERE p.id = _payout_id
$fn$;
REVOKE ALL ON FUNCTION public._gateway_payout_snapshot(uuid) FROM PUBLIC, anon, authenticated;

-- Removes the payout's own fee/difference entry and frees its payments.
CREATE OR REPLACE FUNCTION public._gateway_payout_clear(_payout_id uuid, _why text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $fn$
DECLARE p public.club_gateway_payouts%ROWTYPE;
BEGIN
  SELECT * INTO p FROM public.club_gateway_payouts WHERE id = _payout_id;
  IF p.adjust_journal_ref IS NOT NULL THEN
    PERFORM set_config('app.ledger_note', _why, true);
    DELETE FROM public.club_journal_entries WHERE club_id = p.club_id AND journal_ref = p.adjust_journal_ref;
    DELETE FROM public.club_journal_reconciliations WHERE club_id = p.club_id AND journal_ref = p.adjust_journal_ref;
    PERFORM set_config('app.ledger_note', '', true);
  END IF;
  DELETE FROM public.club_gateway_payout_lines WHERE payout_id = _payout_id;
END $fn$;
REVOKE ALL ON FUNCTION public._gateway_payout_clear(uuid, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_confirm_gateway_payout(
  _club_id uuid, _bank_transaction_id uuid, _provider text, _journal_refs uuid[],
  _payout_fee numeric, _difference_account text, _note text, _request_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $fn$
DECLARE
  t public.club_bank_transactions%ROWTYPE;
  existing public.club_gateway_payouts%ROWTYPE;
  v_provider text := lower(btrim(coalesce(_provider, '')));
  v_fee numeric := round(coalesce(_payout_fee, 0), 2);
  v_note text := nullif(btrim(coalesce(_note, '')), '');
  v_acct text := nullif(btrim(coalesce(_difference_account, '')), '');
  v_refs uuid[];
  v_total numeric; v_found int; v_diff numeric;
  v_id uuid; v_adjust uuid; v_before jsonb; v_label text; v_at timestamptz; v_actor text; v_used text;
BEGIN
  PERFORM public._gateway_payout_guard(_club_id);
  IF _request_id IS NOT NULL THEN
    SELECT * INTO existing FROM public.club_gateway_payouts WHERE request_id = _request_id AND club_id = _club_id;
    IF FOUND THEN RETURN jsonb_build_object('ok', true, 'payout_id', existing.id, 'repeat', true); END IF;
  END IF;
  IF v_provider NOT IN ('stitch','payfast','yoco') THEN RAISE EXCEPTION 'Unknown payment gateway'; END IF;
  IF v_fee < 0 OR v_fee > 1000 THEN RAISE EXCEPTION 'The payout fee must be between R0 and R1,000'; END IF;

  SELECT * INTO t FROM public.club_bank_transactions WHERE id = _bank_transaction_id AND club_id = _club_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Bank deposit not found for this club'; END IF;
  IF t.amount <= 0 THEN RAISE EXCEPTION 'Only money received can be a gateway payout'; END IF;
  IF t.status = 'posted' OR t.journal_ref IS NOT NULL THEN
    RAISE EXCEPTION 'This bank line was already posted to the books; it cannot also be a gateway payout';
  END IF;

  SELECT array_agg(DISTINCT r) INTO v_refs FROM unnest(coalesce(_journal_refs, '{}'::uuid[])) r WHERE r IS NOT NULL;
  IF coalesce(array_length(v_refs, 1), 0) = 0 THEN RAISE EXCEPTION 'Choose at least one payment for this payout'; END IF;

  SELECT * INTO existing FROM public.club_gateway_payouts WHERE bank_transaction_id = _bank_transaction_id FOR UPDATE;
  IF FOUND THEN
    v_id := existing.id;
    v_before := public._gateway_payout_snapshot(v_id);
    PERFORM public._gateway_payout_clear(v_id, 'Gateway payout edited');
  END IF;

  SELECT string_agg(l.journal_ref::text, ', ') INTO v_used
  FROM public.club_gateway_payout_lines l WHERE l.club_id = _club_id AND l.journal_ref = ANY (v_refs);
  IF v_used IS NOT NULL THEN RAISE EXCEPTION 'A chosen payment already belongs to another payout'; END IF;

  SELECT count(*), coalesce(sum(x.net), 0) INTO v_found, v_total FROM (
    SELECT e.journal_ref, round(sum(e.debit - e.credit), 2) AS net
    FROM public.club_journal_entries e
    WHERE e.club_id = _club_id AND e.journal_ref = ANY (v_refs) AND e.account = 'bank_current'::public.gl_account
    GROUP BY e.journal_ref HAVING round(sum(e.debit - e.credit), 2) <> 0) x;
  IF v_found <> array_length(v_refs, 1) THEN RAISE EXCEPTION 'A chosen payment is no longer in the bank ledger; refresh and try again'; END IF;

  v_diff := round(v_total - v_fee - t.amount, 2);
  IF v_diff <> 0 THEN
    IF v_acct IS NULL OR v_acct NOT IN ('gateway_fees','bank_charges','general_expense') THEN
      RAISE EXCEPTION 'This payout does not balance (difference R%). Choose an account for the difference.', v_diff;
    END IF;
    IF v_note IS NULL THEN RAISE EXCEPTION 'Add a note explaining the difference'; END IF;
  ELSE
    v_acct := NULL;
  END IF;

  v_actor := public._ledger_actor_name(_club_id, auth.uid());
  v_label := initcap(v_provider) || ' payout ' || to_char(t.txn_date, 'DD Mon YYYY') || ' — ' || left(t.description, 60);
  v_at := (t.txn_date::timestamp + time '08:00') AT TIME ZONE 'Africa/Johannesburg';

  IF v_id IS NULL THEN
    INSERT INTO public.club_gateway_payouts (club_id, provider, bank_transaction_id, deposit_date, deposit_amount, bank_reference)
    VALUES (_club_id, v_provider, t.id, t.txn_date, t.amount, t.description) RETURNING id INTO v_id;
  END IF;

  IF v_fee > 0 OR v_diff <> 0 THEN
    v_adjust := gen_random_uuid();
    IF v_fee > 0 THEN
      INSERT INTO public.club_journal_entries (club_id, journal_ref, account, debit, credit, description, created_at, created_by)
      VALUES (_club_id, v_adjust, 'gateway_fees'::public.gl_account, v_fee, 0, v_label || ' — payout fee', v_at, auth.uid()),
             (_club_id, v_adjust, 'bank_current'::public.gl_account, 0, v_fee, v_label || ' — payout fee', v_at, auth.uid());
    END IF;
    IF v_diff <> 0 THEN
      INSERT INTO public.club_journal_entries (club_id, journal_ref, account, debit, credit, description, created_at, created_by)
      VALUES (_club_id, v_adjust, v_acct::public.gl_account, greatest(v_diff, 0), greatest(-v_diff, 0), v_label || ' — difference: ' || v_note, v_at, auth.uid()),
             (_club_id, v_adjust, 'bank_current'::public.gl_account, greatest(-v_diff, 0), greatest(v_diff, 0), v_label || ' — difference: ' || v_note, v_at, auth.uid());
    END IF;
  END IF;

  INSERT INTO public.club_gateway_payout_lines (payout_id, club_id, journal_ref, amount)
  SELECT v_id, _club_id, e.journal_ref, round(sum(e.debit - e.credit), 2)
  FROM public.club_journal_entries e
  WHERE e.club_id = _club_id AND e.journal_ref = ANY (v_refs) AND e.account = 'bank_current'::public.gl_account
  GROUP BY e.journal_ref;

  UPDATE public.club_gateway_payouts SET
    provider = v_provider, payments_total = v_total, payout_fee = v_fee, difference = v_diff,
    difference_account = v_acct, adjust_journal_ref = v_adjust, note = v_note, status = 'confirmed',
    request_id = _request_id, confirmed_by = auth.uid(), actor_name = v_actor, confirmed_at = now(),
    reopened_by = NULL, reopened_at = NULL, updated_at = now()
  WHERE id = v_id;

  UPDATE public.club_bank_transactions SET status = 'ignored', notes = 'Gateway payout: ' || array_length(v_refs, 1) || ' entries already in the books'
  WHERE id = t.id;

  INSERT INTO public.audit_events (club_id, actor_user_id, actor_label, entity_type, entity_id, action, reason, before_data, after_data)
  VALUES (_club_id, auth.uid(), v_actor, 'gateway_payout', v_id,
          CASE WHEN v_before IS NULL THEN 'confirmed' ELSE 'edited' END, v_note, v_before, public._gateway_payout_snapshot(v_id));

  RETURN jsonb_build_object('ok', true, 'payout_id', v_id, 'payments_total', v_total, 'payout_fee', v_fee, 'difference', v_diff);
END $fn$;
REVOKE ALL ON FUNCTION public.admin_confirm_gateway_payout(uuid, uuid, text, uuid[], numeric, text, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_confirm_gateway_payout(uuid, uuid, text, uuid[], numeric, text, text, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_reopen_gateway_payout(_payout_id uuid, _note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $fn$
DECLARE p public.club_gateway_payouts%ROWTYPE; v_before jsonb; v_actor text;
BEGIN
  SELECT * INTO p FROM public.club_gateway_payouts WHERE id = _payout_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payout not found'; END IF;
  PERFORM public._gateway_payout_guard(p.club_id);
  IF p.status = 'reopened' THEN RETURN jsonb_build_object('ok', true, 'repeat', true); END IF;
  v_before := public._gateway_payout_snapshot(p.id);
  v_actor := public._ledger_actor_name(p.club_id, auth.uid());
  PERFORM public._gateway_payout_clear(p.id, 'Gateway payout reopened');
  UPDATE public.club_gateway_payouts SET status = 'reopened', adjust_journal_ref = NULL, payments_total = 0, payout_fee = 0,
    difference = 0, difference_account = NULL, request_id = NULL, reopened_by = auth.uid(), reopened_at = now(), updated_at = now()
  WHERE id = p.id;
  UPDATE public.club_bank_transactions SET notes = 'Gateway payout reopened' WHERE id = p.bank_transaction_id;
  INSERT INTO public.audit_events (club_id, actor_user_id, actor_label, entity_type, entity_id, action, reason, before_data, after_data)
  VALUES (p.club_id, auth.uid(), v_actor, 'gateway_payout', p.id, 'reopened', nullif(btrim(coalesce(_note, '')), ''), v_before, public._gateway_payout_snapshot(p.id));
  RETURN jsonb_build_object('ok', true);
END $fn$;
REVOKE ALL ON FUNCTION public.admin_reopen_gateway_payout(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_reopen_gateway_payout(uuid, text) TO authenticated, service_role;

-- The calendar estimate stops for a club + gateway that confirms real payouts.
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