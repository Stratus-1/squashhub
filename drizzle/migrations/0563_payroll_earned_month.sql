ALTER TABLE public.bar_payroll_runs ADD COLUMN earned_period date;
ALTER TABLE public.bar_payroll_runs ADD CONSTRAINT bar_payroll_earned_month CHECK (earned_period IS NULL OR earned_period = date_trunc('month', earned_period)::date);
COMMENT ON COLUMN public.bar_payroll_runs.earned_period IS 'Reviewed month worked; NULL preserves historical payout labels. Never changes payout cycle/idempotency.';
CREATE OR REPLACE FUNCTION public._bar_payroll_expense_month(_club uuid, _since timestamptz, _cutoff timestamptz)
RETURNS date LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO public AS $$
SELECT date_trunc('month', coalesce((SELECT max(paid_start) AT TIME ZONE 'Africa/Johannesburg' FROM public.bar_staff_attendance WHERE club_id=_club AND paid_start >= _since AND paid_start < _cutoff), (_cutoff AT TIME ZONE 'Africa/Johannesburg') - interval '1 day'))::date;
$$;
REVOKE ALL ON FUNCTION public._bar_payroll_expense_month(uuid,timestamptz,timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._bar_payroll_expense_month(uuid,timestamptz,timestamptz) TO service_role;
CREATE OR REPLACE FUNCTION public._bar_payroll_post(_club uuid, _ref uuid, _account public.gl_account, _amount numeric, _description text, _earned date, _paid timestamptz)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO public AS $$
DECLARE expense_at timestamptz;
BEGIN
IF _amount <= 0 THEN RAISE EXCEPTION 'Payroll amount must be positive'; END IF;
IF _account NOT IN ('salary_wages','bar_cost_of_sales') THEN RAISE EXCEPTION 'Invalid payroll expense account'; END IF;
IF _earned IS NULL OR _earned <> date_trunc('month',_earned)::date OR _earned > date_trunc('month',_paid AT TIME ZONE 'Africa/Johannesburg')::date THEN RAISE EXCEPTION 'Invalid payroll expense month'; END IF;
IF _earned = date_trunc('month', _paid AT TIME ZONE 'Africa/Johannesburg')::date THEN
INSERT INTO public.club_journal_entries(club_id,journal_ref,account,debit,credit,description,created_at,created_by) VALUES (_club,_ref,_account,_amount,0,_description,_paid,auth.uid()),(_club,_ref,'bank_current',0,_amount,_description,_paid,auth.uid());
ELSE
expense_at := ((_earned + interval '1 month')::timestamp - interval '1 second') AT TIME ZONE 'Africa/Johannesburg';
INSERT INTO public.club_journal_entries(club_id,journal_ref,account,debit,credit,description,created_at,created_by) VALUES (_club,_ref,_account,_amount,0,_description,expense_at,auth.uid()),(_club,_ref,'creditors',0,_amount,'Payroll owed — '||_description,expense_at,auth.uid()),(_club,_ref,'creditors',_amount,0,'Payroll settled — '||_description,_paid,auth.uid()),(_club,_ref,'bank_current',0,_amount,_description,_paid,auth.uid());
END IF;
END;
$$;
REVOKE ALL ON FUNCTION public._bar_payroll_post(uuid,uuid,public.gl_account,numeric,text,date,timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._bar_payroll_post(uuid,uuid,public.gl_account,numeric,text,date,timestamptz) TO service_role;
DO $migration$
DECLARE def text; needle text;
BEGIN
SELECT pg_get_functiondef('public.bar_confirm_payroll_run(uuid,jsonb)'::regprocedure) INTO def;
needle := 'balance numeric;payout uuid;';
IF strpos(def,needle)=0 THEN RAISE EXCEPTION 'Payroll declaration mismatch'; END IF;
def := replace(def,needle,'balance numeric;payout uuid;v_earned date;');
needle := 'FOR l IN SELECT * FROM jsonb_array_elements(_lines) LOOP';
IF strpos(def,needle)=0 THEN RAISE EXCEPTION 'Payroll validation mismatch'; END IF;
def := replace(def,needle,$body$
v_earned := coalesce((_lines->0->>'earned_period')::date, run.earned_period, public._bar_payroll_expense_month(run.club_id,(SELECT min(shifts_from) FROM public.bar_payroll_run_lines WHERE run_id=run.id),coalesce(run.attendance_cutoff,run.created_at)));
IF v_earned <> date_trunc('month',v_earned)::date OR v_earned > date_trunc('month',now() AT TIME ZONE 'Africa/Johannesburg')::date THEN RAISE EXCEPTION 'Choose a valid month worked, not a future month'; END IF;
IF EXISTS (SELECT 1 FROM jsonb_array_elements(_lines) x WHERE x ? 'earned_period' AND (x->>'earned_period')::date IS DISTINCT FROM v_earned) THEN RAISE EXCEPTION 'All payroll lines must have the same month worked'; END IF;
FOR l IN SELECT * FROM jsonb_array_elements(_lines) LOOP
$body$);
needle := 'INSERT INTO club_journal_entries(club_id,journal_ref,account,debit,credit,description) VALUES(run.club_id,payout,''bar_cost_of_sales'',row.tips,0,''Tips paid — ''||row.staff_name),(run.club_id,payout,''bank_current'',0,row.tips,''Tips paid — ''||row.staff_name);';
IF strpos(def,needle)=0 THEN RAISE EXCEPTION 'Payroll tips posting mismatch'; END IF;
def := replace(def,needle,'PERFORM public._bar_payroll_post(run.club_id,payout,''bar_cost_of_sales'',row.tips,''Tips paid — ''||row.staff_name,v_earned,now());');
needle := 'INSERT INTO club_journal_entries(club_id,journal_ref,account,debit,credit,description) VALUES(run.club_id,row.id,''salary_wages'',row.salary,0,''Salary — ''||row.staff_name),(run.club_id,row.id,''bank_current'',0,row.salary,''Salary — ''||row.staff_name);';
IF strpos(def,needle)=0 THEN RAISE EXCEPTION 'Payroll salary posting mismatch'; END IF;
def := replace(def,needle,'PERFORM public._bar_payroll_post(run.club_id,row.id,''salary_wages'',row.salary,''Salary — ''||row.staff_name,v_earned,now());');
def := replace(def,'SET status=''confirmed'',confirmed_at=now()','SET earned_period=v_earned,status=''confirmed'',confirmed_at=now()');
EXECUTE def;
SELECT pg_get_functiondef('public.bar_staff_pay_overview(uuid)'::regprocedure) INTO def;
needle := '''payday'',s.staff_payday';
IF strpos(def,needle)=0 THEN RAISE EXCEPTION 'Payroll overview settings mismatch'; END IF;
def := replace(def,needle,'''suggested_earned_period'',public._bar_payroll_expense_month(_club_id,v_since,now()),''payday'',s.staff_payday');
needle := '''period'',run.period';
IF strpos(def,needle)=0 THEN RAISE EXCEPTION 'Payroll overview run mismatch'; END IF;
def := replace(def,needle,'''period'',run.period,''earned_period'',coalesce(run.earned_period,CASE WHEN run.status=''pending'' THEN public._bar_payroll_expense_month(run.club_id,(SELECT min(shifts_from) FROM public.bar_payroll_run_lines WHERE run_id=run.id),coalesce(run.attendance_cutoff,run.created_at)) ELSE run.period END)');
EXECUTE def;
END;
$migration$;