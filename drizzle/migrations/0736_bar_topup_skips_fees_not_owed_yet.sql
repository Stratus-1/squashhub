DO $mig$
DECLARE v_def text; v_old text; v_new text;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_def FROM pg_proc p
   WHERE p.proname = 'bar_counter_topup_member' AND p.pronamespace = 'public'::regnamespace;
  v_old := 'WHERE club_member_id = m.id AND paid = false AND amount > 0 ORDER BY created_at ASC FOR UPDATE';
  v_new := 'WHERE club_member_id = m.id AND paid = false AND amount > 0
        -- A top-up is spending money: never pay ahead on an invoice not yet due or a renewal period not started.
        AND NOT (invoice_issued_at IS NOT NULL AND invoice_due_date > (now() AT TIME ZONE ''Africa/Johannesburg'')::date)
        AND NOT COALESCE(invoice_renewal_date > (now() AT TIME ZONE ''Africa/Johannesburg'')::date, false)
      ORDER BY created_at ASC FOR UPDATE';
  IF v_def IS NULL OR position(v_old IN v_def) = 0 THEN
    RAISE EXCEPTION 'bar_counter_topup_member: expected fee loop not found';
  END IF;
  EXECUTE replace(v_def, v_old, v_new);
END
$mig$;