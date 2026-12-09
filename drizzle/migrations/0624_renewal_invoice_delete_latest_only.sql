CREATE OR REPLACE FUNCTION public.delete_renewal_invoice_batch(p_batch_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_club_id uuid;
  v_created_at timestamptz;
  v_ids uuid[];
  v_deleted int := 0;
  v_kept int := 0;
BEGIN
  SELECT b.club_id, b.created_at INTO v_club_id, v_created_at
  FROM public.club_renewal_invoice_batches b
  WHERE b.id = p_batch_id
  FOR UPDATE;

  IF v_club_id IS NULL THEN
    RAISE EXCEPTION 'Invoice batch not found' USING ERRCODE='P0002';
  END IF;
  IF NOT public.chairman_financial_write_allowed(v_club_id) THEN
    RAISE EXCEPTION 'Chairman financial access is view-only' USING ERRCODE='42501';
  END IF;
  IF auth.uid() IS NOT NULL
     AND NOT COALESCE(public.is_club_admin_or_permitted(auth.uid(), v_club_id, 'finance'), false)
     AND NOT COALESCE(public.is_club_admin_or_permitted(auth.uid(), v_club_id, 'fees'), false) THEN
    RAISE EXCEPTION 'You are not allowed to delete invoices for this club' USING ERRCODE='42501';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.club_renewal_invoice_batches b
    WHERE b.club_id = v_club_id AND b.created_at > v_created_at
  ) THEN
    RAISE EXCEPTION 'Only the newest invoice batch can be deleted; older batches stay in Archive';
  END IF;

  SELECT array_agg(f.id) INTO v_ids
  FROM public.club_member_fee_payments f
  JOIN public.club_members cm ON cm.id = f.club_member_id
  WHERE f.invoice_batch_id = p_batch_id
    AND cm.club_id = v_club_id
    AND f.fee_type = 'renewal'
    AND f.paid = false
    AND f.invoice_email_sent_at IS NULL;

  IF v_ids IS NULL OR cardinality(v_ids) = 0 THEN
    RAISE EXCEPTION 'There are no unsent, unpaid invoices to delete in this batch';
  END IF;

  DELETE FROM public.club_journal_entries
  WHERE fee_payment_id = ANY(v_ids);

  DELETE FROM public.club_member_fee_payments
  WHERE id = ANY(v_ids)
    AND paid = false
    AND invoice_email_sent_at IS NULL;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  SELECT count(*) INTO v_kept
  FROM public.club_member_fee_payments
  WHERE invoice_batch_id = p_batch_id;

  UPDATE public.club_renewal_invoice_batches
  SET deleted_at = now(),
      deleted_by = auth.uid(),
      deleted_count = deleted_count + v_deleted
  WHERE id = p_batch_id;

  RETURN jsonb_build_object('deleted', v_deleted, 'kept', v_kept);
END;
$function$;
