CREATE OR REPLACE FUNCTION public.member_recurring_arrears(_club_member_id uuid, _as_of date DEFAULT (now() AT TIME ZONE 'Africa/Johannesburg')::date)
RETURNS numeric LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $fn$
DECLARE v_club uuid; v_expected numeric:=0; v_received numeric:=0; v_start timestamptz; m record; month_start date; due date; begin_day date; n int;
BEGIN
 SELECT club_id INTO v_club FROM public.club_members WHERE id=_club_member_id;
 FOR m IN SELECT * FROM public.stitch_mandates WHERE club_id=v_club AND club_member_id=_club_member_id AND status='active' AND frequency='monthly' AND suspended_at IS NULL AND authorised_at IS NOT NULL LOOP
  begin_day:=(m.authorised_at AT TIME ZONE 'Africa/Johannesburg')::date;
  IF begin_day>_as_of THEN CONTINUE; END IF;
  v_start:=LEAST(v_start,m.created_at);
  v_expected:=v_expected+COALESCE(m.initial_amount_cents,m.max_amount_cents,0)/100.0;
  n:=0;
  FOR month_start IN SELECT d::date FROM generate_series(date_trunc('month',begin_day)::date,date_trunc('month',_as_of)::date,interval '1 month') d LOOP
   due:=month_start+LEAST(GREATEST(COALESCE(m.debit_day,1),1),extract(day FROM month_start+interval '1 month - 1 day')::int)-1;
   IF due>begin_day AND due<=_as_of THEN n:=n+1; END IF;
  END LOOP;
  IF m.months_total IS NOT NULL THEN n:=LEAST(n,GREATEST(m.months_total-1,0)); END IF;
  v_expected:=v_expected+n*COALESCE(m.max_amount_cents,0)/100.0;
 END LOOP;
 IF v_start IS NULL THEN RETURN 0; END IF;
 SELECT COALESCE(sum(e.debit-e.credit),0) INTO v_received FROM public.club_journal_entries e
 WHERE e.club_id=v_club AND e.club_member_id=_club_member_id AND e.account IN ('bank_current','bank','cash')
   AND e.created_at>=v_start AND (e.created_at AT TIME ZONE 'Africa/Johannesburg')::date<=_as_of
   AND EXISTS(SELECT 1 FROM public.club_journal_entries x WHERE x.club_id=v_club AND x.club_member_id=_club_member_id AND x.journal_ref=e.journal_ref AND x.account IN ('debtors','member_credits'));
 RETURN GREATEST(round(v_expected-v_received,2),0);
END $fn$;
REVOKE ALL ON FUNCTION public.member_recurring_arrears(uuid,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.member_recurring_arrears(uuid,date) TO service_role;
CREATE OR REPLACE FUNCTION public.member_account_gate(_club_member_id uuid, _extra numeric DEFAULT 0)
RETURNS TABLE(current_owing numeric,allowance numeric,projected_owing numeric,shortfall numeric)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $fn$
DECLARE v_club uuid;v_owing numeric;v_allow numeric:=0;v_mandate boolean;v_future numeric:=0;
BEGIN
 SELECT club_id INTO v_club FROM club_members WHERE id=_club_member_id;
 IF v_club IS NULL THEN RAISE EXCEPTION 'Member not found';END IF;
 SELECT COALESCE(sum(COALESCE(debit,0)-COALESCE(credit,0)),0) INTO v_owing FROM club_journal_entries WHERE club_member_id=_club_member_id AND club_id=v_club AND account IN ('debtors','member_credits');
 SELECT EXISTS(SELECT 1 FROM stitch_mandates WHERE club_member_id=_club_member_id AND club_id=v_club AND status='active' AND frequency='monthly' AND suspended_at IS NULL) INTO v_mandate;
 SELECT COALESCE(sum(f.amount),0) INTO v_future FROM club_member_fee_payments f JOIN club_members cm ON cm.id=f.club_member_id
 WHERE cm.club_id=v_club AND f.paid=false AND f.invoice_issued_at IS NOT NULL AND f.invoice_due_date>(now() AT TIME ZONE 'Africa/Johannesburg')::date
 AND (f.club_member_id=_club_member_id OR f.paid_by_member_id=_club_member_id);
 IF v_mandate THEN
  SELECT COALESCE(sum(f.amount),0) INTO v_allow FROM club_member_fee_payments f JOIN club_members cm ON cm.id=f.club_member_id
  WHERE cm.club_id=v_club AND f.paid=false AND (f.club_member_id=_club_member_id OR f.paid_by_member_id=_club_member_id);
  v_allow:=GREATEST(v_future,v_allow-public.member_recurring_arrears(_club_member_id));
 ELSE v_allow:=v_future; END IF;
 v_allow:=v_allow+public.member_credit_allowed(_club_member_id);
 current_owing:=round(v_owing,2);allowance:=round(v_allow,2);projected_owing:=round(v_owing+COALESCE(_extra,0),2);shortfall:=GREATEST(round(v_owing+COALESCE(_extra,0)-v_allow,2),0);RETURN NEXT;
END $fn$;
DO $patch$
DECLARE def text;
BEGIN
 SELECT pg_get_functiondef('public.member_outstanding_breakdown(uuid)'::regprocedure) INTO def;
 IF position('SELECT COALESCE(sum(greatest(0, total_amount - amount_collected)),0)' IN def)=0 THEN RAISE EXCEPTION 'Outstanding-plan function changed; inspect before patching'; END IF;
 def:=replace(def,'  SELECT COALESCE(sum(greatest(0, total_amount - amount_collected)),0)', '  v_fee_plan := GREATEST(v_fee_plan - public.member_recurring_arrears(p_club_member_id), 0);' || E'\n\n' || '  SELECT COALESCE(sum(greatest(0, total_amount - amount_collected)),0)');
 EXECUTE def;
END $patch$;