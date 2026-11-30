CREATE OR REPLACE FUNCTION public._bar_payroll_period(_club_id uuid)
 RETURNS date LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
declare v_today date := (now() at time zone 'Africa/Johannesburg')::date;
  v_month date := date_trunc('month', v_today)::date; v_payday int; v_payday_date date; v_last int;
begin
  -- A run confirmed before this month's payday was a catch-up for the previous cycle;
  -- the payday cycle then uses the payday date as its own period key.
  select staff_payday into v_payday from club_bar_settings where club_id=_club_id;
  if v_payday is null then return v_month; end if;
  v_last := extract(day from (v_month + interval '1 month' - interval '1 day'))::int;
  v_payday_date := v_month + (least(v_payday, v_last) - 1);
  if v_today >= v_payday_date and exists (select 1 from bar_payroll_runs where club_id=_club_id and period=v_month
       and status='confirmed' and (created_at at time zone 'Africa/Johannesburg')::date < v_payday_date) then
    return v_payday_date;
  end if;
  return v_month;
end $f$;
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
CREATE OR REPLACE FUNCTION public._bar_prepare_payroll_runs()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ declare s record;r uuid;v_today date;v_period date;v_last_day integer;v_since timestamptz;made integer:=0; begin
 v_today:=(now() at time zone 'Africa/Johannesburg')::date; v_period:=date_trunc('month',v_today)::date;
 v_last_day:=extract(day from (date_trunc('month',v_today)::date + interval '1 month' - interval '1 day'))::integer;
 for s in select cbs.club_id, cbs.staff_payday from club_bar_settings cbs where cbs.staff_payday is not null and extract(day from v_today)>=least(cbs.staff_payday,v_last_day) loop
  v_period:=public._bar_payroll_period(s.club_id);
  if exists(select 1 from bar_payroll_runs bpr where bpr.club_id=s.club_id and bpr.period=v_period) then continue; end if;
  v_since:=public._bar_payroll_since(s.club_id);
  insert into bar_payroll_runs(club_id,period,attendance_cutoff) values(s.club_id,v_period,now()) on conflict(club_id,period) do nothing returning id into r;
  if r is null then continue; end if;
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
   left join(select bt.staff_id,sum(bt.amount) a from bar_staff_tip_earnings bt where bt.club_id=s.club_id and bt.status='earned' group by bt.staff_id)t on t.staff_id=d.id
   left join(select bp.staff_id,sum(bp.amount) a from bar_tip_payouts bp where bp.club_id=s.club_id group by bp.staff_id)p on p.staff_id=d.id
   where d.club_id=s.club_id and d.active and nullif(btrim(d.label),'') is not null) x
  where x.pay>0 or x.tips>0 or (x.basis='shift' and coalesce(x.rate,0)>0) or (x.basis='hourly' and coalesce(x.hourly_rate,0)>0);
  made:=made+1; end loop; return made; end $function$;
revoke execute on function public._bar_payroll_period(uuid) from public, anon, authenticated;