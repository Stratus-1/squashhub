-- Execute via the authorised database row-change tool. All changes roll back.
DO $$
DECLARE b record; sid uuid:=gen_random_uuid(); tid uuid:=gen_random_uuid(); r jsonb; uid uuid;
BEGIN
 BEGIN
  SELECT bk.* INTO b FROM public.bookings bk JOIN public.club_members cm ON cm.id=bk.club_member_id WHERE cm.user_id IS NOT NULL AND bk.court_id IS NOT NULL LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Test requires an existing member booking'; END IF;
  SELECT user_id INTO uid FROM public.club_members WHERE id=b.club_member_id;
  UPDATE public.clubs SET lights_integration_enabled=true,light_fee_per_hour=20,min_booking_balance=20 WHERE id=b.club_id;
  UPDATE public.club_members SET free_lights_override=true,free_lights_yearly_limit=NULL WHERE id=b.club_member_id;
  IF NOT public.member_free_lights(b.club_member_id) THEN RAISE EXCEPTION 'Blank must be unlimited'; END IF;
  INSERT INTO public.club_journal_entries(club_id,club_member_id,account,debit,credit,description,journal_ref) VALUES(b.club_id,b.club_member_id,'debtors',1000000,0,'Allowance negative balance regression',gen_random_uuid());
  PERFORM set_config('request.jwt.claim.sub',uid::text,true);
  r:=public.member_booking_eligibility(b.club_id,b.club_member_id,0);
  IF NOT (r->>'allowed')::boolean OR (r->>'shortfall')::numeric<>0 THEN RAISE EXCEPTION 'Free lights must permit negative balance: %',r; END IF;
  r:=public.mobile_booking_balance_gate(b.club_id,b.club_member_id);
  IF NOT (r->>'allowed')::boolean THEN RAISE EXCEPTION 'Mobile free lights must permit booking'; END IF;
  PERFORM set_config('request.jwt.claim.sub','',true);
  UPDATE public.club_members SET free_lights_yearly_limit=30 WHERE id=b.club_member_id;
  INSERT INTO public.light_sessions(id,booking_id,court_id,user_id,club_id,duration_minutes,status) VALUES(sid,b.id,b.court_id,uid,b.club_id,60,'completed');
  INSERT INTO public.member_credit_transactions(id,club_id,club_member_id,amount,type,method,status,confirmed_at,description,reference) VALUES(tid,b.club_id,b.club_member_id,40,'credit','system','confirmed',now(),'Allowance regression test',b.id::text);
  r:=public.free_lights_sponsor(sid,ARRAY[tid]);
  IF (r->>'amount')::numeric <>30 THEN RAISE EXCEPTION 'Only remaining 30 of charge 40 must be sponsored: %',r; END IF;
  IF public.member_free_lights(b.club_member_id) THEN RAISE EXCEPTION 'Exhausted allowance must not qualify'; END IF;
  PERFORM set_config('request.jwt.claim.sub',uid::text,true);
  r:=public.member_booking_eligibility(b.club_id,b.club_member_id,0);
  IF (r->>'allowed')::boolean THEN RAISE EXCEPTION 'Exhausted allowance must restore balance rule'; END IF;
  r:=public.mobile_booking_balance_gate(b.club_id,b.club_member_id);
  IF (r->>'allowed')::boolean THEN RAISE EXCEPTION 'Mobile exhausted allowance must restore balance rule'; END IF;
  PERFORM set_config('request.jwt.claim.sub','',true);
  IF public._free_lights_used(b.club_member_id)<>30 THEN RAISE EXCEPTION 'Usage must be 30'; END IF;
  r:=public.free_lights_sponsor(sid,ARRAY[tid]);
  IF (r->>'amount')::numeric<>0 THEN RAISE EXCEPTION 'Retry must not credit twice'; END IF;
  IF public._free_lights_used(b.club_member_id,(date_trunc('year',now() AT TIME ZONE 'Africa/Johannesburg')+interval '1 year') AT TIME ZONE 'Africa/Johannesburg')<>0 THEN RAISE EXCEPTION 'Next calendar year must start at zero'; END IF;
  UPDATE public.club_members SET free_lights_yearly_limit=NULL WHERE id=b.club_member_id;
  IF NOT public.member_free_lights(b.club_member_id) THEN RAISE EXCEPTION 'Cleared limit must be unlimited'; END IF;
  UPDATE public.club_members SET free_lights_yearly_limit=0 WHERE id=b.club_member_id;
  IF public.member_free_lights(b.club_member_id) THEN RAISE EXCEPTION 'Explicit zero must be exhausted'; END IF;
  RAISE EXCEPTION USING ERRCODE='ZX001',MESSAGE='PASS: unlimited, partial sponsorship, exhaustion, usage, retry, yearly reset, explicit zero; all changes rolled back';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN RAISE NOTICE '%',SQLERRM;
 END;
END $$;

-- Whole-game mode must consume the qualifying member's allowance, including
-- multiple charges processed in one call, without counting their partner twice.
DO $$
DECLARE b record; sid uuid:=gen_random_uuid(); t1 uuid:=gen_random_uuid(); t2 uuid:=gen_random_uuid(); r jsonb; uid uuid;
BEGIN
 BEGIN
  SELECT bk.* INTO b FROM public.bookings bk JOIN public.club_members cm ON cm.id=bk.club_member_id JOIN public.club_members op ON op.id=bk.opponent_member_id AND op.club_id=bk.club_id WHERE cm.user_id IS NOT NULL AND cm.id<>op.id AND bk.court_id IS NOT NULL LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Shared test requires a member-opponent booking'; END IF;
  SELECT user_id INTO uid FROM public.club_members WHERE id=b.club_member_id;
  UPDATE public.clubs SET lights_integration_enabled=true,light_fee_per_hour=20,free_lights_shared_mode='whole_game' WHERE id=b.club_id;
  UPDATE public.club_members SET free_lights_override=true,free_lights_yearly_limit=15 WHERE id=b.club_member_id;
  UPDATE public.club_members SET free_lights_override=false WHERE id=b.opponent_member_id;
  INSERT INTO public.light_sessions(id,booking_id,court_id,user_id,club_id,duration_minutes,status) VALUES(sid,b.id,b.court_id,uid,b.club_id,60,'completed');
  INSERT INTO public.member_credit_transactions(id,club_id,club_member_id,amount,type,method,status,confirmed_at,description,reference) VALUES(t1,b.club_id,b.opponent_member_id,10,'credit','system','confirmed',now(),'Shared allowance regression',b.id::text),(t2,b.club_id,b.opponent_member_id,10,'credit','system','confirmed',now(),'Shared allowance regression',b.id::text);
  r:=public.free_lights_sponsor(sid,ARRAY[t1,t2]);
  IF (r->>'amount')::numeric<>15 THEN RAISE EXCEPTION 'Shared charges must never exceed donor allowance: %',r; END IF;
  IF public._free_lights_used(b.club_member_id)<>15 OR public._free_lights_used(b.opponent_member_id)<>0 THEN RAISE EXCEPTION 'Usage must be attributed only to allowance holder'; END IF;
  RAISE EXCEPTION USING ERRCODE='ZX001',MESSAGE='PASS: shared mode, multi-charge cap and allowance-holder attribution; all changes rolled back';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN RAISE NOTICE '%',SQLERRM;
 END;
END $$;
