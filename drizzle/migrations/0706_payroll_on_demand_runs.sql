ALTER TABLE public.bar_payroll_runs DROP CONSTRAINT bar_payroll_runs_club_id_period_key;
CREATE UNIQUE INDEX bar_payroll_one_pending_per_club ON public.bar_payroll_runs(club_id) WHERE status='pending';
CREATE INDEX bar_payroll_confirmed_history ON public.bar_payroll_runs(club_id,confirmed_at DESC,id) WHERE status='confirmed';
COMMENT ON COLUMN public.bar_payroll_runs.period IS 'Month in which the payout run was prepared; multiple confirmed runs per month are allowed. earned_period identifies the month worked.';
COMMENT ON COLUMN public.club_bar_settings.staff_payday IS 'DEPRECATED: payroll runs are explicitly requested by authorised management; no fixed payday preparation.';
CREATE OR REPLACE FUNCTION public._bar_payroll_period(_club_id uuid) RETURNS date LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT date_trunc('month',now() AT TIME ZONE 'Africa/Johannesburg')::date $$;
CREATE OR REPLACE FUNCTION public._bar_prepare_payroll_runs() RETURNS integer LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$ SELECT 0 $$;
DO $patch$
DECLARE def text; before_text text;
BEGIN
  def := pg_get_functiondef('public.bar_prepare_payroll_run_now(uuid)'::regprocedure);
  before_text := 'select id, status into r, v_status from bar_payroll_runs where club_id=_club_id and period=v_period;';
  IF strpos(def,before_text)=0 THEN RAISE EXCEPTION 'Payroll preparation definition changed'; END IF;
  def := replace(def,before_text,'select id, status into r, v_status from bar_payroll_runs where club_id=_club_id and status=''pending'' order by created_at,id limit 1 for update;');
  before_text := 'if v_status = ''confirmed'' then raise exception ''This month''''s payout has already been processed''; end if;';
  IF strpos(def,before_text)=0 THEN RAISE EXCEPTION 'Payroll period guard definition changed'; END IF;
  def := replace(def,before_text,'');
  EXECUTE def;

  def := pg_get_functiondef('public.bar_confirm_payroll_run(uuid,jsonb)'::regprocedure);
  before_text := 'IF EXISTS(SELECT 1 FROM bar_staff_attendance WHERE club_id=run.club_id AND ended_at IS NULL AND paid_start<coalesce(run.attendance_cutoff,run.created_at)) THEN RAISE EXCEPTION ''Close unfinished attendance before confirming payroll''; END IF;';
  IF strpos(def,before_text)=0 THEN RAISE EXCEPTION 'Payroll attendance guard definition changed'; END IF;
  def := replace(def,before_text,'');
  EXECUTE def;

  def := pg_get_functiondef('public.bar_staff_pay_overview(uuid)'::regprocedure);
  def := replace(def,'order by run.period desc limit 1','order by run.created_at desc,run.id limit 1');
  def := replace(def,'order by run.period desc)','order by run.confirmed_at desc,run.id)');
  def := replace(def,'order by period desc limit 6','order by confirmed_at desc,id limit 6');
  EXECUTE def;
END $patch$;
REVOKE EXECUTE ON FUNCTION public._bar_payroll_period(uuid) FROM public,anon,authenticated;
REVOKE EXECUTE ON FUNCTION public._bar_prepare_payroll_runs() FROM public,anon,authenticated;