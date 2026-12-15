CREATE OR REPLACE FUNCTION public._bar_monthly_pay_suggestion(_club uuid,_staff uuid,_earned date,_salary numeric) RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT CASE WHEN EXISTS(SELECT 1 FROM public.bar_payroll_runs r JOIN public.bar_payroll_run_lines l ON l.run_id=r.id WHERE r.club_id=_club AND r.status='confirmed' AND coalesce(r.earned_period,date_trunc('month',r.period)::date)=_earned AND l.staff_id=_staff AND coalesce(l.pay_basis,'monthly')='monthly' AND l.salary>0) THEN 0 ELSE coalesce(_salary,0) END $$;
REVOKE EXECUTE ON FUNCTION public._bar_monthly_pay_suggestion(uuid,uuid,date,numeric) FROM public,anon,authenticated;
DO $patch$
DECLARE def text; before_text text;
BEGIN
 def:=pg_get_functiondef('public.bar_prepare_payroll_run_now(uuid)'::regprocedure);
 before_text:='else coalesce(sal.monthly_salary,0) end pay,';
 IF strpos(def,before_text)=0 THEN RAISE EXCEPTION 'Monthly salary calculation changed'; END IF;
 def:=replace(def,before_text,'else public._bar_monthly_pay_suggestion(d.club_id,d.id,public._bar_payroll_expense_month(_club_id,v_since,now()),sal.monthly_salary) end pay,');
 EXECUTE def;
 def:=pg_get_functiondef('public.bar_staff_pay_overview(uuid)'::regprocedure);
 before_text:='''salary'',coalesce(sal.monthly_salary,0),';
 IF strpos(def,before_text)=0 THEN RAISE EXCEPTION 'Monthly salary overview changed'; END IF;
 def:=replace(def,before_text,'''salary'',coalesce(sal.monthly_salary,0),''monthly_paid_months'',coalesce((SELECT jsonb_agg(DISTINCT to_char(coalesce(pr.earned_period,pr.period),''YYYY-MM'')) FROM public.bar_payroll_runs pr JOIN public.bar_payroll_run_lines pl ON pl.run_id=pr.id WHERE pr.club_id=_club_id AND pr.status=''confirmed'' AND pl.staff_id=d.id AND coalesce(pl.pay_basis,''monthly'')=''monthly'' AND pl.salary>0),''[]''::jsonb),');
 EXECUTE def;
END $patch$;