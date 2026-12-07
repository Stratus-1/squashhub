-- Early payment bonus: a club-sponsored credit on the member account when the annual
-- membership fee is paid in full by the club's chosen date. OFF by default for every club.

ALTER TABLE public.clubs
  ADD COLUMN IF NOT EXISTS early_payment_bonus_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS early_payment_bonus_percent numeric NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS early_payment_bonus_pay_by date,
  ADD COLUMN IF NOT EXISTS early_payment_bonus_season_year integer;

CREATE TABLE IF NOT EXISTS public.early_payment_bonuses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id uuid NOT NULL,
  club_member_id uuid NOT NULL,
  fee_member_id uuid NOT NULL,
  fee_payment_id uuid NOT NULL,
  fee_label text NOT NULL DEFAULT '',
  season_year integer NOT NULL,
  fee_amount numeric NOT NULL,
  percent numeric NOT NULL,
  amount numeric NOT NULL,
  credit_txn_id uuid,
  journal_ref uuid,
  granted_at timestamptz NOT NULL DEFAULT now(),
  reversed_at timestamptz,
  reversal_txn_id uuid
);
CREATE UNIQUE INDEX IF NOT EXISTS early_payment_bonuses_one_per_fee ON public.early_payment_bonuses (fee_payment_id) WHERE reversed_at IS NULL;
CREATE INDEX IF NOT EXISTS early_payment_bonuses_club_season_idx ON public.early_payment_bonuses (club_id, season_year);
CREATE INDEX IF NOT EXISTS early_payment_bonuses_member_idx ON public.early_payment_bonuses (club_member_id);
GRANT SELECT ON public.early_payment_bonuses TO authenticated;
GRANT ALL ON public.early_payment_bonuses TO service_role;
ALTER TABLE public.early_payment_bonuses ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Club admins and finance read early payment bonuses" ON public.early_payment_bonuses;
CREATE POLICY "Club admins and finance read early payment bonuses" ON public.early_payment_bonuses
  FOR SELECT TO authenticated
  USING (public.is_club_admin(auth.uid(), club_id) OR public.is_club_finance_writer(auth.uid(), club_id));

-- The one rule: the bonus this fee has earned and not yet received, or NULL.
CREATE OR REPLACE FUNCTION public._early_payment_bonus_due(_fee uuid)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE WHEN x.base > 0 THEN round(x.base * x.pct / 100.0, 2) END
  FROM (
    SELECT c.early_payment_bonus_percent AS pct,
           COALESCE(NULLIF((SELECT sum(j.debit) FROM public.club_journal_entries j
                             WHERE j.fee_payment_id = f.id AND j.account = 'debtors'::public.gl_account AND j.debit > 0), 0),
                    f.amount, 0) AS base
      FROM public.club_member_fee_payments f
      JOIN public.club_members m ON m.id = f.club_member_id
      JOIN public.clubs c ON c.id = m.club_id
     WHERE f.id = _fee
       AND c.early_payment_bonus_enabled
       AND c.early_payment_bonus_pay_by IS NOT NULL
       AND c.early_payment_bonus_percent > 0
       AND f.paid IS TRUE
       AND f.fee_type IN ('club','renewal')
       AND COALESCE(f.is_pass_through,false) = false
       AND COALESCE(f.auto_seeded,false) = false
       AND f.season_year = COALESCE(c.early_payment_bonus_season_year, EXTRACT(year FROM c.early_payment_bonus_pay_by)::int)
       AND (COALESCE(f.paid_at, f.updated_at, now()) AT TIME ZONE 'Africa/Johannesburg')::date <= c.early_payment_bonus_pay_by
       AND NOT EXISTS (SELECT 1 FROM public.early_payment_bonuses b WHERE b.fee_payment_id = f.id AND b.reversed_at IS NULL)
  ) x
$$;
REVOKE ALL ON FUNCTION public._early_payment_bonus_due(uuid) FROM PUBLIC, anon, authenticated;

-- Give the bonus for one fully paid fee. Safe to call again: one bonus per fee.
CREATE OR REPLACE FUNCTION public.early_payment_bonus_grant(_fee uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_amount numeric; f record; v_to uuid; v_id uuid; v_txn uuid; v_ref uuid; v_desc text; v_pct numeric;
BEGIN
  v_amount := public._early_payment_bonus_due(_fee);
  IF v_amount IS NULL OR v_amount <= 0 THEN RETURN NULL; END IF;
  SELECT fp.id, fp.club_member_id, fp.paid_by_member_id, fp.fee_label, fp.season_year, m.club_id, c.early_payment_bonus_percent AS pct
    INTO f FROM public.club_member_fee_payments fp
    JOIN public.club_members m ON m.id = fp.club_member_id
    JOIN public.clubs c ON c.id = m.club_id
   WHERE fp.id = _fee;
  v_pct := f.pct;
  -- The bonus goes to whoever paid (a family's fee payer), when that person belongs to the same club.
  SELECT p.id INTO v_to FROM public.club_members p WHERE p.id = f.paid_by_member_id AND p.club_id = f.club_id;
  v_to := COALESCE(v_to, f.club_member_id);
  INSERT INTO public.early_payment_bonuses (club_id, club_member_id, fee_member_id, fee_payment_id, fee_label, season_year, fee_amount, percent, amount)
  VALUES (f.club_id, v_to, f.club_member_id, f.id, COALESCE(f.fee_label,''), f.season_year, round(v_amount * 100.0 / v_pct, 2), v_pct, v_amount)
  ON CONFLICT (fee_payment_id) WHERE reversed_at IS NULL DO NOTHING
  RETURNING id INTO v_id;
  IF v_id IS NULL THEN RETURN NULL; END IF;
  v_desc := 'Early payment bonus ' || trim(to_char(v_pct, 'FM990.##'), '.') || '% – ' || COALESCE(NULLIF(f.fee_label,''), 'membership fee');
  INSERT INTO public.member_credit_transactions (club_id, club_member_id, amount, type, method, status, confirmed_at, description, reference)
  VALUES (f.club_id, v_to, v_amount, 'debit', 'system', 'confirmed', now(), v_desc, f.id::text)
  RETURNING id INTO v_txn;
  v_ref := gen_random_uuid();
  INSERT INTO public.club_journal_entries (club_id, club_member_id, account, debit, credit, description, journal_ref, transaction_id, created_at) VALUES
    (f.club_id, v_to, 'early_payment_bonus'::public.gl_account, v_amount, 0, v_desc, v_ref, v_txn, now()),
    (f.club_id, v_to, 'debtors'::public.gl_account, 0, v_amount, v_desc, v_ref, v_txn, now());
  UPDATE public.early_payment_bonuses SET credit_txn_id = v_txn, journal_ref = v_ref WHERE id = v_id;
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.early_payment_bonus_grant(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.early_payment_bonus_grant(uuid) TO service_role;

-- Take the bonus back when the fee payment is undone.
CREATE OR REPLACE FUNCTION public.early_payment_bonus_reverse(_fee uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE b record; v_txn uuid; v_ref uuid; v_desc text;
BEGIN
  SELECT * INTO b FROM public.early_payment_bonuses WHERE fee_payment_id = _fee AND reversed_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  v_desc := 'Early payment bonus taken back – payment undone (' || COALESCE(NULLIF(b.fee_label,''), 'membership fee') || ')';
  INSERT INTO public.member_credit_transactions (club_id, club_member_id, amount, type, method, status, confirmed_at, description, reference)
  VALUES (b.club_id, b.club_member_id, b.amount, 'credit', 'system', 'confirmed', now(), v_desc, b.fee_payment_id::text)
  RETURNING id INTO v_txn;
  v_ref := gen_random_uuid();
  INSERT INTO public.club_journal_entries (club_id, club_member_id, account, debit, credit, description, journal_ref, transaction_id, reverses_journal_ref, created_at) VALUES
    (b.club_id, b.club_member_id, 'debtors'::public.gl_account, b.amount, 0, v_desc, v_ref, v_txn, b.journal_ref, now()),
    (b.club_id, b.club_member_id, 'early_payment_bonus'::public.gl_account, 0, b.amount, v_desc, v_ref, v_txn, b.journal_ref, now());
  UPDATE public.early_payment_bonuses SET reversed_at = now(), reversal_txn_id = v_txn WHERE id = b.id;
  RETURN b.id;
END $$;
REVOKE ALL ON FUNCTION public.early_payment_bonus_reverse(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.early_payment_bonus_reverse(uuid) TO service_role;

-- A bonus problem must never stop a fee payment; anything missed is picked up by the catch-up.
CREATE OR REPLACE FUNCTION public.tg_early_payment_bonus_on_fee()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  BEGIN
    IF NEW.paid IS TRUE AND (TG_OP = 'INSERT' OR OLD.paid IS NOT TRUE) THEN
      PERFORM public.early_payment_bonus_grant(NEW.id);
    ELSIF TG_OP = 'UPDATE' AND OLD.paid IS TRUE AND NEW.paid IS NOT TRUE THEN
      PERFORM public.early_payment_bonus_reverse(NEW.id);
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'early payment bonus skipped for fee %: %', NEW.id, SQLERRM;
  END;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_early_payment_bonus_on_fee() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS zz_early_payment_bonus_on_fee ON public.club_member_fee_payments;
CREATE TRIGGER zz_early_payment_bonus_on_fee AFTER INSERT OR UPDATE OF paid ON public.club_member_fee_payments
  FOR EACH ROW EXECUTE FUNCTION public.tg_early_payment_bonus_on_fee();

-- What the Fees screen shows.
CREATE OR REPLACE FUNCTION public.early_payment_bonus_settings(_club uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c record; v_fin boolean; v_given int; v_total numeric; v_waiting int;
BEGIN
  v_fin := auth.uid() IS NOT NULL AND public.is_club_finance_writer(auth.uid(), _club);
  IF NOT (v_fin OR (auth.uid() IS NOT NULL AND public.is_club_admin(auth.uid(), _club))) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  SELECT early_payment_bonus_enabled AS en, early_payment_bonus_percent AS pct, early_payment_bonus_pay_by AS pay_by,
         COALESCE(early_payment_bonus_season_year, EXTRACT(year FROM early_payment_bonus_pay_by)::int) AS season
    INTO c FROM public.clubs WHERE id = _club;
  IF NOT FOUND THEN RAISE EXCEPTION 'Club not found'; END IF;
  SELECT count(*), COALESCE(sum(amount),0) INTO v_given, v_total FROM public.early_payment_bonuses
   WHERE club_id = _club AND reversed_at IS NULL AND (c.season IS NULL OR season_year = c.season);
  SELECT count(*) INTO v_waiting FROM public.club_member_fee_payments f JOIN public.club_members m ON m.id = f.club_member_id
   WHERE m.club_id = _club AND f.paid IS TRUE AND f.fee_type IN ('club','renewal') AND public._early_payment_bonus_due(f.id) > 0;
  RETURN jsonb_build_object('enabled', c.en, 'percent', c.pct, 'pay_by', c.pay_by, 'season_year', c.season,
    'can_edit', v_fin, 'given', v_given, 'total', v_total, 'waiting', v_waiting);
END $$;
REVOKE ALL ON FUNCTION public.early_payment_bonus_settings(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.early_payment_bonus_settings(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.early_payment_bonus_set(_club uuid, _enabled boolean, _percent numeric, _pay_by date, _season_year integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE o record; v_season int;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_club_finance_writer(auth.uid(), _club) THEN
    RAISE EXCEPTION 'Only the Treasurer or a finance administrator can change the early payment bonus' USING ERRCODE = '42501';
  END IF;
  SELECT early_payment_bonus_enabled AS en, early_payment_bonus_percent AS pct, early_payment_bonus_pay_by AS pay_by, early_payment_bonus_season_year AS season
    INTO o FROM public.clubs WHERE id = _club FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Club not found'; END IF;
  IF _percent IS NULL OR _percent <= 0 OR _percent > 50 THEN RAISE EXCEPTION 'Choose a bonus percentage between 0 and 50'; END IF;
  IF COALESCE(_enabled,false) AND _pay_by IS NULL THEN RAISE EXCEPTION 'Choose the pay-by date first'; END IF;
  v_season := COALESCE(_season_year, EXTRACT(year FROM _pay_by)::int);
  UPDATE public.clubs SET early_payment_bonus_enabled = COALESCE(_enabled,false), early_payment_bonus_percent = _percent,
         early_payment_bonus_pay_by = _pay_by, early_payment_bonus_season_year = v_season WHERE id = _club;
  INSERT INTO public.audit_events (club_id, actor_user_id, entity_type, entity_id, action, before_data, after_data)
  VALUES (_club, auth.uid(), 'club', _club, 'early_payment_bonus_settings_changed',
          jsonb_build_object('enabled', o.en, 'percent', o.pct, 'pay_by', o.pay_by, 'season_year', o.season),
          jsonb_build_object('enabled', COALESCE(_enabled,false), 'percent', _percent, 'pay_by', _pay_by, 'season_year', v_season));
  RETURN public.early_payment_bonus_settings(_club);
END $$;
REVOKE ALL ON FUNCTION public.early_payment_bonus_set(uuid, boolean, numeric, date, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.early_payment_bonus_set(uuid, boolean, numeric, date, integer) TO authenticated;

-- Members who had already paid in time before the setting was switched on.
CREATE OR REPLACE FUNCTION public.early_payment_bonus_catch_up(_club uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r record; v_n int := 0;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_club_finance_writer(auth.uid(), _club) THEN
    RAISE EXCEPTION 'Only the Treasurer or a finance administrator can give the early payment bonus' USING ERRCODE = '42501';
  END IF;
  FOR r IN SELECT f.id FROM public.club_member_fee_payments f JOIN public.club_members m ON m.id = f.club_member_id
            WHERE m.club_id = _club AND f.paid IS TRUE AND f.fee_type IN ('club','renewal') ORDER BY f.paid_at, f.id LOOP
    IF public.early_payment_bonus_grant(r.id) IS NOT NULL THEN v_n := v_n + 1; END IF;
  END LOOP;
  RETURN v_n;
END $$;
REVOKE ALL ON FUNCTION public.early_payment_bonus_catch_up(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.early_payment_bonus_catch_up(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.early_payment_bonus_list(_club uuid, _season integer)
RETURNS TABLE (id uuid, member_name text, fee_label text, fee_amount numeric, percent numeric, amount numeric, granted_at timestamptz, reversed_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT (public.is_club_admin(auth.uid(), _club) OR public.is_club_finance_writer(auth.uid(), _club)) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT b.id, m.name, b.fee_label, b.fee_amount, b.percent, b.amount, b.granted_at, b.reversed_at
    FROM public.early_payment_bonuses b JOIN public.club_members m ON m.id = b.club_member_id
   WHERE b.club_id = _club AND (_season IS NULL OR b.season_year = _season)
   ORDER BY b.granted_at DESC;
END $$;
REVOKE ALL ON FUNCTION public.early_payment_bonus_list(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.early_payment_bonus_list(uuid, integer) TO authenticated;