-- ── Treasurer reconciliation status for bank / cash journal groups ──
CREATE TABLE public.club_journal_reconciliations (
  journal_ref uuid PRIMARY KEY,
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  reconciled_at timestamptz NOT NULL DEFAULT now(),
  reconciled_by uuid,
  actor_name text,
  note text
);

CREATE INDEX club_journal_reconciliations_club_idx
  ON public.club_journal_reconciliations (club_id);

GRANT SELECT ON public.club_journal_reconciliations TO authenticated;
GRANT ALL ON public.club_journal_reconciliations TO service_role;

ALTER TABLE public.club_journal_reconciliations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Finance readers view reconciliations"
  ON public.club_journal_reconciliations FOR SELECT TO authenticated
  USING (club_id IN (SELECT public.journal_read_club_ids()));


-- ── Change which ledger account a bank entry is allocated to ──
CREATE OR REPLACE FUNCTION public.admin_reclassify_bank_contra(
  _journal_ref uuid,
  _account text,
  _custom_account_id uuid,
  _note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _club_id uuid;
  _n_money int;
  _n_other int;
  _contra public.club_journal_entries%ROWTYPE;
  _acct text;
  _cust uuid;
  _g public.club_gl_accounts%ROWTYPE;
  _before jsonb;
  _after jsonb;
  _member uuid;
BEGIN
  SELECT club_id INTO _club_id FROM public.club_journal_entries WHERE journal_ref = _journal_ref LIMIT 1;
  IF _club_id IS NULL THEN RAISE EXCEPTION 'Journal entry not found'; END IF;

  IF NOT public.is_club_finance_writer(auth.uid(), _club_id) THEN
    RAISE EXCEPTION 'Only club admins or people with Finance permission can change an allocation' USING ERRCODE = '42501';
  END IF;
  IF NOT public.chairman_financial_write_allowed(_club_id) THEN
    RAISE EXCEPTION 'Chairman financial access is view-only' USING ERRCODE = '42501';
  END IF;

  -- Lock the whole group so two people cannot re-allocate the same entry at once.
  PERFORM 1 FROM public.club_journal_entries WHERE journal_ref = _journal_ref FOR UPDATE;

  SELECT count(*) FILTER (WHERE account IN ('bank','bank_current','cash')),
         count(*) FILTER (WHERE account NOT IN ('bank','bank_current','cash'))
    INTO _n_money, _n_other
    FROM public.club_journal_entries
   WHERE journal_ref = _journal_ref;

  IF _n_money <> 1 OR _n_other <> 1 THEN
    RAISE EXCEPTION 'Only a simple two-line bank entry can be re-allocated here. Reverse it and enter it again.';
  END IF;

  _cust := nullif(_custom_account_id, '');
  IF _cust IS NOT NULL THEN
    SELECT * INTO _g FROM public.club_gl_accounts WHERE id = _cust AND club_id = _club_id AND is_active;
    IF NOT FOUND THEN RAISE EXCEPTION 'That club account is not available'; END IF;
    _acct := coalesce(_g.base_account::text,
                      CASE _g.category WHEN 'Asset' THEN 'other_assets'
                                       WHEN 'Liability' THEN 'creditors'
                                       WHEN 'Income' THEN 'fee_income'
                                       ELSE 'general_expense' END);
  ELSE
    _acct := nullif(btrim(coalesce(_account, '')), '');
    IF _acct IS NULL OR NOT (_acct = ANY (enum_range(NULL::public.gl_account)::text[])) THEN
      RAISE EXCEPTION 'Choose a valid account';
    END IF;
  END IF;

  IF _acct IN ('bank','bank_current','cash') THEN
    RAISE EXCEPTION 'The contra account cannot be the bank account itself';
  END IF;

  SELECT * INTO _contra FROM public.club_journal_entries
   WHERE journal_ref = _journal_ref AND account NOT IN ('bank','bank_current','cash')
   LIMIT 1;

  IF _acct IN ('debtors','member_credits') AND _contra.club_member_id IS NULL THEN
    RAISE EXCEPTION 'That account needs a member on the entry. Use the bank import or Enter Transaction instead.';
  END IF;

  _member := CASE WHEN _acct IN ('debtors','member_credits') THEN _contra.club_member_id ELSE NULL END;
  _before := jsonb_build_object('account', _contra.account::text, 'custom_account_id', _contra.custom_account_id, 'club_member_id', _contra.club_member_id);
  _after := jsonb_build_object('account', _acct, 'custom_account_id', _cust, 'club_member_id', _member);

  UPDATE public.club_journal_entries
     SET account = _acct::public.gl_account,
         custom_account_id = _cust,
         club_member_id = _member
   WHERE id = _contra.id;

  -- Keep the imported bank line's recorded allocation in step with the ledger.
  UPDATE public.club_bank_transactions
     SET matched_account = _acct::public.gl_account,
         matched_custom_account_id = _cust,
         matched_member_id = _member
   WHERE club_id = _club_id AND journal_ref = _journal_ref;

  INSERT INTO public.ledger_audit_log(club_id, journal_ref, action, actor_user_id, before_json, after_json, note)
  VALUES (_club_id, _journal_ref, 'reclassify', auth.uid(), _before, _after, nullif(btrim(coalesce(_note, '')), ''));

  RETURN jsonb_build_object('ok', true, 'journal_ref', _journal_ref, 'account', _acct, 'custom_account_id', _cust);
END
$function$;


-- ── Mark a bank entry checked (reconciled) by the Treasurer ──
CREATE OR REPLACE FUNCTION public.admin_set_journal_reconciliation(
  _journal_ref uuid,
  _reconciled boolean,
  _note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE _club_id uuid;
BEGIN
  SELECT club_id INTO _club_id FROM public.club_journal_entries WHERE journal_ref = _journal_ref LIMIT 1;
  IF _club_id IS NULL THEN RAISE EXCEPTION 'Journal entry not found'; END IF;

  IF NOT public.is_club_finance_writer(auth.uid(), _club_id) THEN
    RAISE EXCEPTION 'Only club admins or people with Finance permission can reconcile entries' USING ERRCODE = '42501';
  END IF;
  IF NOT public.chairman_financial_write_allowed(_club_id) THEN
    RAISE EXCEPTION 'Chairman financial access is view-only' USING ERRCODE = '42501';
  END IF;

  IF _reconciled THEN
    INSERT INTO public.club_journal_reconciliations(club_id, journal_ref, reconciled_by, actor_name, note)
    VALUES (_club_id, _journal_ref, auth.uid(),
            public._ledger_actor_name(_club_id, auth.uid()),
            nullif(btrim(coalesce(_note, '')), ''))
    ON CONFLICT (journal_ref) DO UPDATE
      SET reconciled_at = now(),
          reconciled_by = EXCLUDED.reconciled_by,
          actor_name = EXCLUDED.actor_name,
          note = EXCLUDED.note;
  ELSE
    DELETE FROM public.club_journal_reconciliations
     WHERE journal_ref = _journal_ref AND club_id = _club_id;
  END IF;

  RETURN jsonb_build_object('ok', true, 'reconciled', _reconciled);
END
$function$;

REVOKE EXECUTE ON FUNCTION public.admin_reclassify_bank_contra(uuid, text, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_reclassify_bank_contra(uuid, text, uuid, text) TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.admin_set_journal_reconciliation(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_journal_reconciliation(uuid, boolean, text) TO authenticated, service_role;