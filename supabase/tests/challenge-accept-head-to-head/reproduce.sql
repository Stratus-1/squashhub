-- Both faults exist before the correction.
SELECT set_config('test.uid','00000000-0000-0000-0000-0000000000a1',false);
DO $$ BEGIN
  BEGIN
    PERFORM * FROM public.get_head_to_head_by_member('00000000-0000-0000-0000-00000000aa01', 20);
    RAISE EXCEPTION 'expected head-to-head to fail before the correction';
  EXCEPTION WHEN undefined_function OR datatype_mismatch THEN NULL; -- uuid = text
  END;
  INSERT INTO challenges(id, challenger_id, opponent_id, challenger_member_id, opponent_member_id, counter_date, counter_time)
    VALUES ('00000000-0000-0000-0000-00000000d001','00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000b2','00000000-0000-0000-0000-00000000aa01','00000000-0000-0000-0000-00000000bb02','2027-01-10','18:00');
  BEGIN
    UPDATE challenges SET status='accepted' WHERE id='00000000-0000-0000-0000-00000000d001';
    RAISE EXCEPTION 'expected the challenger to be refused before the correction';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'Only the challenged player%' THEN RAISE; END IF;
  END;
  DELETE FROM challenges;
END $$;
