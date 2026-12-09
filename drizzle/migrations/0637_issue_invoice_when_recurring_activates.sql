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
$function$;