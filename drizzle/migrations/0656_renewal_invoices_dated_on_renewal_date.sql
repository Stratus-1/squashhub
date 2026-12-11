-- Renewal invoices issued before their renewal date belong to the fee year they are for:
-- the ledger entry is dated on the renewal (due) date, not on the day the invoice went out.
CREATE OR REPLACE FUNCTION public._fee_ledger_date(p_fee_type text, p_due date)
 RETURNS timestamptz LANGUAGE sql STABLE SET search_path TO 'public' AS $f$
  SELECT CASE WHEN lower(COALESCE(p_fee_type,'')) = 'renewal'
               AND p_due IS NOT NULL
               AND p_due > (now() AT TIME ZONE 'Africa/Johannesburg')::date
              THEN (p_due::timestamp AT TIME ZONE 'Africa/Johannesburg')
              ELSE now() END
$f$;
REVOKE ALL ON FUNCTION public._fee_ledger_date(text, date) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.journal_fee_issued()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_club_id uuid;
  v_ref uuid;
  v_income_account public.gl_account;
  v_amount numeric;
  v_label text;
  v_ftype text;
  v_exists boolean;
BEGIN
  IF NEW.invoice_issued_at IS NULL OR OLD.invoice_issued_at IS NOT NULL THEN
    RETURN NEW;
  END IF;
  v_amount := COALESCE(NEW.amount, 0);
  IF v_amount <= 0 THEN
    RETURN NEW;
  END IF;
  SELECT EXISTS (
    SELECT 1 FROM public.club_journal_entries
    WHERE fee_payment_id = NEW.id AND account = 'debtors'
  ) INTO v_exists;
  IF v_exists THEN
    RETURN NEW;
  END IF;
  SELECT cm.club_id INTO v_club_id
  FROM public.club_members cm
  WHERE cm.id = NEW.club_member_id;
  IF v_club_id IS NULL THEN
    RETURN NEW;
  END IF;
  v_ftype := lower(COALESCE(NEW.fee_type, ''));
  v_label := 'Fee raised: ' || COALESCE(NEW.fee_label, 'membership');
  IF NEW.is_pass_through = true OR lower(COALESCE(NEW.fee_label,'')) LIKE '%league fees%' OR v_ftype LIKE '%league%' OR v_ftype LIKE '%affiliation%' THEN
    v_income_account := 'league_fees_income';
  ELSIF v_ftype LIKE '%national%' OR v_ftype LIKE '%ssa%' OR v_ftype LIKE '%body%' THEN
    v_income_account := 'national_body_income';
  ELSIF v_ftype LIKE '%bar%' OR v_ftype LIKE '%honesty%' THEN
    v_income_account := 'bar_income';
  ELSIF v_ftype LIKE '%tournament%' OR v_ftype LIKE '%champ%' OR v_ftype LIKE '%tourn%' THEN
    v_income_account := 'tournament_income';
  ELSE
    v_income_account := 'membership_income';
  END IF;
  v_ref := gen_random_uuid();
  INSERT INTO public.club_journal_entries
    (club_id, club_member_id, fee_payment_id, account, debit, credit, description, journal_ref, created_at)
  VALUES
    (v_club_id, NEW.club_member_id, NEW.id, 'debtors', v_amount, 0, v_label, v_ref, public._fee_ledger_date(NEW.fee_type, NEW.invoice_due_date)),
    (v_club_id, NEW.club_member_id, NEW.id, v_income_account, 0, v_amount, v_label, v_ref, public._fee_ledger_date(NEW.fee_type, NEW.invoice_due_date));
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.journal_fee_assessment()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_club_id uuid;
  v_ref uuid;
  v_income_account public.gl_account;
  v_amount numeric;
  v_label text;
  v_ftype text;
BEGIN
  v_amount := COALESCE(NEW.amount, 0);
  IF v_amount <= 0 THEN RETURN NEW; END IF;
  IF NEW.invoice_issued_at IS NULL
     AND NEW.invoice_due_date IS NOT NULL
     AND NEW.invoice_due_date > CURRENT_DATE THEN
    RETURN NEW;
  END IF;
  SELECT cm.club_id INTO v_club_id FROM public.club_members cm WHERE cm.id = NEW.club_member_id;
  IF v_club_id IS NULL THEN RETURN NEW; END IF;
  v_ftype := lower(COALESCE(NEW.fee_type, ''));
  v_label := 'Fee raised: ' || COALESCE(NEW.fee_label, 'membership');
  IF v_ftype LIKE '%visitor%' THEN
    v_income_account := 'visitor_income';
  ELSIF NEW.is_pass_through = true OR lower(COALESCE(NEW.fee_label,'')) LIKE '%league fees%' OR v_ftype LIKE '%league%' OR v_ftype LIKE '%affiliation%' THEN
    v_income_account := 'league_fees_income';
  ELSIF v_ftype LIKE '%national%' OR v_ftype LIKE '%ssa%' OR v_ftype LIKE '%body%' THEN
    v_income_account := 'national_body_income';
  ELSIF v_ftype LIKE '%bar%' OR v_ftype LIKE '%honesty%' THEN
    v_income_account := 'bar_income';
  ELSIF v_ftype LIKE '%tournament%' OR v_ftype LIKE '%champ%' OR v_ftype LIKE '%tourn%' THEN
    v_income_account := 'tournament_income';
  ELSE
    v_income_account := 'membership_income';
  END IF;
  v_ref := gen_random_uuid();
  INSERT INTO public.club_journal_entries
    (club_id, club_member_id, fee_payment_id, account, debit, credit, description, journal_ref, created_at)
  VALUES
    (v_club_id, NEW.club_member_id, NEW.id, 'debtors', v_amount, 0, v_label, v_ref, public._fee_ledger_date(NEW.fee_type, NEW.invoice_due_date)),
    (v_club_id, NEW.club_member_id, NEW.id, v_income_account, 0, v_amount, v_label, v_ref, public._fee_ledger_date(NEW.fee_type, NEW.invoice_due_date));
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public._mandate_apply_monthly_rate()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_cat_id uuid;
  v_cat record;
  f record;
  v_new numeric;
  v_diff numeric;
  v_ref uuid;
  v_label text;
BEGIN
  v_cat_id := COALESCE(NEW.fee_category_id,
    (SELECT cm.fee_category_id FROM public.club_members cm WHERE cm.id = NEW.club_member_id));
  IF v_cat_id IS NULL THEN RETURN NEW; END IF;
  SELECT name, annual_fee, monthly_fee INTO v_cat
    FROM public.member_fee_categories
   WHERE id = v_cat_id AND club_id = NEW.club_id;
  IF v_cat.name IS NULL THEN RETURN NEW; END IF;

  -- A recurring payment set up before the invoice went out: put the invoice on the member account now,
  -- before the first payment is recorded, so the fee and the payment both show.
  FOR f IN
    SELECT id, amount, invoice_number FROM public.club_member_fee_payments
     WHERE club_member_id = NEW.club_member_id
       AND fee_type = 'renewal'
       AND paid = false
       AND amount > 0
       AND invoice_issued_at IS NULL
       AND invoice_number IS NOT NULL
       AND right(fee_label, length(' — ' || v_cat.name)) = ' — ' || v_cat.name
     FOR UPDATE
  LOOP
    UPDATE public.club_member_fee_payments SET invoice_issued_at = now() WHERE id = f.id;
    INSERT INTO public.audit_events (club_id, actor_label, action, entity_type, entity_id, reason, after_data)
    VALUES (NEW.club_id, 'System', 'invoice_issued_on_recurring_setup', 'club_member_fee_payments', f.id,
            'Recurring payment activated before the invoice was sent',
            jsonb_build_object('invoice_number', f.invoice_number, 'amount', f.amount, 'mandate_id', NEW.id));
  END LOOP;

  IF NEW.fee_category_id IS NULL OR v_cat.monthly_fee IS NULL OR COALESCE(v_cat.annual_fee, 0) <= 0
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
        (club_id, club_member_id, fee_payment_id, account, debit, credit, description, journal_ref, created_at)
      VALUES
        (NEW.club_id, NEW.club_member_id, f.id, 'debtors', GREATEST(v_diff, 0), GREATEST(-v_diff, 0), v_label, v_ref, public._fee_ledger_date(f.fee_type, f.invoice_due_date)),
        (NEW.club_id, NEW.club_member_id, f.id, 'membership_income', GREATEST(-v_diff, 0), GREATEST(v_diff, 0), v_label, v_ref, public._fee_ledger_date(f.fee_type, f.invoice_due_date));
    END IF;
    INSERT INTO public.audit_events (club_id, actor_label, action, entity_type, entity_id, reason, before_data, after_data)
    VALUES (NEW.club_id, 'System', 'fee_monthly_rate_applied', 'club_member_fee_payments', f.id,
            'Recurring payment activated', jsonb_build_object('amount', f.amount),
            jsonb_build_object('amount', v_new, 'monthly_fee', v_cat.monthly_fee, 'mandate_id', NEW.id));
  END LOOP;
  RETURN NEW;
END;
$function$;