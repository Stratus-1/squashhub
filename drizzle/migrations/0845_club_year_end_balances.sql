CREATE TABLE public.club_year_end_balances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  account text NOT NULL CHECK (account IN ('bank_current', 'cash')),
  year_end date NOT NULL,
  actual_balance numeric(14,2) NOT NULL,
  note text,
  entered_by uuid,
  actor_name text,
  entered_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (club_id, account, year_end)
);
GRANT SELECT ON public.club_year_end_balances TO authenticated;
GRANT ALL ON public.club_year_end_balances TO service_role;
ALTER TABLE public.club_year_end_balances ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Finance readers view year-end balances" ON public.club_year_end_balances
  FOR SELECT TO authenticated USING (club_id IN (SELECT public.journal_read_club_ids()));

-- Real bank / cash balance at a financial year-end. Records only: never posts to the ledger.
-- _balance NULL removes the saved balance for that year-end.
CREATE OR REPLACE FUNCTION public.admin_set_year_end_balance(
  _club_id uuid, _account text, _year_end date, _balance numeric, _note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $fn$
DECLARE v_month int; v_before jsonb; v_after jsonb; v_id uuid; v_actor text;
  v_note text := nullif(btrim(coalesce(_note, '')), '');
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_club_finance_writer(auth.uid(), _club_id) THEN
    RAISE EXCEPTION 'Only club admins or people with Finance permission can enter a year-end balance' USING ERRCODE = '42501';
  END IF;
  IF NOT public.chairman_financial_write_allowed(_club_id) THEN
    RAISE EXCEPTION 'Chairman financial access is view-only' USING ERRCODE = '42501';
  END IF;
  IF _account IS NULL OR _account NOT IN ('bank_current', 'cash') THEN
    RAISE EXCEPTION 'A year-end balance can be entered for Bank or Cash only';
  END IF;
  SELECT financial_year_end_month INTO v_month FROM public.clubs WHERE id = _club_id;
  IF v_month IS NULL THEN RAISE EXCEPTION 'Club not found'; END IF;
  IF _year_end IS NULL
     OR extract(month FROM _year_end)::int <> v_month
     OR _year_end <> (date_trunc('month', _year_end) + interval '1 month - 1 day')::date THEN
    RAISE EXCEPTION 'The date must be the last day of the club''s financial year';
  END IF;
  IF _year_end >= (now() AT TIME ZONE 'Africa/Johannesburg')::date THEN
    RAISE EXCEPTION 'That financial year has not ended yet';
  END IF;

  v_actor := public._ledger_actor_name(_club_id, auth.uid());
  SELECT to_jsonb(b), b.id INTO v_before, v_id FROM public.club_year_end_balances b
   WHERE b.club_id = _club_id AND b.account = _account AND b.year_end = _year_end FOR UPDATE;

  IF _balance IS NULL THEN
    IF v_id IS NULL THEN RETURN jsonb_build_object('ok', true, 'repeat', true); END IF;
    DELETE FROM public.club_year_end_balances WHERE id = v_id;
    INSERT INTO public.audit_events (club_id, actor_user_id, actor_label, entity_type, entity_id, action, reason, before_data, after_data)
    VALUES (_club_id, auth.uid(), v_actor, 'year_end_balance', v_id, 'removed', v_note, v_before, NULL);
    RETURN jsonb_build_object('ok', true, 'removed', true);
  END IF;

  INSERT INTO public.club_year_end_balances (club_id, account, year_end, actual_balance, note, entered_by, actor_name)
  VALUES (_club_id, _account, _year_end, round(_balance, 2), v_note, auth.uid(), v_actor)
  ON CONFLICT (club_id, account, year_end) DO UPDATE
    SET actual_balance = EXCLUDED.actual_balance, note = EXCLUDED.note, entered_by = EXCLUDED.entered_by,
        actor_name = EXCLUDED.actor_name, updated_at = now()
  RETURNING id, to_jsonb(club_year_end_balances) INTO v_id, v_after;

  INSERT INTO public.audit_events (club_id, actor_user_id, actor_label, entity_type, entity_id, action, reason, before_data, after_data)
  VALUES (_club_id, auth.uid(), v_actor, 'year_end_balance', v_id,
          CASE WHEN v_before IS NULL THEN 'entered' ELSE 'edited' END, v_note, v_before, v_after);
  RETURN jsonb_build_object('ok', true, 'id', v_id);
END $fn$;
REVOKE ALL ON FUNCTION public.admin_set_year_end_balance(uuid, text, date, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_year_end_balance(uuid, text, date, numeric, text) TO authenticated;