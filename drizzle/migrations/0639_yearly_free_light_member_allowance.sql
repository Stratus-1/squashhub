ALTER TABLE public.club_members ADD COLUMN free_lights_yearly_limit numeric(12,2) CHECK (free_lights_yearly_limit >= 0);
ALTER TABLE public.light_fee_sponsorships ADD COLUMN allowance_member_id uuid REFERENCES public.club_members(id);
CREATE INDEX light_sponsor_allowance_year ON public.light_fee_sponsorships (allowance_member_id, created_at);
CREATE OR REPLACE FUNCTION public._free_lights_entitled(_member uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT COALESCE((SELECT COALESCE(c.lights_integration_enabled,false) AND COALESCE(c.light_fee_per_hour,0)>0 AND COALESCE(m.free_lights_override,fc.free_court_lights,false) FROM public.club_members m JOIN public.clubs c ON c.id=m.club_id LEFT JOIN public.member_fee_categories fc ON fc.id=m.fee_category_id AND fc.club_id=m.club_id WHERE m.id=_member),false);
$$;
CREATE OR REPLACE FUNCTION public._free_lights_used(_member uuid, _at timestamptz DEFAULT now()) RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT COALESCE(sum(amount),0) FROM public.light_fee_sponsorships WHERE COALESCE(allowance_member_id,club_member_id)=_member AND created_at >= (date_trunc('year',_at AT TIME ZONE 'Africa/Johannesburg') AT TIME ZONE 'Africa/Johannesburg') AND created_at < ((date_trunc('year',_at AT TIME ZONE 'Africa/Johannesburg')+interval '1 year') AT TIME ZONE 'Africa/Johannesburg');
$$;
CREATE OR REPLACE FUNCTION public._free_lights_remaining(_member uuid) RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT CASE WHEN NOT public._free_lights_entitled(_member) THEN 0 WHEN free_lights_yearly_limit IS NULL THEN NULL ELSE GREATEST(free_lights_yearly_limit-public._free_lights_used(_member),0) END FROM public.club_members WHERE id=_member;
$$;
REVOKE ALL ON FUNCTION public._free_lights_entitled(uuid),public._free_lights_used(uuid,timestamptz),public._free_lights_remaining(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._free_lights_entitled(uuid),public._free_lights_used(uuid,timestamptz),public._free_lights_remaining(uuid) TO service_role;
CREATE OR REPLACE FUNCTION public.member_free_lights(_member uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT public._free_lights_entitled(_member) AND (public._free_lights_remaining(_member) IS NULL OR public._free_lights_remaining(_member)>0); $$;
CREATE OR REPLACE FUNCTION public.free_lights_member_status(_member uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE m record; v_cat boolean; v_used numeric;
BEGIN
 SELECT cm.*,c.lights_integration_enabled,c.light_fee_per_hour INTO m FROM public.club_members cm JOIN public.clubs c ON c.id=cm.club_id WHERE cm.id=_member;
 IF NOT FOUND THEN RAISE EXCEPTION 'Member not found'; END IF;
 IF auth.uid() IS NULL OR NOT (public._free_lights_can_edit(m.club_id) OR public.is_club_admin_or_permitted(auth.uid(),m.club_id,'members.view') OR public.can_book_linked_member(m.club_id,_member)) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE='42501'; END IF;
 SELECT COALESCE(free_court_lights,false) INTO v_cat FROM public.member_fee_categories WHERE id=m.fee_category_id AND club_id=m.club_id;
 v_used:=public._free_lights_used(_member);
 RETURN jsonb_build_object('applies',COALESCE(m.lights_integration_enabled,false) AND COALESCE(m.light_fee_per_hour,0)>0,'entitled',public._free_lights_entitled(_member),'effective',public.member_free_lights(_member),'override',m.free_lights_override,'by_category',COALESCE(v_cat,false),'by_office',false,'can_edit',public._free_lights_can_edit(m.club_id),'yearly_limit',m.free_lights_yearly_limit,'used',v_used,'remaining',CASE WHEN m.free_lights_yearly_limit IS NULL THEN NULL ELSE GREATEST(m.free_lights_yearly_limit-v_used,0) END,'year',extract(year FROM now() AT TIME ZONE 'Africa/Johannesburg'));
END $$;
CREATE OR REPLACE FUNCTION public._guard_free_lights_limit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NOT NULL AND ((TG_OP='INSERT' AND NEW.free_lights_yearly_limit IS NOT NULL) OR (TG_OP='UPDATE' AND NEW.free_lights_yearly_limit IS DISTINCT FROM OLD.free_lights_yearly_limit)) AND NOT public._free_lights_can_edit(NEW.club_id) THEN RAISE EXCEPTION 'Free court lights permission required' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_free_lights_limit BEFORE INSERT OR UPDATE ON public.club_members FOR EACH ROW EXECUTE FUNCTION public._guard_free_lights_limit();
CREATE OR REPLACE FUNCTION public.free_lights_set_limit(_member uuid,_limit numeric) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE m record;
BEGIN
 SELECT * INTO m FROM public.club_members WHERE id=_member FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Member not found'; END IF;
 IF NOT public._free_lights_can_edit(m.club_id) THEN RAISE EXCEPTION 'Free court lights permission required' USING ERRCODE='42501'; END IF;
 IF _limit IS NOT NULL AND (_limit<0 OR _limit::text IN ('NaN','Infinity','-Infinity')) THEN RAISE EXCEPTION 'Enter a positive amount or leave blank for unlimited'; END IF;
 UPDATE public.club_members SET free_lights_yearly_limit=_limit WHERE id=_member;
 INSERT INTO public.audit_events(club_id,actor_user_id,entity_type,entity_id,action,before_data,after_data) VALUES(m.club_id,auth.uid(),'club_member',_member,'free_lights_limit_changed',jsonb_build_object('yearly_limit',m.free_lights_yearly_limit),jsonb_build_object('yearly_limit',_limit));
 RETURN public.free_lights_member_status(_member);
END $$;
REVOKE ALL ON FUNCTION public.free_lights_set_limit(uuid,numeric) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.free_lights_set_limit(uuid,numeric) TO authenticated;
DO $patch$
DECLARE d text;
BEGIN
 SELECT pg_get_functiondef('public.enforce_booking_credit_allowance()'::regprocedure) INTO d;
 IF position('IF public.member_free_lights(v_member) THEN v_buffer:=0; END IF;' IN d)=0 THEN RAISE EXCEPTION 'Unexpected booking trigger'; END IF;
 d:=replace(d,'IF public.member_free_lights(v_member) THEN v_buffer:=0; END IF;','IF public.member_free_lights(v_member) THEN RETURN NEW; END IF;'); EXECUTE d;
 SELECT pg_get_functiondef('public.member_booking_eligibility(uuid,uuid,numeric)'::regprocedure) INTO d;
 IF position('v_buffer IS NULL OR round(g.projected_owing-g.allowance+v_buffer,2)<=0' IN d)=0 THEN RAISE EXCEPTION 'Unexpected booking gate'; END IF;
 d:=replace(d,'v_buffer IS NULL OR round(g.projected_owing-g.allowance+v_buffer,2)<=0','public.member_free_lights(_club_member_id) OR v_buffer IS NULL OR round(g.projected_owing-g.allowance+v_buffer,2)<=0');
 d:=replace(d,'CASE WHEN v_buffer IS NULL THEN 0','CASE WHEN public.member_free_lights(_club_member_id) OR v_buffer IS NULL THEN 0'); EXECUTE d;
 SELECT pg_get_functiondef('public.mobile_booking_balance_gate(uuid,uuid)'::regprocedure) INTO d;
 IF position('IF v_buffer IS NULL THEN' IN d)=0 THEN RAISE EXCEPTION 'Unexpected mobile gate'; END IF;
 d:=replace(d,'IF v_buffer IS NULL THEN','IF v_buffer IS NULL OR public.member_free_lights(p_member_id) THEN'); EXECUTE d;
END $patch$;
CREATE OR REPLACE FUNCTION public.free_lights_sponsor(_session uuid,_charge_ids uuid[]) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s record; b record; t record; v_mode text; v_donor uuid; v_remaining numeric; v_amount numeric; v_id uuid; v_off uuid; v_ref uuid; v_desc text; v_count int:=0; v_total numeric:=0;
BEGIN
 SELECT * INTO s FROM public.light_sessions WHERE id=_session FOR UPDATE;
 IF NOT FOUND OR _charge_ids IS NULL OR cardinality(_charge_ids)=0 THEN RETURN jsonb_build_object('sponsored',0,'amount',0); END IF;
 SELECT free_lights_shared_mode INTO v_mode FROM public.clubs WHERE id=s.club_id;
 SELECT club_member_id,opponent_member_id INTO b FROM public.bookings WHERE id=s.booking_id;
 IF NOT FOUND THEN RETURN jsonb_build_object('sponsored',0,'amount',0); END IF;
 PERFORM id FROM public.club_members WHERE club_id=s.club_id AND (id=b.club_member_id OR id=b.opponent_member_id OR id IN (SELECT club_member_id FROM public.member_credit_transactions WHERE id=ANY(_charge_ids) AND club_id=s.club_id)) ORDER BY id FOR UPDATE;
 FOR t IN SELECT * FROM public.member_credit_transactions WHERE id=ANY(_charge_ids) AND club_id=s.club_id AND club_member_id IS NOT NULL AND type='credit' AND method='system' AND status='confirmed' AND amount>0 AND reference=s.booking_id::text ORDER BY created_at,id LOOP
  IF EXISTS(SELECT 1 FROM public.light_fee_sponsorships WHERE charge_txn_id=t.id) THEN CONTINUE; END IF;
  v_donor:=NULL;
  IF public.member_free_lights(t.club_member_id) THEN v_donor:=t.club_member_id;
  ELSIF v_mode='whole_game' THEN
   SELECT id INTO v_donor FROM public.club_members WHERE club_id=s.club_id AND id IN (b.club_member_id,b.opponent_member_id) AND public.member_free_lights(id) ORDER BY id LIMIT 1;
  END IF;
  IF v_donor IS NULL THEN CONTINUE; END IF;
  v_remaining:=public._free_lights_remaining(v_donor);
  v_amount:=LEAST(t.amount,COALESCE(v_remaining,t.amount));
  IF v_amount<=0 THEN CONTINUE; END IF;
  v_id:=NULL;
  INSERT INTO public.light_fee_sponsorships(club_id,club_member_id,allowance_member_id,session_id,booking_id,charge_txn_id,amount,duration_minutes,reason) VALUES(s.club_id,t.club_member_id,v_donor,s.id,s.booking_id,t.id,v_amount,s.duration_minutes,CASE WHEN v_donor=t.club_member_id THEN 'member' ELSE 'shared_game' END) ON CONFLICT(charge_txn_id) DO NOTHING RETURNING id INTO v_id;
  IF v_id IS NULL THEN CONTINUE; END IF;
  v_desc:='Free court lights – paid by the club ('||t.description||')';
  INSERT INTO public.member_credit_transactions(club_id,club_member_id,amount,type,method,status,confirmed_at,description,reference) VALUES(s.club_id,t.club_member_id,v_amount,'debit','system','confirmed',now(),v_desc,t.reference) RETURNING id INTO v_off;
  v_ref:=gen_random_uuid();
  INSERT INTO public.club_journal_entries(club_id,club_member_id,account,debit,credit,description,journal_ref,transaction_id,created_at) VALUES(s.club_id,t.club_member_id,'free_court_lights'::public.gl_account,v_amount,0,v_desc,v_ref,v_off,now()),(s.club_id,t.club_member_id,'debtors'::public.gl_account,0,v_amount,v_desc,v_ref,v_off,now());
  UPDATE public.light_fee_sponsorships SET offset_txn_id=v_off WHERE id=v_id;
  v_count:=v_count+1; v_total:=v_total+v_amount;
 END LOOP;
 RETURN jsonb_build_object('sponsored',v_count,'amount',v_total);
END $$;
COMMENT ON COLUMN public.club_members.free_lights_yearly_limit IS 'NULL = unlimited; calendar-year sponsored-light allowance in club currency, resets 1 January Johannesburg time.';
COMMENT ON COLUMN public.light_fee_sponsorships.allowance_member_id IS 'Member whose allowance sponsors this charge, including a partner share in whole-game mode.';