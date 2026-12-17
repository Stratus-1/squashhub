CREATE OR REPLACE FUNCTION public.mobile_booking_balance_gate(p_club_id uuid, p_member_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_buffer numeric;
  g record;
  v_shortfall numeric := 0;
BEGIN
  SELECT (public._club_booking_rules((SELECT c FROM public.clubs c WHERE id = p_club_id), p_member_id)).min_booking_balance INTO v_buffer;

  IF v_buffer IS NULL OR public.member_free_lights(p_member_id) THEN
    RETURN jsonb_build_object('allowed', true, 'shortfall', 0, 'currentOwing', 0, 'planAllowedDebt', 0, 'requiredBuffer', 0);
  END IF;

  -- One arrears rule for web, Player app, counter and court QR bookings: the shared account gate
  -- (recurring-plan fees, invoices not yet due and approved credit are allowed).
  SELECT * INTO g FROM public.member_account_gate(p_member_id, 0);
  v_shortfall := round(COALESCE(g.current_owing, 0) - COALESCE(g.allowance, 0) + v_buffer, 2);

  RETURN jsonb_build_object(
    'allowed', v_shortfall <= 0,
    'shortfall', CASE WHEN v_shortfall > 0 THEN v_shortfall ELSE 0 END,
    'currentOwing', ROUND(COALESCE(g.current_owing, 0), 2),
    'planAllowedDebt', ROUND(COALESCE(g.allowance, 0), 2),
    'requiredBuffer', ROUND(v_buffer, 2)
  );
END;
$function$;