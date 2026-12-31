SELECT set_config('test.uid','00000000-0000-0000-0000-0000000000a1',false);
DO $$
DECLARE rows int; r record; A uuid := '00000000-0000-0000-0000-0000000000a1'; B uuid := '00000000-0000-0000-0000-0000000000b2'; C uuid := '00000000-0000-0000-0000-0000000000c3';
  procedure_ok boolean;
BEGIN
  -- Head-to-head
  SELECT count(*) INTO rows FROM public.get_head_to_head_by_member('00000000-0000-0000-0000-00000000aa01', 20);
  ASSERT rows = 3, 'three opponents';
  SELECT * INTO r FROM public.get_head_to_head_by_member('00000000-0000-0000-0000-00000000aa01', 20) WHERE opponent_id = B::text;
  ASSERT r.opponent_name = 'Ben Challenged' AND r.matches = 2 AND r.wins = 1 AND r.losses = 1 AND r.win_rate = 50 AND r.avg_duration_min = 30 AND r.sets_for = 4 AND r.points_against = 85, 'member opponent totals';
  SELECT * INTO r FROM public.get_head_to_head_by_member('00000000-0000-0000-0000-00000000aa01', 20) WHERE opponent_id = 'Piet League';
  ASSERT r.opponent_name = 'Piet League' AND r.matches = 1, 'league opponent keeps the name';
  SELECT * INTO r FROM public.get_head_to_head_by_member('00000000-0000-0000-0000-00000000aa01', 20) WHERE opponent_id = C::text;
  ASSERT r.opponent_name = 'Unknown', 'a login without a profile stays Unknown';
  ASSERT (SELECT pg_typeof(opponent_id)::text FROM public.get_head_to_head_by_member('00000000-0000-0000-0000-00000000aa01', 1)) = 'text', 'opponent_id is text';
  ASSERT (SELECT count(*) FROM public.get_head_to_head_by_member('00000000-0000-0000-0000-00000000aa01', 1)) = 1, 'limit';
  ASSERT has_function_privilege('authenticated','public.get_head_to_head_by_member(uuid,integer)','EXECUTE')
     AND has_function_privilege('anon','public.get_head_to_head_by_member(uuid,integer)','EXECUTE')
     AND has_function_privilege('service_role','public.get_head_to_head_by_member(uuid,integer)','EXECUTE'), 'grants kept';
  ASSERT NOT EXISTS (SELECT 1 FROM pg_proc p, aclexplode(p.proacl) a WHERE p.proname='get_head_to_head_by_member' AND a.grantee = 0), 'not open to PUBLIC';
  PERFORM set_config('test.uid','',false);
  BEGIN PERFORM * FROM public.get_head_to_head_by_member('00000000-0000-0000-0000-00000000aa01', 20); RAISE EXCEPTION 'signed-out must be refused';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'Unauthorized' THEN RAISE; END IF; END;

  -- Challenges
  INSERT INTO challenges(id, challenger_id, opponent_id, challenger_member_id, opponent_member_id) VALUES
    ('00000000-0000-0000-0000-00000000d001', A, B, '00000000-0000-0000-0000-00000000aa01','00000000-0000-0000-0000-00000000bb02'),
    ('00000000-0000-0000-0000-00000000d002', A, B, '00000000-0000-0000-0000-00000000aa01','00000000-0000-0000-0000-00000000bb02'),
    ('00000000-0000-0000-0000-00000000d003', A, B, '00000000-0000-0000-0000-00000000aa01','00000000-0000-0000-0000-00000000bb02'),
    ('00000000-0000-0000-0000-00000000d004', NULL, NULL, '00000000-0000-0000-0000-00000000aa01','00000000-0000-0000-0000-00000000bb02'),
    ('00000000-0000-0000-0000-00000000d005', A, B, '00000000-0000-0000-0000-00000000aa01','00000000-0000-0000-0000-00000000bb02');

  -- No other time suggested: the challenger still may not accept the own challenge.
  PERFORM set_config('test.uid', A::text, false);
  BEGIN UPDATE challenges SET status='accepted' WHERE id='00000000-0000-0000-0000-00000000d001'; RAISE EXCEPTION 'challenger accepted without a counter';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Only the challenged player%' THEN RAISE; END IF; END;
  -- The challenger cannot make up a counter and accept in the same save.
  BEGIN UPDATE challenges SET status='accepted', counter_date='2027-01-10' WHERE id='00000000-0000-0000-0000-00000000d001'; RAISE EXCEPTION 'challenger accepted an own counter';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Only the challenged player%' THEN RAISE; END IF; END;
  -- The challenged player accepts as before.
  PERFORM set_config('test.uid', B::text, false);
  UPDATE challenges SET status='accepted' WHERE id='00000000-0000-0000-0000-00000000d001';

  -- The challenged player suggests another time; the challenger accepts it.
  UPDATE challenges SET counter_date='2027-01-10', counter_time='18:00' WHERE id='00000000-0000-0000-0000-00000000d002';
  PERFORM set_config('test.uid', C::text, false);
  BEGIN UPDATE challenges SET status='accepted' WHERE id='00000000-0000-0000-0000-00000000d002'; RAISE EXCEPTION 'an outsider accepted';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Only the challenged player%' THEN RAISE; END IF; END;
  PERFORM set_config('test.uid', A::text, false);
  UPDATE challenges SET status='accepted', proposed_date=counter_date, proposed_time=counter_time WHERE id='00000000-0000-0000-0000-00000000d002';
  ASSERT (SELECT status='accepted' AND proposed_date='2027-01-10' FROM challenges WHERE id='00000000-0000-0000-0000-00000000d002'), 'challenger accepted the counter';

  -- With a counter, the challenger may still withdraw instead.
  PERFORM set_config('test.uid', B::text, false);
  UPDATE challenges SET counter_date='2027-01-11' WHERE id='00000000-0000-0000-0000-00000000d003';
  PERFORM set_config('test.uid', A::text, false);
  UPDATE challenges SET status='declined' WHERE id='00000000-0000-0000-0000-00000000d003';

  -- Shared family login: identity comes from the member, not the login column.
  PERFORM set_config('test.uid', B::text, false);
  UPDATE challenges SET counter_date='2027-01-12' WHERE id='00000000-0000-0000-0000-00000000d004';
  PERFORM set_config('test.uid', A::text, false);
  UPDATE challenges SET status='accepted' WHERE id='00000000-0000-0000-0000-00000000d004';

  -- Unchanged: completing needs a confirmed match, and no other jump is allowed.
  BEGIN UPDATE challenges SET status='completed' WHERE id='00000000-0000-0000-0000-00000000d002'; RAISE EXCEPTION 'completed without a match';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Cannot complete%' THEN RAISE; END IF; END;
  BEGIN UPDATE challenges SET status='completed' WHERE id='00000000-0000-0000-0000-00000000d005'; RAISE EXCEPTION 'pending jumped to completed';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Invalid challenge status transition%' THEN RAISE; END IF; END;
END $$;
