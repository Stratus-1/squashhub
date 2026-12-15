CREATE SCHEMA auth;
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE TYPE gl_account AS ENUM ('salary_wages','bar_cost_of_sales','bank_current','creditors');
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.user',true),'')::uuid $$;
CREATE FUNCTION chairman_financial_write_allowed(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
CREATE FUNCTION is_club_admin_or_permitted(uuid,uuid,text) RETURNS boolean LANGUAGE sql AS $$ SELECT $1='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid AND $2='11111111-1111-1111-1111-111111111111'::uuid $$;
CREATE FUNCTION has_club_permission(uuid,uuid,text) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
CREATE FUNCTION has_role(uuid,text) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
CREATE TABLE club_bar_settings(club_id uuid PRIMARY KEY,staff_payday int,staff_normal_opening time);
CREATE TABLE bar_counter_devices(id uuid PRIMARY KEY,club_id uuid,label text,active boolean);
CREATE TABLE bar_staff_salaries(club_id uuid,staff_id uuid,pay_basis text,monthly_salary numeric,shift_rate numeric,hourly_rate numeric);
CREATE TABLE bar_staff_attendance(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),club_id uuid,staff_id uuid,paid_start timestamptz,ended_at timestamptz);
CREATE TABLE bar_staff_tip_earnings(club_id uuid,staff_id uuid,amount numeric,status text);
CREATE TABLE bar_tip_payouts(id uuid PRIMARY KEY,club_id uuid,staff_id uuid,staff_name text,amount numeric,method text,actor_user_id uuid);
CREATE TABLE club_journal_entries(club_id uuid,journal_ref uuid,account gl_account,debit numeric,credit numeric,description text,created_at timestamptz,created_by uuid);
CREATE TABLE bar_payroll_runs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),club_id uuid,period date,status text DEFAULT 'pending',created_at timestamptz DEFAULT now(),confirmed_at timestamptz,confirmed_by uuid,attendance_cutoff timestamptz,earned_period date,CONSTRAINT bar_payroll_runs_club_id_period_key UNIQUE(club_id,period));
CREATE TABLE bar_payroll_run_lines(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),run_id uuid,club_id uuid,staff_id uuid,staff_name text,salary numeric DEFAULT 0,tips numeric DEFAULT 0,tip_payout_id uuid,pay_basis text,shifts int,shift_rate numeric,shifts_from timestamptz,calculated_salary numeric,hours numeric,hourly_rate numeric,review jsonb DEFAULT '{}'::jsonb);
CREATE FUNCTION _bar_payroll_since(uuid) RETURNS timestamptz LANGUAGE sql STABLE AS $$ SELECT coalesce((SELECT max(coalesce(attendance_cutoff,confirmed_at)) FROM bar_payroll_runs WHERE club_id=$1 AND status='confirmed'),now()-interval '1 month') $$;
CREATE FUNCTION _bar_payroll_period(uuid) RETURNS date LANGUAGE sql STABLE AS $$ SELECT date_trunc('month',now())::date $$;
CREATE FUNCTION _bar_prepare_payroll_runs() RETURNS integer LANGUAGE sql AS $$ SELECT 0 $$;
CREATE FUNCTION _bar_payroll_expense_month(uuid,timestamptz,timestamptz) RETURNS date LANGUAGE sql AS $$ SELECT date_trunc('month',$3 AT TIME ZONE 'Africa/Johannesburg')::date $$;
CREATE FUNCTION _bar_staff_hours_open(uuid,uuid,timestamptz,timestamptz) RETURNS numeric LANGUAGE sql AS $$ SELECT coalesce(sum(greatest(extract(epoch FROM (least(coalesce(ended_at,$4),$4)-greatest(paid_start,$3))),0)/3600),0) FROM bar_staff_attendance WHERE club_id=$1 AND staff_id=$2 $$;
CREATE FUNCTION _bar_staff_shift_count_open(uuid,uuid,timestamptz,timestamptz) RETURNS integer LANGUAGE sql AS $$ SELECT count(*)::int FROM bar_staff_attendance WHERE club_id=$1 AND staff_id=$2 AND paid_start<$4 AND coalesce(ended_at,$4)>$3 $$;
CREATE OR REPLACE FUNCTION public.bar_prepare_payroll_run_now(_club_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r uuid; v_period date; v_since timestamptz; v_status text;
BEGIN IF NOT public.chairman_financial_write_allowed(_club_id) THEN RAISE EXCEPTION 'Chairman financial access is view-only' USING ERRCODE='42501'; END IF;
  if not coalesce((public.is_club_admin_or_permitted(auth.uid(),_club_id,'bar') or public.has_club_permission(auth.uid(),_club_id,'finance.payroll') or public.has_role(auth.uid(),'admin')),false) then
    raise exception 'Bar or finance permission required';
  end if;
  perform pg_advisory_xact_lock(hashtext('bar_cash_up:'||_club_id));
  v_period := public._bar_payroll_period(_club_id);
  select id, status into r, v_status from bar_payroll_runs where club_id=_club_id and period=v_period;
if v_status = 'confirmed' then raise exception 'This month''s payout has already been processed'; end if;
  
  if r is not null then return r; end if;
  v_since := public._bar_payroll_since(_club_id);
  insert into bar_payroll_runs(club_id,period,attendance_cutoff) values(_club_id,v_period,now()) returning id into r;
  insert into bar_payroll_run_lines(run_id,club_id,staff_id,staff_name,salary,tips,pay_basis,shifts,shift_rate,shifts_from,calculated_salary,hours,hourly_rate)
  select r,x.club_id,x.id,x.label,x.pay,x.tips,x.basis,x.shifts,x.rate,v_since,x.pay,x.hours,x.hourly_rate from (
   select d.club_id,d.id,d.label,coalesce(sal.pay_basis,'monthly') basis,
     case when sal.pay_basis='shift' then public._bar_staff_shift_count_open(d.club_id,d.id,v_since,now()) end shifts,
     case when sal.pay_basis='shift' then sal.shift_rate end rate,
     public._bar_staff_hours_open(d.club_id,d.id,v_since,now()) hours, sal.hourly_rate,
     case when sal.pay_basis='hourly' then round(sal.hourly_rate*public._bar_staff_hours_open(d.club_id,d.id,v_since,now()),2)
          when sal.pay_basis='shift' then round(sal.shift_rate*public._bar_staff_shift_count_open(d.club_id,d.id,v_since,now()),2)
          else coalesce(sal.monthly_salary,0) end pay,
     greatest(coalesce(t.a,0)-coalesce(p.a,0),0) tips
   from bar_counter_devices d left join bar_staff_salaries sal on sal.club_id=d.club_id and sal.staff_id=d.id
   left join(select bt.staff_id,sum(bt.amount) a from bar_staff_tip_earnings bt where bt.club_id=_club_id and bt.status='earned' group by bt.staff_id)t on t.staff_id=d.id
   left join(select bp.staff_id,sum(bp.amount) a from bar_tip_payouts bp where bp.club_id=_club_id group by bp.staff_id)p on p.staff_id=d.id
   where d.club_id=_club_id and d.active and nullif(btrim(d.label),'') is not null) x
  where x.pay>0 or x.tips>0 or (x.basis='shift' and coalesce(x.rate,0)>0) or (x.basis='hourly' and coalesce(x.hourly_rate,0)>0);
  return r;
end $function$;
CREATE OR REPLACE FUNCTION public._bar_payroll_post(_club uuid, _ref uuid, _account gl_account, _amount numeric, _description text, _earned date, _paid timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$;
CREATE OR REPLACE FUNCTION public.bar_confirm_payroll_run(_run_id uuid, _lines jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ DECLARE run bar_payroll_runs;l jsonb;row bar_payroll_run_lines;balance numeric;payout uuid;v_earned date; BEGIN IF NOT public.chairman_financial_write_allowed((SELECT club_id FROM public.bar_payroll_runs WHERE id=_run_id)) THEN RAISE EXCEPTION 'Chairman financial access is view-only' USING ERRCODE='42501'; END IF; SELECT * INTO run FROM bar_payroll_runs WHERE id=_run_id FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'Payroll run not found'; END IF; IF NOT coalesce((public.is_club_admin_or_permitted(auth.uid(),run.club_id,'bar') OR public.has_club_permission(auth.uid(),run.club_id,'finance.payroll') OR public.has_role(auth.uid(),'admin')),false) THEN RAISE EXCEPTION 'Bar or finance permission required'; END IF; IF run.status='confirmed' THEN RETURN; END IF; PERFORM pg_advisory_xact_lock(hashtext('bar_cash_up:'||run.club_id));  IF EXISTS(SELECT 1 FROM bar_staff_attendance WHERE club_id=run.club_id AND ended_at IS NULL AND paid_start<coalesce(run.attendance_cutoff,run.created_at)) THEN RAISE EXCEPTION 'Close unfinished attendance before confirming payroll'; END IF; IF _lines IS NULL OR jsonb_typeof(_lines)<>'array' THEN RAISE EXCEPTION 'Lines are required'; END IF; 
v_earned := coalesce((_lines->0->>'earned_period')::date, run.earned_period, public._bar_payroll_expense_month(run.club_id,(SELECT min(shifts_from) FROM public.bar_payroll_run_lines WHERE run_id=run.id),coalesce(run.attendance_cutoff,run.created_at)));
IF v_earned <> date_trunc('month',v_earned)::date OR v_earned > date_trunc('month',now() AT TIME ZONE 'Africa/Johannesburg')::date THEN RAISE EXCEPTION 'Choose a valid month worked, not a future month'; END IF;
IF EXISTS (SELECT 1 FROM jsonb_array_elements(_lines) x WHERE x ? 'earned_period' AND (x->>'earned_period')::date IS DISTINCT FROM v_earned) THEN RAISE EXCEPTION 'All payroll lines must have the same month worked'; END IF;
FOR l IN SELECT * FROM jsonb_array_elements(_lines) LOOP
 SELECT * INTO row FROM bar_payroll_run_lines WHERE id=(l->>'id')::uuid AND run_id=run.id FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'Unknown payroll line'; END IF; IF coalesce((l->>'salary')::numeric,-1)<0 OR (l->>'salary')::numeric<>round((l->>'salary')::numeric,2) OR coalesce((l->>'tips')::numeric,-1)<0 OR (l->>'tips')::numeric<>round((l->>'tips')::numeric,2) THEN RAISE EXCEPTION 'Invalid amount for %',row.staff_name; END IF; SELECT coalesce((SELECT sum(amount) FROM bar_staff_tip_earnings WHERE club_id=run.club_id AND staff_id=row.staff_id AND status='earned'),0)-coalesce((SELECT sum(amount) FROM bar_tip_payouts WHERE club_id=run.club_id AND staff_id=row.staff_id),0) INTO balance; IF (l->>'tips')::numeric>balance THEN RAISE EXCEPTION 'Tips for % exceed unpaid tips',row.staff_name; END IF; 
IF l ? 'quantity' OR l ? 'rate' THEN
 IF coalesce(l->>'quantity','') !~ '^\d{1,7}(\.\d{1,2})?$' OR coalesce(l->>'rate','') !~ '^\d{1,7}(\.\d{1,2})?$' OR (row.pay_basis='shift' AND (l->>'quantity')::numeric<>trunc((l->>'quantity')::numeric)) THEN RAISE EXCEPTION 'Invalid hours, shifts or rate for %',row.staff_name; END IF;
 UPDATE bar_payroll_run_lines SET review=jsonb_build_object('original',jsonb_build_object('hours',row.hours,'shifts',row.shifts,'rate',CASE WHEN row.pay_basis='hourly' THEN row.hourly_rate WHEN row.pay_basis='shift' THEN row.shift_rate ELSE row.salary END,'salary',row.salary,'tips',row.tips,'calculated_salary',row.calculated_salary),'approved',jsonb_build_object('quantity',(l->>'quantity')::numeric,'rate',(l->>'rate')::numeric,'salary',(l->>'salary')::numeric,'tips',(l->>'tips')::numeric,'total',(l->>'salary')::numeric+(l->>'tips')::numeric),'by',auth.uid(),'at',now()) WHERE id=row.id;
END IF;
UPDATE bar_payroll_run_lines SET salary=(l->>'salary')::numeric,tips=(l->>'tips')::numeric WHERE id=row.id;
 END LOOP; FOR row IN SELECT * FROM bar_payroll_run_lines WHERE run_id=run.id AND (salary>0 OR tips>0) LOOP IF row.tips>0 THEN payout:=gen_random_uuid(); INSERT INTO bar_tip_payouts(id,club_id,staff_id,staff_name,amount,method,actor_user_id) VALUES(payout,run.club_id,row.staff_id,row.staff_name,row.tips,'salary',auth.uid()); PERFORM public._bar_payroll_post(run.club_id,payout,'bar_cost_of_sales',row.tips,'Tips paid — '||row.staff_name,v_earned,now()); UPDATE bar_payroll_run_lines SET tip_payout_id=payout WHERE id=row.id; END IF; IF row.salary>0 THEN PERFORM public._bar_payroll_post(run.club_id,row.id,'salary_wages',row.salary,'Salary — '||row.staff_name,v_earned,now()); END IF; END LOOP; UPDATE bar_payroll_runs SET earned_period=v_earned,status='confirmed',confirmed_at=now(),confirmed_by=auth.uid() WHERE id=run.id; END $function$;
CREATE OR REPLACE FUNCTION public.bar_staff_pay_overview(_club_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ declare v_since timestamptz; begin
 if not coalesce((public.is_club_admin_or_permitted(auth.uid(),_club_id,'bar') or public.has_club_permission(auth.uid(),_club_id,'finance.payroll') or public.has_role(auth.uid(),'admin')),false) then raise exception 'Bar or finance permission required'; end if;
 v_since:=public._bar_payroll_since(_club_id);
 return (select jsonb_build_object('suggested_earned_period',public._bar_payroll_expense_month(_club_id,v_since,now()),'payday',s.staff_payday,'shifts_since',v_since,'opening',s.staff_normal_opening,
  'staff',coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'name',d.label,'pay_basis',coalesce(sal.pay_basis,'monthly'),'salary',coalesce(sal.monthly_salary,0),'shift_rate',coalesce(sal.shift_rate,0),'hourly_rate',coalesce(sal.hourly_rate,0),'hours',public._bar_staff_hours_open(_club_id,d.id,v_since,now()),'shifts',public._bar_staff_shift_count_open(_club_id,d.id,v_since,now()),'earned',coalesce(t.a,0),'paid',coalesce(p.a,0),'remaining',coalesce(t.a,0)-coalesce(p.a,0)) order by d.label)
    from bar_counter_devices d left join bar_staff_salaries sal on sal.club_id=d.club_id and sal.staff_id=d.id
    left join(select bt.staff_id,sum(bt.amount) a from bar_staff_tip_earnings bt where bt.club_id=_club_id and bt.status='earned' group by bt.staff_id)t on t.staff_id=d.id
    left join(select bp.staff_id,sum(bp.amount) a from bar_tip_payouts bp where bp.club_id=_club_id group by bp.staff_id)p on p.staff_id=d.id
    where d.club_id=_club_id and (d.active or t.a is not null or p.a is not null)),'[]'::jsonb),
  'pending_run',(select jsonb_build_object('id',run.id,'period',run.period,'earned_period',coalesce(run.earned_period,CASE WHEN run.status='pending' THEN public._bar_payroll_expense_month(run.club_id,(SELECT min(shifts_from) FROM public.bar_payroll_run_lines WHERE run_id=run.id),coalesce(run.attendance_cutoff,run.created_at)) ELSE run.period END),'lines',coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'staff_id',l.staff_id,'name',l.staff_name,'review',l.review,'salary',l.salary,'tips',l.tips,'hours',l.hours,'hourly_rate',l.hourly_rate,'pay_basis',l.pay_basis,'shifts',l.shifts,'shift_rate',l.shift_rate,'shifts_from',l.shifts_from,'calculated_salary',l.calculated_salary) order by l.staff_name) from bar_payroll_run_lines l where l.run_id=run.id),'[]'::jsonb)) from bar_payroll_runs run where run.club_id=_club_id and run.status='pending' order by run.created_at desc,run.id limit 1),
  'confirmed_runs',coalesce((select jsonb_agg(jsonb_build_object('id',run.id,'period',run.period,'earned_period',coalesce(run.earned_period,CASE WHEN run.status='pending' THEN public._bar_payroll_expense_month(run.club_id,(SELECT min(shifts_from) FROM public.bar_payroll_run_lines WHERE run_id=run.id),coalesce(run.attendance_cutoff,run.created_at)) ELSE run.period END),'confirmed_at',run.confirmed_at,'lines',(select coalesce(jsonb_agg(jsonb_build_object('name',l.staff_name,'review',l.review,'salary',l.salary,'tips',l.tips,'hours',l.hours,'hourly_rate',l.hourly_rate,'pay_basis',l.pay_basis,'shifts',l.shifts,'shift_rate',l.shift_rate,'calculated_salary',l.calculated_salary) order by l.staff_name),'[]'::jsonb) from bar_payroll_run_lines l where l.run_id=run.id)) order by run.confirmed_at desc,run.id) from (select * from bar_payroll_runs where club_id=_club_id and status='confirmed' order by confirmed_at desc,id limit 6) run),'[]'::jsonb))
 from club_bar_settings s where s.club_id=_club_id); end $function$;
