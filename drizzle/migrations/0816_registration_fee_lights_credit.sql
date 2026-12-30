-- Registration fee with included member-account credit (Willem, 29 Dec 2026; Uitsig 2027:
-- "New Member Administration / R100 Lights Credit R300"). A club may say that part of its
-- once-off registration fee is given back as credit on the new member's account. 0 for every
-- club until the club sets it. Given once, when the registration fee is paid; taken back when
-- that payment is undone. No bank movement: the credit part moves out of income until spent.

ALTER TABLE public.national_body_fees
  ADD COLUMN IF NOT EXISTS account_credit_on_payment numeric NOT NULL DEFAULT 0;
ALTER TABLE public.national_body_fees DROP CONSTRAINT IF EXISTS national_body_fees_account_credit_nonneg;
ALTER TABLE public.national_body_fees
  ADD CONSTRAINT national_body_fees_account_credit_nonneg CHECK (account_credit_on_payment >= 0);

CREATE TABLE IF NOT EXISTS public.registration_fee_credits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id uuid NOT NULL,
  club_member_id uuid NOT NULL,
  fee_payment_id uuid NOT NULL,
  fee_label text NOT NULL DEFAULT '',
  amount numeric NOT NULL,
  credit_txn_id uuid,
  journal_ref uuid,
  granted_at timestamptz NOT NULL DEFAULT now(),
  reversed_at timestamptz,
  reversal_txn_id uuid
);
CREATE UNIQUE INDEX IF NOT EXISTS registration_fee_credits_one_per_fee ON public.registration_fee_credits (fee_payment_id) WHERE reversed_at IS NULL;
CREATE INDEX IF NOT EXISTS registration_fee_credits_club_idx ON public.registration_fee_credits (club_id);
CREATE INDEX IF NOT EXISTS registration_fee_credits_member_idx ON public.registration_fee_credits (club_member_id);
GRANT SELECT ON public.registration_fee_credits TO authenticated;
GRANT ALL ON public.registration_fee_credits TO service_role;
ALTER TABLE public.registration_fee_credits ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Club admins and finance read registration fee credits" ON public.registration_fee_credits;
CREATE POLICY "Club admins and finance read registration fee credits" ON public.registration_fee_credits
  FOR SELECT TO authenticated
  USING (public.is_club_admin(auth.uid(), club_id) OR public.is_club_finance_writer(auth.uid(), club_id));

-- The one rule: the credit this paid registration fee carries and has not yet received, or NULL.
-- The fee row is matched to the club's registration fee by its name; a fee from a year before the
-- saved rate year never earns it, and the credit can never be more than the fee itself.
CREATE OR REPLACE FUNCTION public._registration_fee_credit_due(_fee uuid)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT NULLIF(LEAST(n.account_credit_on_payment, f.amount), 0)
    FROM public.club_member_fee_payments f
    JOIN public.club_members m ON m.id = f.club_member_id
    JOIN public.national_body_fees n ON n.club_id = m.club_id
   WHERE f.id = _fee
     AND f.paid IS TRUE
     AND f.fee_type = 'registration'
     AND COALESCE(f.amount, 0) > 0
     AND n.fee_type = 'registration'
     AND COALESCE(n.active, true)
     AND n.account_credit_on_payment > 0
     AND f.fee_label = n.body_name || CASE WHEN COALESCE(n.abbreviation, '') <> '' THEN ' (' || n.abbreviation || ')' ELSE '' END
     AND (n.rate_season_year IS NULL OR f.season_year IS NULL OR f.season_year >= n.rate_season_year)
     AND NOT EXISTS (SELECT 1 FROM public.registration_fee_credits r WHERE r.fee_payment_id = f.id AND r.reversed_at IS NULL)
   ORDER BY n.account_credit_on_payment DESC
   LIMIT 1
$$;
REVOKE ALL ON FUNCTION public._registration_fee_credit_due(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.registration_fee_credit_grant(_fee uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_amount numeric; f record; v_id uuid; v_txn uuid; v_ref uuid; v_desc text;
BEGIN
  v_amount := public._registration_fee_credit_due(_fee);
  IF v_amount IS NULL OR v_amount <= 0 THEN RETURN NULL; END IF;
  SELECT fp.id, fp.club_member_id, fp.fee_label, m.club_id
    INTO f FROM public.club_member_fee_payments fp
    JOIN public.club_members m ON m.id = fp.club_member_id
   WHERE fp.id = _fee;
  INSERT INTO public.registration_fee_credits (club_id, club_member_id, fee_payment_id, fee_label, amount)
  VALUES (f.club_id, f.club_member_id, f.id, COALESCE(f.fee_label, ''), v_amount)
  ON CONFLICT (fee_payment_id) WHERE reversed_at IS NULL DO NOTHING
  RETURNING id INTO v_id;
  IF v_id IS NULL THEN RETURN NULL; END IF;
  v_desc := 'Court lights credit included in ' || COALESCE(NULLIF(f.fee_label, ''), 'registration fee');
  INSERT INTO public.member_credit_transactions (club_id, club_member_id, amount, type, method, status, confirmed_at, description, reference)
  VALUES (f.club_id, f.club_member_id, v_amount, 'debit', 'system', 'confirmed', now(), v_desc, f.id::text)
  RETURNING id INTO v_txn;
  v_ref := gen_random_uuid();
  INSERT INTO public.club_journal_entries (club_id, club_member_id, account, debit, credit, description, journal_ref, transaction_id, created_at) VALUES
    (f.club_id, f.club_member_id, 'membership_income'::public.gl_account, v_amount, 0, v_desc, v_ref, v_txn, now()),
    (f.club_id, f.club_member_id, 'debtors'::public.gl_account, 0, v_amount, v_desc, v_ref, v_txn, now());
  UPDATE public.registration_fee_credits SET credit_txn_id = v_txn, journal_ref = v_ref WHERE id = v_id;
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.registration_fee_credit_grant(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.registration_fee_credit_grant(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.registration_fee_credit_reverse(_fee uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE b record; v_txn uuid; v_ref uuid; v_desc text;
BEGIN
  SELECT * INTO b FROM public.registration_fee_credits WHERE fee_payment_id = _fee AND reversed_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  v_desc := 'Court lights credit taken back – payment undone (' || COALESCE(NULLIF(b.fee_label, ''), 'registration fee') || ')';
  INSERT INTO public.member_credit_transactions (club_id, club_member_id, amount, type, method, status, confirmed_at, description, reference)
  VALUES (b.club_id, b.club_member_id, b.amount, 'credit', 'system', 'confirmed', now(), v_desc, b.fee_payment_id::text)
  RETURNING id INTO v_txn;
  v_ref := gen_random_uuid();
  INSERT INTO public.club_journal_entries (club_id, club_member_id, account, debit, credit, description, journal_ref, transaction_id, reverses_journal_ref, created_at) VALUES
    (b.club_id, b.club_member_id, 'debtors'::public.gl_account, b.amount, 0, v_desc, v_ref, v_txn, b.journal_ref, now()),
    (b.club_id, b.club_member_id, 'membership_income'::public.gl_account, 0, b.amount, v_desc, v_ref, v_txn, b.journal_ref, now());
  UPDATE public.registration_fee_credits SET reversed_at = now(), reversal_txn_id = v_txn WHERE id = b.id;
  RETURN b.id;
END $$;
REVOKE ALL ON FUNCTION public.registration_fee_credit_reverse(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.registration_fee_credit_reverse(uuid) TO service_role;

-- A credit problem must never stop a fee payment.
CREATE OR REPLACE FUNCTION public.tg_registration_fee_credit_on_fee()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NEW.fee_type IS DISTINCT FROM 'registration' THEN RETURN NEW; END IF;
  BEGIN
    IF NEW.paid IS TRUE AND (TG_OP = 'INSERT' OR OLD.paid IS NOT TRUE) THEN
      PERFORM public.registration_fee_credit_grant(NEW.id);
    ELSIF TG_OP = 'UPDATE' AND OLD.paid IS TRUE AND NEW.paid IS NOT TRUE THEN
      PERFORM public.registration_fee_credit_reverse(NEW.id);
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'registration fee credit skipped for fee %: %', NEW.id, SQLERRM;
  END;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_registration_fee_credit_on_fee() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS zz_registration_fee_credit_on_fee ON public.club_member_fee_payments;
CREATE TRIGGER zz_registration_fee_credit_on_fee AFTER INSERT OR UPDATE OF paid ON public.club_member_fee_payments
  FOR EACH ROW EXECUTE FUNCTION public.tg_registration_fee_credit_on_fee();
