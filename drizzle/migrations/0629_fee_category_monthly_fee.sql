ALTER TABLE public.member_fee_categories ADD COLUMN IF NOT EXISTS monthly_fee numeric CHECK (monthly_fee IS NULL OR monthly_fee >= 0);
COMMENT ON COLUMN public.member_fee_categories.monthly_fee IS 'Fee per month when the member pays by recurring payment; NULL = annual_fee / 12.';
ALTER TABLE public.club_member_fee_payments ADD COLUMN IF NOT EXISTS recurring_rate_applied_at timestamptz;
COMMENT ON COLUMN public.club_member_fee_payments.recurring_rate_applied_at IS 'Set once when an activated recurring payment re-priced this fee to the category monthly rate (monthly_fee x 12).';

CREATE OR REPLACE FUNCTION public._mandate_apply_monthly_rate()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
DECLARE
  v_cat record;
  f record;
  v_new numeric;
  v_diff numeric;
  v_ref uuid;
  v_label text;
BEGIN
  IF NEW.fee_category_id IS NULL THEN RETURN NEW; END IF;
  SELECT name, annual_fee, monthly_fee INTO v_cat
    FROM public.member_fee_categories
   WHERE id = NEW.fee_category_id AND club_id = NEW.club_id;
  IF v_cat.monthly_fee IS NULL OR COALESCE(v_cat.annual_fee, 0) <= 0
     OR v_cat.monthly_fee * 12 = v_cat.annual_fee THEN
    RETURN NEW;
  END IF;

  FOR f IN
    SELECT * FROM public.club_member_fee_payments
     WHERE club_member_id = NEW.club_member_id
       AND fee_type = 'renewal'
       AND paid = false
       AND amount > 0
       AND recurring_rate_applied_at IS NULL
       AND fee_label LIKE '% — ' || v_cat.name
     FOR UPDATE
  LOOP
    v_new := round(f.amount * v_cat.monthly_fee * 12 / v_cat.annual_fee, 2);
    v_diff := v_new - f.amount;
    UPDATE public.club_member_fee_payments
       SET amount = v_new, recurring_rate_applied_at = now()
     WHERE id = f.id;
    IF v_diff <> 0 AND EXISTS (
      SELECT 1 FROM public.club_journal_entries WHERE fee_payment_id = f.id AND account = 'debtors'
    ) THEN
      v_ref := gen_random_uuid();
      v_label := 'Monthly payment rate: ' || COALESCE(f.fee_label, 'membership');
      INSERT INTO public.club_journal_entries
        (club_id, club_member_id, fee_payment_id, account, debit, credit, description, journal_ref)
      VALUES
        (NEW.club_id, NEW.club_member_id, f.id, 'debtors', GREATEST(v_diff, 0), GREATEST(-v_diff, 0), v_label, v_ref),
        (NEW.club_id, NEW.club_member_id, f.id, 'membership_income', GREATEST(-v_diff, 0), GREATEST(v_diff, 0), v_label, v_ref);
    END IF;
    INSERT INTO public.audit_events (club_id, actor_label, action, entity_type, entity_id, reason, before_data, after_data)
    VALUES (NEW.club_id, 'System', 'fee_monthly_rate_applied', 'club_member_fee_payments', f.id,
            'Recurring payment activated', jsonb_build_object('amount', f.amount),
            jsonb_build_object('amount', v_new, 'monthly_fee', v_cat.monthly_fee, 'mandate_id', NEW.id));
  END LOOP;
  RETURN NEW;
END;
$fn$;
REVOKE ALL ON FUNCTION public._mandate_apply_monthly_rate() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_mandate_apply_monthly_rate ON public.stitch_mandates;
CREATE TRIGGER trg_mandate_apply_monthly_rate
  AFTER UPDATE OF status ON public.stitch_mandates
  FOR EACH ROW WHEN (NEW.status = 'active' AND OLD.status IS DISTINCT FROM 'active')
  EXECUTE FUNCTION public._mandate_apply_monthly_rate();

CREATE OR REPLACE FUNCTION public.generate_member_renewal_invoices(p_club_id uuid, p_category_ids uuid[] DEFAULT NULL::uuid[], p_league_assoc_ids uuid[] DEFAULT NULL::uuid[], p_national_body_ids uuid[] DEFAULT NULL::uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  r record;
  v_due date;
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
           COALESCE(mfc.due_day, 1) AS due_day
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
           COALESCE(la.due_day, 1) AS due_day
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
           COALESCE(nbf.due_day, 1) AS due_day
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
    v_due := make_date(
      CASE WHEN make_date(extract(year from CURRENT_DATE)::int, r.due_month, r.due_day) > CURRENT_DATE
           THEN extract(year from CURRENT_DATE)::int
           ELSE extract(year from CURRENT_DATE)::int + 1 END,
      r.due_month, r.due_day);
    v_send := v_due - v_reminder_days;
    v_season := extract(year from v_due)::int;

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
         invoice_number, invoice_due_date, invoice_send_date, invoice_email_status,
         invoice_batch_id)
      VALUES
        (r.member_id, 'renewal', r.base_label, r.amount, false, v_season,
         v_inv, v_due, v_send, 'pending', v_batch_id);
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