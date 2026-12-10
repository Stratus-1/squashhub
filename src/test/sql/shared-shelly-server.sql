-- Isolated test: all changes are rolled back by the caught ZX001 exception.
DO $$
DECLARE a uuid := gen_random_uuid(); b uuid := gen_random_uuid();
  c integer; d integer; n integer;
BEGIN
  BEGIN
    INSERT INTO public.clubs(id,name) VALUES (a,'Isolated Shelly settings A'),(b,'Isolated Shelly settings B');
    INSERT INTO public.courts(club_id,name,relay_device_id,relay_channel,relay_ble_mac,relay_server)
      VALUES(a,'Test court A','test-device-a',1,'AA:BB:CC:DD:EE:01','https://old.invalid') RETURNING id INTO c;
    INSERT INTO public.courts(club_id,name,relay_server) VALUES(b,'Test court B','https://other.invalid') RETURNING id INTO d;
    INSERT INTO public.club_secrets(club_id,shelly_server_url) VALUES(a,'https://shared.invalid')
      ON CONFLICT(club_id) DO UPDATE SET shelly_server_url=excluded.shelly_server_url;
    IF (SELECT relay_server FROM public.courts WHERE id=c) IS DISTINCT FROM 'https://shared.invalid' THEN RAISE EXCEPTION 'Existing court did not inherit'; END IF;
    IF (SELECT relay_server FROM public.courts WHERE id=d) IS DISTINCT FROM 'https://other.invalid' THEN RAISE EXCEPTION 'Cross-club write'; END IF;
    INSERT INTO public.courts(club_id,name,relay_server) VALUES(a,'Test new court','https://wrong.invalid') RETURNING id INTO n;
    IF (SELECT relay_server FROM public.courts WHERE id=n) IS DISTINCT FROM 'https://shared.invalid' THEN RAISE EXCEPTION 'New court did not inherit'; END IF;
    UPDATE public.club_secrets SET shelly_server_url='https://updated.invalid' WHERE club_id=a;
    IF EXISTS(SELECT 1 FROM public.courts WHERE club_id=a AND relay_server IS DISTINCT FROM 'https://updated.invalid') THEN RAISE EXCEPTION 'Update did not propagate'; END IF;
    UPDATE public.courts SET relay_server='https://stale.invalid' WHERE id=c;
    IF (SELECT relay_server FROM public.courts WHERE id=c) IS DISTINCT FROM 'https://updated.invalid' THEN RAISE EXCEPTION 'Stale court save won'; END IF;
    IF NOT EXISTS(SELECT 1 FROM public.courts WHERE id=c AND relay_device_id='test-device-a' AND relay_channel=1 AND relay_ble_mac='AA:BB:CC:DD:EE:01') THEN RAISE EXCEPTION 'Device identity changed'; END IF;
    RAISE EXCEPTION USING ERRCODE='ZX001', MESSAGE='All shared Shelly SQL checks passed';
  EXCEPTION WHEN SQLSTATE 'ZX001' THEN
    RAISE NOTICE 'PASS: existing/new courts, changed URL, stale-save guard, tenant isolation, device identities; test rows rolled back';
  END;
  IF EXISTS(SELECT 1 FROM public.clubs WHERE id IN(a,b)) THEN RAISE EXCEPTION 'Test rows survived'; END IF;
END $$;
