CREATE OR REPLACE FUNCTION public.set_club_subscription_baseline(
  _club_id uuid,
  _member_count integer,
  _amount numeric,
  _currency text,
  _cycle text,
  _actor_name text DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _prev_count integer;
  _prev_amount numeric;
  _prev_cycle text;
  _id uuid;
BEGIN
  IF NOT (
    public.is_club_admin_or_permitted(auth.uid(), _club_id, 'finance')
    OR public.is_platform_admin(auth.uid())
  ) THEN
    RAISE EXCEPTION 'Not authorised to set the subscription baseline for this club';
  END IF;

  SELECT baseline_member_count, baseline_amount, baseline_cycle
    INTO _prev_count, _prev_amount, _prev_cycle
  FROM public.clubs WHERE id = _club_id;

  UPDATE public.clubs SET
    baseline_member_count = _member_count,
    baseline_amount = _amount,
    baseline_currency = COALESCE(_currency, 'ZAR'),
    baseline_cycle = _cycle,
    baseline_set_at = now()
  WHERE id = _club_id;

  INSERT INTO public.club_subscription_baselines
    (club_id, member_count, amount, currency, billing_cycle, set_by, set_by_name)
  VALUES (_club_id, _member_count, _amount, COALESCE(_currency, 'ZAR'), _cycle, auth.uid(), _actor_name)
  RETURNING id INTO _id;

  INSERT INTO public.club_billing_audit (club_id, field, old_value, new_value, changed_by, changed_by_name)
  VALUES
    (_club_id, 'baseline_member_count', _prev_count::text, _member_count::text, auth.uid(), _actor_name),
    (_club_id, 'baseline_amount', _prev_amount::text, _amount::text, auth.uid(), _actor_name),
    (_club_id, 'baseline_cycle', _prev_cycle, _cycle, auth.uid(), _actor_name);

  -- A fresh baseline clears any open variance flags.
  UPDATE public.subscription_variance_flags
     SET status = 'resolved', resolved_at = now()
   WHERE club_id = _club_id AND status = 'open';

  RETURN _id;
END;
$$;

COMMENT ON FUNCTION public.set_club_subscription_baseline(uuid, integer, numeric, text, text, text) IS
  'Records the agreed subscription baseline. clubs.sla_billing_option is managed separately by Billing frequency and is never changed here, so an authorised chairman can complete SLA acceptance without a financial write.';