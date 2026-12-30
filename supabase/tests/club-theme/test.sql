SELECT set_config('test.role','authenticated',false),set_config('test.uid','00000000-0000-0000-0000-000000000011',false);
UPDATE clubs SET theme='wine' WHERE subdomain='one';
DO $$ BEGIN
 IF (SELECT theme FROM get_public_club_by_subdomain(' ONE ')) IS DISTINCT FROM 'wine' THEN RAISE EXCEPTION 'public projection missing theme'; END IF;
 IF (SELECT theme FROM clubs WHERE subdomain='two') IS NOT NULL THEN RAISE EXCEPTION 'existing club changed'; END IF;
 BEGIN UPDATE clubs SET theme='purple' WHERE subdomain='two'; RAISE EXCEPTION 'cross club accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('test.uid','00000000-0000-0000-0000-000000000012',false);
DO $$ BEGIN
 BEGIN UPDATE clubs SET theme='blue' WHERE subdomain='one'; RAISE EXCEPTION 'member accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 -- An existing limited settings writer changing another field is unaffected.
 UPDATE clubs SET name='Renamed' WHERE subdomain='one';
END $$;
SELECT set_config('test.uid','00000000-0000-0000-0000-000000000011',false);
UPDATE clubs SET theme=NULL WHERE subdomain='one';
UPDATE clubs SET theme='' WHERE subdomain='one';
SET ROLE anon;
DO $$ BEGIN
 IF (SELECT theme FROM get_public_club_by_subdomain('one')) IS DISTINCT FROM '' THEN RAISE EXCEPTION 'anonymous read failed'; END IF;
 IF EXISTS(SELECT 1 FROM get_public_club_by_subdomain('missing')) THEN RAISE EXCEPTION 'unknown club changed'; END IF;
END $$;
RESET ROLE;
