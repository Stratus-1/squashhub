-- Free court lights: these members need no light-fee buffer to book (feature is off until a club switches it on).
CREATE OR REPLACE FUNCTION public.enforce_booking_credit_allowance()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_club uuid; v_buffer numeric; v_member uuid; g record; v_actor uuid:=auth.uid(); v_courts_admin boolean;
BEGIN
 IF NEW.status IS DISTINCT FROM 'active' THEN RETURN NEW; END IF;
 SELECT club_id INTO v_club FROM public.courts WHERE id=NEW.court_id;
 IF NEW.club_id IS DISTINCT FROM v_club THEN RAISE EXCEPTION 'Booking club mismatch' USING ERRCODE='42501'; END IF;
 v_member:=NEW.club_member_id;
 IF v_member IS NULL AND NEW.user_id IS NOT NULL THEN SELECT id INTO v_member FROM public.club_members WHERE user_id=NEW.user_id AND club_id=v_club ORDER BY joined_at DESC LIMIT 1; END IF;
 IF v_member IS NOT NULL THEN
  PERFORM 1 FROM public.club_members WHERE id=v_member AND club_id=v_club FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Booking member club mismatch' USING ERRCODE='42501'; END IF;
 END IF;
 IF v_actor IS NULL THEN RETURN NEW; END IF;
 IF public.has_role(v_actor,'admin'::public.app_role) THEN RETURN NEW; END IF;
 v_courts_admin:=public.is_club_admin_or_permitted(v_actor,v_club,'courts');

 -- Fixture-bound tournament booking authority; never trust a client flag.
 IF NOT v_courts_admin THEN
  SELECT EXISTS (
   SELECT 1 FROM public.club_champs_matches m
   JOIN public.club_champs c ON c.id=m.champ_id
   WHERE NEW.source='club_event'
    AND NEW.external_id='champ:'||m.champ_id::text||':match:'||m.id::text
    AND NEW.club_member_id=m.player_a_member_id
    AND NEW.opponent_member_id=m.player_b_member_id
    AND NEW.user_id IS NOT DISTINCT FROM (SELECT cm.user_id FROM public.club_members cm WHERE cm.id=m.player_a_member_id)
    AND c.club_id=v_club
    AND NOT coalesce(m.is_bye,false)
    AND m.status NOT IN ('completed','forfeited','walkover','cancelled')
    AND (public.is_member_owner(m.player_a_member_id) OR public.is_member_owner(m.player_b_member_id)
      OR public.is_member_owner(m.partner_a_member_id) OR public.is_member_owner(m.partner_b_member_id)
      OR public.is_club_admin_or_permitted(v_actor,c.club_id,'champs.setup'))
  ) INTO v_courts_admin;
 END IF;
 -- Restoring a released ownerless reservation is not a personal booking.
 IF TG_OP='UPDATE' AND OLD.status='cancelled' AND NEW.status='active'
  AND NEW.user_id IS NULL AND NEW.club_member_id IS NULL
  AND NEW.opponent_id IS NULL AND NEW.opponent_member_id IS NULL
  AND btrim(coalesce(OLD.external_booker_name,'')) ILIKE 'club championship%'
  AND (to_jsonb(NEW)-'status'-'ops_note')=(to_jsonb(OLD)-'status'-'ops_note')
  AND EXISTS (
   SELECT 1 FROM public.club_champs_matches m JOIN public.club_champs c ON c.id=m.champ_id
   JOIN public.bookings b ON b.id=m.booking_id
   WHERE c.club_id=v_club AND b.club_id=v_club AND b.status='active'
    AND OLD.ops_note LIKE '%Released for tournament match '||m.id::text||'%'
    AND NOT (b.court_id=NEW.court_id AND b.date=NEW.date AND b.start_time<NEW.end_time AND b.end_time>NEW.start_time)
    AND (public.is_member_owner(m.player_a_member_id) OR public.is_member_owner(m.player_b_member_id)
      OR public.is_member_owner(m.partner_a_member_id) OR public.is_member_owner(m.partner_b_member_id)
      OR public.is_club_admin_or_permitted(v_actor,c.club_id,'champs.setup'))
  ) THEN RETURN NEW; END IF;
 IF NOT v_courts_admin AND (NEW.user_id IS DISTINCT FROM v_actor OR (v_member IS NOT NULL AND NOT public.can_book_linked_member(v_club,v_member))) THEN RAISE EXCEPTION 'Booking member ownership mismatch' USING ERRCODE='42501'; END IF;
 IF v_member IS NULL THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' THEN IF NEW.club_member_id IS NOT DISTINCT FROM OLD.club_member_id AND NEW.user_id IS NOT DISTINCT FROM OLD.user_id AND NEW.court_id IS NOT DISTINCT FROM OLD.court_id AND NEW.date IS NOT DISTINCT FROM OLD.date AND NEW.start_time IS NOT DISTINCT FROM OLD.start_time AND NEW.end_time IS NOT DISTINCT FROM OLD.end_time AND OLD.status='active' THEN RETURN NEW; END IF; END IF;
 SELECT min_booking_balance INTO v_buffer FROM public.clubs WHERE id=v_club;
 IF v_buffer IS NULL THEN RETURN NEW; END IF;
 -- Members with free court lights need no light-fee buffer; their account must still be within its allowance.
 IF public.member_free_lights(v_member) THEN v_buffer:=0; END IF;
 SELECT * INTO g FROM public.member_account_gate(v_member,0);
 IF round(g.current_owing-g.allowance+v_buffer,2)>0 THEN RAISE EXCEPTION 'Top up R% before booking a court',round(g.current_owing-g.allowance+v_buffer,2) USING ERRCODE='P0001'; END IF;
 RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.member_booking_eligibility(_club_id uuid, _club_member_id uuid, _extra numeric DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_buffer numeric; g record; v_credit numeric;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE='42501'; END IF;
 IF _club_member_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.club_members WHERE id=_club_member_id AND club_id=_club_id) THEN RAISE EXCEPTION 'Member does not belong to this club' USING ERRCODE='42501'; END IF;
 IF NOT (public.can_book_linked_member(_club_id,_club_member_id) OR public.is_club_admin_or_permitted(auth.uid(),_club_id,'courts') OR public.has_role(auth.uid(),'admin'::public.app_role)) THEN RAISE EXCEPTION 'Not allowed to book for this member' USING ERRCODE='42501'; END IF;
 IF _extra IS NULL OR _extra<0 OR _extra::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Invalid pending charge'; END IF;
 SELECT min_booking_balance INTO v_buffer FROM public.clubs WHERE id=_club_id;
 IF v_buffer IS NOT NULL AND public.member_free_lights(_club_member_id) THEN v_buffer:=0; END IF;
 SELECT * INTO g FROM public.member_account_gate(_club_member_id,_extra);
 v_credit:=public.member_credit_allowed(_club_member_id);
 RETURN jsonb_build_object('allowed',v_buffer IS NULL OR round(g.projected_owing-g.allowance+v_buffer,2)<=0,'shortfall',CASE WHEN v_buffer IS NULL THEN 0 ELSE GREATEST(round(g.projected_owing-g.allowance+v_buffer,2),0) END,'currentOwing',g.current_owing,'planAllowedDebt',g.allowance-v_credit,'approvedCredit',v_credit,'requiredBuffer',COALESCE(v_buffer,0),'effectiveAvailableBalance',g.allowance-g.projected_owing);
END $function$;

CREATE OR REPLACE FUNCTION public.mobile_booking_balance_gate(p_club_id uuid, p_member_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_buffer numeric;
  v_current_owing numeric := 0;
  v_plan_allowed_debt numeric := 0;
  v_has_mandate boolean := false;
  v_shortfall numeric := 0;
BEGIN
  SELECT min_booking_balance
  INTO v_buffer
  FROM public.clubs
  WHERE id = p_club_id;

  IF v_buffer IS NOT NULL AND public.member_free_lights(p_member_id) THEN v_buffer := 0; END IF;

  IF v_buffer IS NULL THEN
    RETURN jsonb_build_object(
      'allowed', true,
      'shortfall', 0,
      'currentOwing', 0,
      'planAllowedDebt', 0,
      'requiredBuffer', 0
    );
  END IF;

  SELECT COALESCE(SUM(COALESCE(debit, 0) - COALESCE(credit, 0)), 0)
  INTO v_current_owing
  FROM public.club_journal_entries
  WHERE club_member_id = p_member_id
    AND account IN ('debtors', 'member_credits');

  SELECT EXISTS (
    SELECT 1
    FROM public.stitch_mandates
    WHERE club_member_id = p_member_id
      AND status = 'active'
      AND frequency = 'monthly'
      AND suspended_at IS NULL
  )
  INTO v_has_mandate;

  IF v_has_mandate THEN
    SELECT COALESCE(SUM(COALESCE(amount, 0)), 0)
    INTO v_plan_allowed_debt
    FROM public.club_member_fee_payments
    WHERE club_member_id = p_member_id
      AND paid = false;
  ELSE
    SELECT COALESCE(SUM(COALESCE(amount, 0)), 0)
    INTO v_plan_allowed_debt
    FROM public.club_member_fee_payments
    WHERE club_member_id = p_member_id
      AND paid = false
      AND fee_type IN ('membership', 'club_membership');
  END IF;

  IF v_current_owing > v_plan_allowed_debt THEN
    v_plan_allowed_debt := v_current_owing;
  END IF;

  v_shortfall := v_current_owing - v_plan_allowed_debt + v_buffer;

  RETURN jsonb_build_object(
    'allowed', v_shortfall <= 0,
    'shortfall', CASE WHEN v_shortfall > 0 THEN ROUND(v_shortfall, 2) ELSE 0 END,
    'currentOwing', ROUND(v_current_owing, 2),
    'planAllowedDebt', ROUND(v_plan_allowed_debt, 2),
    'requiredBuffer', ROUND(v_buffer, 2)
  );
END;
$function$;