SELECT set_config('test.uid','33333333-3333-3333-3333-333333333333',false);
DO $$ BEGIN
 BEGIN
  PERFORM respond_tournament_invite_public(repeat('f',64),true,NULL,ARRAY[1]);
  RAISE EXCEPTION 'Expected the reported Chairman restriction before the fix';
 EXCEPTION WHEN insufficient_privilege THEN
  IF SQLERRM <> 'Chairman financial access is view-only' THEN RAISE; END IF;
 END;
 IF EXISTS(SELECT 1 FROM club_champs_registrations WHERE id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' AND confirmed_at IS NOT NULL) THEN RAISE EXCEPTION 'Failed acceptance changed the invite'; END IF;
END $$;
