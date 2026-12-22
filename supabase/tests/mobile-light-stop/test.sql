-- Isolated checks for mobile_booking_detail_payload.light_stop (never run against the Cloud database).
CREATE TABLE public.club_members(id uuid PRIMARY KEY, club_id uuid, user_id uuid);
CREATE TABLE public.courts(id integer PRIMARY KEY, club_id uuid, relay_device_id text, relay_ble_mac text, relay_channel integer);
CREATE TABLE public.bookings(id uuid PRIMARY KEY, club_id uuid, court_id integer, club_member_id uuid, opponent_member_id uuid,
  user_id uuid, status text, date date, start_time time, end_time time);
CREATE TABLE public.light_sessions(id uuid PRIMARY KEY, booking_id uuid, club_id uuid, court_id integer, user_id uuid,
  status text, started_at timestamptz DEFAULT now());
CREATE TABLE public.club_champs_matches(id serial PRIMARY KEY, court_id integer, scheduled_date date, scheduled_time time, status text);
CREATE FUNCTION public.mobile_internal_secret_ok(p text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT p = 'good' $$;
CREATE FUNCTION public.mobile_booking_row_payload(b public.bookings) RETURNS jsonb LANGUAGE sql STABLE AS
  $$ SELECT jsonb_build_object('id', b.id, 'status', b.status) $$;
\i :migration

CREATE FUNCTION pg_temp.reset() RETURNS void LANGUAGE plpgsql AS $$
DECLARE n timestamp := timezone('Africa/Johannesburg', now());
BEGIN
  IF n::time < time '00:20' OR n::time > time '23:20' THEN RAISE EXCEPTION 'Run this test away from midnight (Johannesburg)'; END IF;
  TRUNCATE public.club_members, public.courts, public.bookings, public.light_sessions, public.club_champs_matches;
  INSERT INTO public.club_members VALUES
    ('aaaaaaaa-0000-0000-0000-000000000001','11111111-0000-0000-0000-000000000001','99999999-0000-0000-0000-000000000001'),
    ('aaaaaaaa-0000-0000-0000-000000000002','11111111-0000-0000-0000-000000000001','99999999-0000-0000-0000-000000000002'),
    ('aaaaaaaa-0000-0000-0000-000000000003','11111111-0000-0000-0000-000000000002','99999999-0000-0000-0000-000000000001');
  INSERT INTO public.courts VALUES (1,'11111111-0000-0000-0000-000000000001','shelly-1','AA:BB:CC:DD:EE:FF',0),
                                   (2,'11111111-0000-0000-0000-000000000001','shelly-2','AA:BB:CC:DD:EE:00',1);
  INSERT INTO public.bookings VALUES ('bbbbbbbb-0000-0000-0000-000000000001','11111111-0000-0000-0000-000000000001',1,
    'aaaaaaaa-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000002','99999999-0000-0000-0000-000000000001',
    'active', n::date, (n - interval '10 minutes')::time, (n + interval '15 minutes')::time);
  INSERT INTO public.light_sessions(id, booking_id, club_id, court_id, user_id, status) VALUES
    ('cccccccc-0000-0000-0000-000000000001','bbbbbbbb-0000-0000-0000-000000000001','11111111-0000-0000-0000-000000000001',1,
     '99999999-0000-0000-0000-000000000001','active');
END $$;
CREATE FUNCTION pg_temp.stop(p_member uuid DEFAULT 'aaaaaaaa-0000-0000-0000-000000000001') RETURNS jsonb LANGUAGE sql AS $$
  SELECT public.mobile_booking_detail_payload('good','11111111-0000-0000-0000-000000000001', p_member,
    'bbbbbbbb-0000-0000-0000-000000000001') #> '{booking,light_stop}' $$;
CREATE FUNCTION pg_temp.expect(label text, got jsonb, can boolean, reason text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF (got->>'can_stop_offline')::boolean IS DISTINCT FROM can OR got->>'reason' IS DISTINCT FROM reason THEN
    RAISE EXCEPTION '% : expected % / %, got %', label, can, reason, got;
  END IF;
END $$;

DO $$
DECLARE r jsonb; n timestamp := timezone('Africa/Johannesburg', now());
BEGIN
  -- 1. Owner, running booking, own session, nobody else on the court.
  PERFORM pg_temp.reset(); r := pg_temp.stop();
  PERFORM pg_temp.expect('running booking', r, true, 'validated_single_booking_use');
  IF r->>'session_id' <> 'cccccccc-0000-0000-0000-000000000001' OR r->>'relay_device_id' <> 'shelly-1'
     OR r->>'relay_mac' <> 'AA:BB:CC:DD:EE:FF' OR r->>'member_id' <> 'aaaaaaaa-0000-0000-0000-000000000001' THEN
    RAISE EXCEPTION 'wrong session / relay identity: %', r; END IF;

  -- 2. The player cancelled the running booking; its own session is still open.
  PERFORM pg_temp.reset(); UPDATE public.bookings SET status = 'cancelled';
  PERFORM pg_temp.expect('cancelled running booking', pg_temp.stop(), true, 'validated_cancelled_booking_stop');

  -- 3. Cancelled, and another member has since booked the same court for now.
  INSERT INTO public.bookings VALUES ('bbbbbbbb-0000-0000-0000-000000000002','11111111-0000-0000-0000-000000000001',1,
    'aaaaaaaa-0000-0000-0000-000000000002',NULL,'99999999-0000-0000-0000-000000000002','active', n::date,
    (n - interval '1 minute')::time, (n + interval '15 minutes')::time);
  PERFORM pg_temp.expect('cancelled + peer booking', pg_temp.stop(), false, 'shared_or_not_booking_owner');

  -- 4. Cancelled, and another light session is open on the court.
  PERFORM pg_temp.reset(); UPDATE public.bookings SET status = 'cancelled';
  INSERT INTO public.light_sessions(id, booking_id, club_id, court_id, user_id, status) VALUES
    ('cccccccc-0000-0000-0000-000000000002', gen_random_uuid(),'11111111-0000-0000-0000-000000000001',1,
     '99999999-0000-0000-0000-000000000002','active');
  PERFORM pg_temp.expect('cancelled + peer session', pg_temp.stop(), false, 'shared_or_not_booking_owner');

  -- 5. Cancelled, and a championship game is using the court now.
  PERFORM pg_temp.reset(); UPDATE public.bookings SET status = 'cancelled';
  INSERT INTO public.club_champs_matches(court_id, scheduled_date, scheduled_time, status)
    VALUES (1, n::date, (n - interval '5 minutes')::time, 'scheduled');
  PERFORM pg_temp.expect('cancelled + championship', pg_temp.stop(), false, 'shared_or_not_booking_owner');
  UPDATE public.club_champs_matches SET status = 'completed';
  PERFORM pg_temp.expect('finished championship game', pg_temp.stop(), true, 'validated_cancelled_booking_stop');

  -- 6. Any other booking status never authorises a stop.
  PERFORM pg_temp.reset(); UPDATE public.bookings SET status = 'no_show';
  PERFORM pg_temp.expect('other status', pg_temp.stop(), false, 'shared_or_not_booking_owner');

  -- 7. The opponent sees the booking but may not stop the booker's session.
  PERFORM pg_temp.reset(); UPDATE public.bookings SET status = 'cancelled';
  PERFORM pg_temp.expect('opponent', pg_temp.stop('aaaaaaaa-0000-0000-0000-000000000002'), false, 'shared_or_not_booking_owner');

  -- 8. The session belongs to another login (e.g. an admin's manual switch-on).
  PERFORM pg_temp.reset(); UPDATE public.light_sessions SET user_id = '99999999-0000-0000-0000-000000000002';
  PERFORM pg_temp.expect('other session owner', pg_temp.stop(), false, 'shared_or_not_booking_owner');

  -- 9. The slot is over, or the relay has no saved Bluetooth address.
  PERFORM pg_temp.reset(); UPDATE public.bookings SET status = 'cancelled', end_time = (n - interval '1 minute')::time;
  PERFORM pg_temp.expect('slot over', pg_temp.stop(), false, 'shared_or_not_booking_owner');
  PERFORM pg_temp.reset(); UPDATE public.courts SET relay_ble_mac = ' ';
  PERFORM pg_temp.expect('no bluetooth address', pg_temp.stop(), false, 'shared_or_not_booking_owner');

  -- 10. The session already ended (the club relay did switch off): nothing to stop.
  PERFORM pg_temp.reset(); UPDATE public.bookings SET status = 'cancelled'; UPDATE public.light_sessions SET status = 'completed';
  IF pg_temp.stop() IS DISTINCT FROM 'null'::jsonb THEN RAISE EXCEPTION 'ended session must give no light_stop'; END IF;

  -- 11. Exact refusals: wrong key, another club's member, a member not on the booking.
  PERFORM pg_temp.reset();
  BEGIN
    PERFORM public.mobile_booking_detail_payload('bad','11111111-0000-0000-0000-000000000001',
      'aaaaaaaa-0000-0000-0000-000000000001','bbbbbbbb-0000-0000-0000-000000000001');
    RAISE EXCEPTION 'wrong key accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM public.mobile_booking_detail_payload('good','11111111-0000-0000-0000-000000000002',
      'aaaaaaaa-0000-0000-0000-000000000003','bbbbbbbb-0000-0000-0000-000000000001');
    RAISE EXCEPTION 'other club accepted';
  EXCEPTION WHEN no_data_found THEN NULL; END;
  BEGIN
    PERFORM public.mobile_booking_detail_payload('good','11111111-0000-0000-0000-000000000001',
      'aaaaaaaa-0000-0000-0000-000000000003','bbbbbbbb-0000-0000-0000-000000000001');
    RAISE EXCEPTION 'unrelated member accepted';
  EXCEPTION WHEN no_data_found THEN NULL; END;
END $$;
