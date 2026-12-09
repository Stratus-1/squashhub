CREATE TABLE public.club_renewal_invoice_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  deleted_by uuid,
  deleted_count integer NOT NULL DEFAULT 0
);

GRANT SELECT ON public.club_renewal_invoice_batches TO authenticated;
GRANT ALL ON public.club_renewal_invoice_batches TO service_role;

ALTER TABLE public.club_renewal_invoice_batches ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Finance and fees can view renewal invoice batches"
ON public.club_renewal_invoice_batches FOR SELECT TO authenticated
USING (
  COALESCE(public.is_club_admin_or_permitted(auth.uid(), club_id, 'finance'), false)
  OR COALESCE(public.is_club_admin_or_permitted(auth.uid(), club_id, 'fees'), false)
);

ALTER TABLE public.club_member_fee_payments
  ADD COLUMN invoice_batch_id uuid REFERENCES public.club_renewal_invoice_batches(id) ON DELETE SET NULL;

CREATE INDEX club_member_fee_payments_invoice_batch_idx
  ON public.club_member_fee_payments(invoice_batch_id)
  WHERE invoice_batch_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.generate_member_renewal_invoices(
  p_club_id uuid,
  p_category_ids uuid[] DEFAULT NULL::uuid[],
  p_league_assoc_ids uuid[] DEFAULT NULL::uuid[],
  p_national_body_ids uuid[] DEFAULT NULL::uuid[]
)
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
    SELECT cm.id AS member_id,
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

    SELECT cm.id AS member_id,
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

    SELECT cm.id AS member_id,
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

    SELECT * INTO v_existing
    FROM public.club_member_fee_payments
    WHERE club_member_id = r.member_id
      AND fee_type = 'renewal'
      AND fee_label = r.base_label
      AND season_year = v_season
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
      ELSIF v_existing.invoice_email_sent_at IS NOT NULL THEN
        v_skipped_sent := v_skipped_sent + 1;
      ELSE
        IF v_batch_id IS NULL THEN
          INSERT INTO public.club_renewal_invoice_batches (club_id, created_by)
          VALUES (p_club_id, auth.uid())
          RETURNING id INTO v_batch_id;
        END IF;
        UPDATE public.club_member_fee_payments
           SET amount = r.amount,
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

CREATE OR REPLACE FUNCTION public.delete_renewal_invoice_batch(p_batch_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_club_id uuid;
  v_ids uuid[];
  v_deleted int := 0;
  v_kept int := 0;
BEGIN
  SELECT b.club_id INTO v_club_id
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

REVOKE EXECUTE ON FUNCTION public.delete_renewal_invoice_batch(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.delete_renewal_invoice_batch(uuid) TO authenticated, service_role;
