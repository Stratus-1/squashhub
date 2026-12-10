ALTER TABLE public.light_sessions ADD COLUMN IF NOT EXISTS manual_by_member_id uuid REFERENCES public.club_members(id);
COMMENT ON COLUMN public.light_sessions.manual_by_member_id IS 'Set when an admin switched the lights on by hand: this member account alone pays for the session.';

DROP TRIGGER IF EXISTS trg_split_event_light_fees ON public.light_sessions;
CREATE TRIGGER trg_split_event_light_fees AFTER UPDATE ON public.light_sessions
FOR EACH ROW WHEN (NEW.manual_by_member_id IS NULL) EXECUTE FUNCTION public.split_event_light_fees();

CREATE OR REPLACE FUNCTION public.free_lights_sponsor(_session uuid, _charge_ids uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  -- A manual admin switch-on is the admin's own cost: never drawn from a player's allowance.
  ELSIF v_mode='whole_game' AND s.manual_by_member_id IS NULL THEN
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
END $function$;