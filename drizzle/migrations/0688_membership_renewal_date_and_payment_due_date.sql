-- Membership fees: separate renewal date (= invoice date) from payment due date (grace period).
ALTER TABLE public.member_fee_categories
  ADD COLUMN IF NOT EXISTS payment_due_month integer,
  ADD COLUMN IF NOT EXISTS payment_due_day integer;
ALTER TABLE public.member_fee_categories
  ADD CONSTRAINT member_fee_categories_payment_due_month_chk CHECK (payment_due_month IS NULL OR payment_due_month BETWEEN 1 AND 12),
  ADD CONSTRAINT member_fee_categories_payment_due_day_chk CHECK (payment_due_day IS NULL OR payment_due_day BETWEEN 1 AND 31),
  ADD CONSTRAINT member_fee_categories_payment_due_pair_chk CHECK ((payment_due_month IS NULL) = (payment_due_day IS NULL));
COMMENT ON COLUMN public.member_fee_categories.due_month IS 'Renewal date month: start of the fee year and the invoice date. Not the payment due date.';
COMMENT ON COLUMN public.member_fee_categories.due_day IS 'Renewal date day: start of the fee year and the invoice date. Not the payment due date.';
COMMENT ON COLUMN public.member_fee_categories.payment_due_month IS 'Last month to pay a once-off fee. NULL = same as the renewal date.';
COMMENT ON COLUMN public.member_fee_categories.payment_due_day IS 'Last day to pay a once-off fee; 31 means the last day of the month. NULL = same as the renewal date.';

ALTER TABLE public.club_member_fee_payments ADD COLUMN IF NOT EXISTS invoice_renewal_date date;
COMMENT ON COLUMN public.club_member_fee_payments.invoice_renewal_date IS 'Renewal date the invoice is for: the invoice date and the date used in the club''s books. invoice_due_date is the last day to pay.';

-- First payment due date on or after the renewal date; day is clamped to the month length.
CREATE OR REPLACE FUNCTION public._fee_payment_due_date(p_renewal date, p_month integer, p_day integer)
RETURNS date LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public' AS $$
DECLARE v_year int; v_first date; v_due date;
BEGIN
  IF p_renewal IS NULL OR p_month IS NULL OR p_day IS NULL THEN RETURN p_renewal; END IF;
  v_year := extract(year from p_renewal)::int;
  LOOP
    v_first := make_date(v_year, p_month, 1);
    v_due := LEAST(v_first + (p_day - 1), (v_first + interval '1 month' - interval '1 day')::date);
    EXIT WHEN v_due >= p_renewal;
    v_year := v_year + 1;
  END LOOP;
  RETURN v_due;
END $$;
REVOKE ALL ON FUNCTION public._fee_payment_due_date(date, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._fee_payment_due_date(date, integer, integer) TO authenticated, service_role;

-- Existing invoices: the single date they carry was the renewal date.
ALTER TABLE public.club_member_fee_payments DISABLE TRIGGER USER;
UPDATE public.club_member_fee_payments
   SET invoice_renewal_date = invoice_due_date
 WHERE fee_type = 'renewal' AND invoice_due_date IS NOT NULL AND invoice_renewal_date IS NULL;

-- Uitsig: renews 1 January, pay by 31 January. Durbanville: renews 1/2 January, pay by the end of February.
ALTER TABLE public.member_fee_categories DISABLE TRIGGER USER;
UPDATE public.member_fee_categories SET payment_due_month = 1, payment_due_day = 31
 WHERE club_id = 'd8397b8a-60d3-4c4b-afee-25dab218bf19';
UPDATE public.member_fee_categories SET payment_due_month = 2, payment_due_day = 31
 WHERE club_id = '47f893f5-daa2-4771-a663-fa90a0705289';
ALTER TABLE public.member_fee_categories ENABLE TRIGGER USER;

DO $$
DECLARE v_uit uuid := 'd8397b8a-60d3-4c4b-afee-25dab218bf19'; v_n int;
BEGIN
  SELECT count(*) INTO v_n FROM public.club_member_fee_payments f JOIN public.club_members m ON m.id = f.club_member_id
   WHERE m.club_id = v_uit AND f.fee_type = 'renewal' AND f.season_year = 2027 AND f.paid = false AND f.invoice_due_date = DATE '2027-01-01';
  IF v_n <> 204 THEN RAISE EXCEPTION 'Expected 204 Uitsig 2027 invoices, found %', v_n; END IF;
  INSERT INTO public.audit_events (club_id, action, entity_type, reason, before_data, after_data)
  SELECT v_uit, 'renewal_invoice_due_date_set', 'club_member_fee_payments',
         'Renewal date 1 Jan 2027 kept as invoice date; payment due date moved to 31 Jan 2027 (Willem, 14 Dec 2026)',
         jsonb_agg(jsonb_build_object('id', f.id, 'invoice_due_date', f.invoice_due_date)),
         jsonb_build_object('invoice_renewal_date', '2027-01-01', 'invoice_due_date', '2027-01-31', 'count', v_n)
    FROM public.club_member_fee_payments f JOIN public.club_members m ON m.id = f.club_member_id
   WHERE m.club_id = v_uit AND f.fee_type = 'renewal' AND f.season_year = 2027 AND f.paid = false AND f.invoice_due_date = DATE '2027-01-01';
  UPDATE public.club_member_fee_payments f SET invoice_due_date = DATE '2027-01-31'
    FROM public.club_members m
   WHERE m.id = f.club_member_id AND m.club_id = v_uit AND f.fee_type = 'renewal' AND f.season_year = 2027
     AND f.paid = false AND f.invoice_due_date = DATE '2027-01-01';
END $$;
ALTER TABLE public.club_member_fee_payments ENABLE TRIGGER USER;

-- The club's books keep using the renewal date, not the later payment due date.
DO $$
DECLARE v_def text; v_new text; r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
      ('journal_fee_issued', '_fee_ledger_date(NEW.fee_type, NEW.invoice_due_date)', '_fee_ledger_date(NEW.fee_type, COALESCE(NEW.invoice_renewal_date, NEW.invoice_due_date))'),
      ('journal_fee_assessment', '_fee_ledger_date(NEW.fee_type, NEW.invoice_due_date)', '_fee_ledger_date(NEW.fee_type, COALESCE(NEW.invoice_renewal_date, NEW.invoice_due_date))'),
      ('_mandate_apply_monthly_rate', '_fee_ledger_date(f.fee_type, f.invoice_due_date)', '_fee_ledger_date(f.fee_type, COALESCE(f.invoice_renewal_date, f.invoice_due_date))')
    ) AS t(fn, old, new)
  LOOP
    SELECT pg_get_functiondef(p.oid) INTO STRICT v_def FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = r.fn;
    v_new := replace(v_def, r.old, r.new);
    IF v_new = v_def THEN RAISE EXCEPTION 'Anchor not found in %', r.fn; END IF;
    EXECUTE v_new;
  END LOOP;

  -- An unsent invoice stays out of the books until its renewal date.
  SELECT pg_get_functiondef('public.journal_fee_assessment'::regproc) INTO v_def;
  v_new := replace(v_def, E'AND NEW.invoice_due_date IS NOT NULL\n     AND NEW.invoice_due_date > CURRENT_DATE',
                          E'AND COALESCE(NEW.invoice_renewal_date, NEW.invoice_due_date) IS NOT NULL\n     AND COALESCE(NEW.invoice_renewal_date, NEW.invoice_due_date) > CURRENT_DATE');
  IF v_new = v_def THEN RAISE EXCEPTION 'Anchor not found in journal_fee_assessment (draft rule)'; END IF;
  EXECUTE v_new;

  -- Player app: an issued invoice does not affect the balance shown until its due date.
  SELECT pg_get_functiondef(p.oid) INTO STRICT v_def FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'mobile_member_finance_payload';
  v_new := replace(v_def, E'  RETURN jsonb_build_object(\n    ''clubId'', p_club_id,',
E'  IF NOT v_has_monthly_mandate THEN
    v_current_owing := v_current_owing - COALESCE((
      SELECT SUM(f.amount)
      FROM public.club_member_fee_payments f
      JOIN public.club_members fm ON fm.id = f.club_member_id AND fm.club_id = p_club_id
      WHERE f.paid IS FALSE
        AND COALESCE(f.amount, 0) > 0
        AND f.invoice_issued_at IS NOT NULL
        AND f.invoice_due_date > (now() AT TIME ZONE ''Africa/Johannesburg'')::date
        AND COALESCE(f.fee_type, '''') NOT IN (''club_payable_assoc'', ''club_payable_national'')
        AND ((f.club_member_id = p_member_id AND (f.paid_by_member_id IS NULL OR f.paid_by_member_id = p_member_id))
             OR (f.paid_by_member_id = p_member_id AND f.club_member_id <> p_member_id))
    ), 0);
  END IF;

  RETURN jsonb_build_object(
    ''clubId'', p_club_id,');
  IF v_new = v_def THEN RAISE EXCEPTION 'Anchor not found in mobile_member_finance_payload'; END IF;
  EXECUTE v_new;
END $$;

CREATE OR REPLACE FUNCTION public.generate_member_renewal_invoices(p_club_id uuid, p_category_ids uuid[] DEFAULT NULL::uuid[], p_league_assoc_ids uuid[] DEFAULT NULL::uuid[], p_national_body_ids uuid[] DEFAULT NULL::uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  r record;
  v_due date;
  v_renewal date;
  v_send date;
  v_season int;
  v_inv text;
  v_seq int;
  v_prefix text := 'INV';
  v_reminder_days int;
  v_existing record;
  v_prepaid record;
  v_batch_id uuid;
  v_created int := 0;
  v_updated int := 0;
  v_skipped_paid int := 0;
  v_skipped_sent int := 0;
  v_skipped_prepaid int := 0;
BEGIN
  IF NOT public.chairman_financial_write_allowed(p_club_id) THEN
    RAISE EXCEPTION 'Chairman financial access is view-only' USING ERRCODE='42501';
  END IF;
  IF auth.uid() IS NOT NULL
     AND NOT COALESCE(public.is_club_admin_or_permitted(auth.uid(), p_club_id, 'finance'), false)
     AND NOT COALESCE(public.is_club_admin_or_permitted(auth.uid(), p_club_id, 'fees'), false) THEN
    RAISE EXCEPTION 'You are not allowed to generate invoices for this club' USING ERRCODE='42501';
  END IF;

  SELECT COALESCE(c.fee_reminder_days_before, 14)
    INTO v_reminder_days
  FROM public.clubs c WHERE c.id = p_club_id;

  FOR r IN
    SELECT cm.id AS member_id, 'category'::text AS kind,
           'Renewal Fees ' || extract(year from CURRENT_DATE)::text || ' — ' || mfc.name AS base_label,
           mfc.name AS source_name,
           mfc.annual_fee AS amount,
           COALESCE(mfc.due_month, 3) AS due_month,
           COALESCE(mfc.due_day, 1) AS due_day,
           mfc.payment_due_month AS pay_month,
           mfc.payment_due_day AS pay_day
    FROM public.club_members cm
    JOIN public.member_fee_categories mfc ON mfc.id = cm.fee_category_id
    WHERE cm.club_id = p_club_id
      AND mfc.annual_fee > 0
      AND mfc.active = true
      AND p_category_ids IS NOT NULL
      AND mfc.id = ANY(p_category_ids)

    UNION ALL

    SELECT cm.id AS member_id, 'league'::text AS kind,
           'Renewal Fees ' || extract(year from CURRENT_DATE)::text
             || ' — ' || COALESCE(la.abbreviation, la.name) AS base_label,
           COALESCE(la.abbreviation, la.name) AS source_name,
           la.fee_annual AS amount,
           COALESCE(la.fee_due_month, 1) AS due_month,
           COALESCE(la.due_day, 1) AS due_day,
           NULL::int AS pay_month,
           NULL::int AS pay_day
    FROM public.league_associations la
    JOIN public.member_association_affiliations maa
      ON maa.association_id = la.id AND maa.active = true
    JOIN public.club_members cm
      ON cm.id = maa.club_member_id AND cm.club_id = p_club_id
    WHERE la.club_id = p_club_id
      AND la.active = true
      AND COALESCE(la.fee_annual, 0) > 0
      AND p_league_assoc_ids IS NOT NULL
      AND la.id = ANY(p_league_assoc_ids)

    UNION ALL

    SELECT cm.id AS member_id, 'national'::text AS kind,
           'Renewal Fees ' || extract(year from CURRENT_DATE)::text
             || ' — ' || COALESCE(nbf.abbreviation, nbf.body_name) AS base_label,
           COALESCE(nbf.abbreviation, nbf.body_name) AS source_name,
           nbf.fee_annual AS amount,
           COALESCE(nbf.fee_due_month, 1) AS due_month,
           COALESCE(nbf.due_day, 1) AS due_day,
           NULL::int AS pay_month,
           NULL::int AS pay_day
    FROM public.national_body_fees nbf
    JOIN public.club_members cm ON cm.club_id = p_club_id
    WHERE nbf.club_id = p_club_id
      AND nbf.active = true
      AND COALESCE(nbf.fee_annual, 0) > 0
      AND p_national_body_ids IS NOT NULL
      AND nbf.id = ANY(p_national_body_ids)
      AND EXISTS (
        SELECT 1 FROM public.member_association_affiliations maa
        JOIN public.league_associations la2 ON la2.id = maa.association_id
        WHERE maa.club_member_id = cm.id
          AND maa.active = true
          AND maa.league_association_number IS NOT NULL
          AND la2.club_id = p_club_id
      )
  LOOP
    v_renewal := make_date(
      CASE WHEN make_date(extract(year from CURRENT_DATE)::int, r.due_month, r.due_day) > CURRENT_DATE
           THEN extract(year from CURRENT_DATE)::int
           ELSE extract(year from CURRENT_DATE)::int + 1 END,
      r.due_month, r.due_day);
    -- Renewal date = invoice date and fee year; the payment due date may be later (grace period).
    v_due := public._fee_payment_due_date(v_renewal, r.pay_month, r.pay_day);
    v_send := v_renewal - v_reminder_days;
    v_season := extract(year from v_renewal)::int;
    -- The wording carries the fee year the invoice is for, not the year it was generated in.
    r.base_label := regexp_replace(r.base_label, '^Renewal Fees [0-9]{4} — ', 'Renewal Fees ' || v_season::text || ' — ');

    -- One membership invoice per member per fee year: a member whose fee category was corrected
    -- keeps the invoice already generated (re-priced if unsent) instead of getting a second one.
    SELECT f.* INTO v_existing
    FROM public.club_member_fee_payments f
    WHERE f.club_member_id = r.member_id
      AND f.fee_type = 'renewal'
      AND f.season_year = v_season
      AND (f.fee_label = r.base_label
           OR (r.kind = 'category'
               AND f.fee_label ~ '^Renewal Fees [0-9]{4} — '
               AND regexp_replace(f.fee_label, '^Renewal Fees [0-9]{4} — ', '') IN
                   (SELECT c2.name FROM public.member_fee_categories c2 WHERE c2.club_id = p_club_id)))
    ORDER BY f.paid DESC,
             (f.invoice_email_sent_at IS NOT NULL OR f.invoice_issued_at IS NOT NULL) DESC,
             (f.fee_label = r.base_label) DESC,
             f.created_at
    LIMIT 1;

    IF v_existing.id IS NULL THEN
      SELECT * INTO v_prepaid
      FROM public.club_member_fee_payments
      WHERE club_member_id = r.member_id
        AND season_year = v_season
        AND fee_type <> 'renewal'
        AND fee_label ILIKE '%' || r.source_name || '%'
      LIMIT 1;
      IF v_prepaid.id IS NOT NULL THEN
        v_skipped_prepaid := v_skipped_prepaid + 1;
        CONTINUE;
      END IF;
    END IF;

    IF v_existing.id IS NOT NULL THEN
      IF v_existing.paid THEN
        v_skipped_paid := v_skipped_paid + 1;
      ELSIF v_existing.invoice_email_sent_at IS NOT NULL OR v_existing.invoice_issued_at IS NOT NULL
            OR v_existing.recurring_rate_applied_at IS NOT NULL THEN
        v_skipped_sent := v_skipped_sent + 1;
      ELSE
        IF v_batch_id IS NULL THEN
          INSERT INTO public.club_renewal_invoice_batches (club_id, created_by)
          VALUES (p_club_id, auth.uid())
          RETURNING id INTO v_batch_id;
        END IF;
        UPDATE public.club_member_fee_payments
           SET amount = r.amount,
               fee_label = r.base_label,
               invoice_due_date = v_due,
               invoice_renewal_date = v_renewal,
               invoice_send_date = v_send,
               invoice_batch_id = v_batch_id,
               updated_at = now()
         WHERE id = v_existing.id;
        v_updated := v_updated + 1;
      END IF;
    ELSE
      IF v_batch_id IS NULL THEN
        INSERT INTO public.club_renewal_invoice_batches (club_id, created_by)
        VALUES (p_club_id, auth.uid())
        RETURNING id INTO v_batch_id;
      END IF;
      UPDATE public.clubs
         SET next_invoice_seq = COALESCE(next_invoice_seq, 1) + 1
       WHERE id = p_club_id
       RETURNING COALESCE(next_invoice_seq, 1) - 1 INTO v_seq;
      v_inv := v_prefix || '-' || v_season || '-' || lpad(v_seq::text, 5, '0');

      INSERT INTO public.club_member_fee_payments
        (club_member_id, fee_type, fee_label, amount, paid, season_year,
         invoice_number, invoice_due_date, invoice_renewal_date, invoice_send_date, invoice_email_status,
         invoice_batch_id)
      VALUES
        (r.member_id, 'renewal', r.base_label, r.amount, false, v_season,
         v_inv, v_due, v_renewal, v_send, 'pending', v_batch_id);
      v_created := v_created + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'created', v_created,
    'updated', v_updated,
    'skipped_paid', v_skipped_paid,
    'skipped_sent', v_skipped_sent,
    'skipped_prepaid', v_skipped_prepaid,
    'batch_id', v_batch_id
  );
END;
$function$;
