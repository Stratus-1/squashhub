CREATE OR REPLACE FUNCTION public._journal_entry_audit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _note text := nullif(current_setting('app.ledger_note', true), '');
  _old_row jsonb;
  _unsent_invoice boolean := false;
BEGIN
  IF TG_OP = 'DELETE' THEN
    -- Capture the invoice state while its fee row still exists; never infer it
    -- from a missing fee after deletion. Paid/part-paid invoices stay visible.
    SELECT EXISTS (
      SELECT 1 FROM public.club_member_fee_payments f
      JOIN public.club_members cm ON cm.id = f.club_member_id
      WHERE f.id = OLD.fee_payment_id AND cm.club_id = OLD.club_id
        AND f.invoice_issued_at IS NOT NULL
        AND f.invoice_email_sent_at IS NULL AND f.paid = false
        AND OLD.transaction_id IS NULL
        AND OLD.description LIKE 'Fee raised:%'
        AND NOT EXISTS (
          SELECT 1 FROM public.club_journal_entries receipt
          WHERE receipt.club_id = OLD.club_id AND receipt.fee_payment_id = f.id
            AND receipt.account = 'debtors' AND receipt.credit > 0
        )
    ) INTO _unsent_invoice;
    _old_row := to_jsonb(OLD);
    IF _unsent_invoice THEN
      _old_row := _old_row || jsonb_build_object('deleted_unsent_invoice', true);
    END IF;
    INSERT INTO public.club_journal_entry_changes(club_id, entry_id, journal_ref, club_member_id, action, actor_user_id, old_row, note)
    VALUES (OLD.club_id, OLD.id, OLD.journal_ref, OLD.club_member_id, 'delete', auth.uid(), _old_row, _note);
    RETURN OLD;
  END IF;
  IF (OLD.account, OLD.debit, OLD.credit, OLD.description, OLD.club_member_id, OLD.custom_account_id, OLD.created_at, OLD.journal_ref)
     IS DISTINCT FROM
     (NEW.account, NEW.debit, NEW.credit, NEW.description, NEW.club_member_id, NEW.custom_account_id, NEW.created_at, NEW.journal_ref) THEN
    INSERT INTO public.club_journal_entry_changes(club_id, entry_id, journal_ref, club_member_id, action, actor_user_id, old_row, new_row, note)
    VALUES (NEW.club_id, NEW.id, NEW.journal_ref, COALESCE(NEW.club_member_id, OLD.club_member_id), 'edit', auth.uid(), to_jsonb(OLD), to_jsonb(NEW), _note);
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public._journal_entry_audit() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.club_ledger_audit_trail(p_club_id uuid)
RETURNS TABLE (kind text, entry_id uuid, journal_ref uuid, club_member_id uuid, row_data jsonb, new_data jsonb, actor_name text, changed_at timestamptz, note text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_club_id IS NULL OR NOT (p_club_id IN (SELECT public.journal_read_club_ids())) THEN
    RAISE EXCEPTION 'Not authorised' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT CASE c.action WHEN 'delete' THEN 'deleted' ELSE 'edited' END,
         c.entry_id, c.journal_ref, c.club_member_id, c.old_row, c.new_row,
         public._ledger_actor_name(c.club_id, c.actor_user_id), c.changed_at, c.note
  FROM public.club_journal_entry_changes c
  WHERE c.club_id = p_club_id
    AND NOT (c.action = 'delete' AND (
      COALESCE(c.old_row->>'deleted_unsent_invoice', 'false') = 'true'
      OR (
        c.old_row->>'fee_payment_id' IS NOT NULL
        AND c.old_row->>'transaction_id' IS NULL
        AND c.old_row->>'description' LIKE 'Fee raised: Renewal Fees%'
        -- The batch writer deletes only unsent, unpaid renewals atomically.
        -- Its exact transaction timestamp is proof for historical deletions.
        AND EXISTS (
          SELECT 1 FROM public.club_renewal_invoice_batches b
          WHERE b.club_id = c.club_id AND b.deleted_at = c.changed_at
            AND b.deleted_count > 0
            AND b.deleted_by IS NOT DISTINCT FROM c.actor_user_id
        )
      )
    ))
  UNION ALL
  SELECT 'reversed', NULL::uuid, r.orig_ref, NULL::uuid,
         jsonb_build_object('reversal_journal_ref', r.rev_ref), NULL::jsonb,
         public._ledger_actor_name(p_club_id, COALESCE(r.created_by, a.actor_user_id)),
         r.rev_at, a.note
  FROM (
    SELECT j.reverses_journal_ref AS orig_ref, j.journal_ref AS rev_ref,
           min(j.created_at) AS rev_at, (array_agg(j.created_by) FILTER (WHERE j.created_by IS NOT NULL))[1] AS created_by
    FROM public.club_journal_entries j
    WHERE j.club_id = p_club_id AND j.reverses_journal_ref IS NOT NULL
    GROUP BY j.reverses_journal_ref, j.journal_ref
  ) r
  LEFT JOIN LATERAL (
    SELECT l.actor_user_id, l.note FROM public.ledger_audit_log l
    WHERE l.club_id = p_club_id AND l.journal_ref = r.orig_ref AND l.action = 'reverse'
    ORDER BY l.created_at DESC LIMIT 1
  ) a ON true;
END $$;
REVOKE ALL ON FUNCTION public.club_ledger_audit_trail(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.club_ledger_audit_trail(uuid) TO authenticated;