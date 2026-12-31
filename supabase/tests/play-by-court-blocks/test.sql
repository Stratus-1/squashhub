SELECT self_schedule_champ_match('55555555-5555-5555-5555-555555555555',13,'2027-01-12','18:00',30);
DO $$ BEGIN
 IF (SELECT count(*) FROM bookings WHERE status='active' AND external_id LIKE 'sbs:%') <> 4 THEN RAISE EXCEPTION 'First booking consumed the unused block'; END IF;
 IF NOT EXISTS(SELECT 1 FROM bookings WHERE external_id LIKE 'champ:%' AND start_time='18:00' AND end_time='18:30') THEN RAISE EXCEPTION 'First match duration changed'; END IF;
END $$;
SELECT self_schedule_champ_match('66666666-6666-6666-6666-666666666666',13,'2027-01-12','18:30',30);
DO $$ BEGIN
 IF (SELECT count(*) FROM bookings WHERE status='active' AND external_id LIKE 'sbs:%') <> 3 THEN RAISE EXCEPTION 'Second booking consumed the unused block'; END IF;
 IF (SELECT count(*) FROM club_champs_matches WHERE booking_id IS NOT NULL) <> 2 THEN RAISE EXCEPTION 'Fixture links missing'; END IF;
END $$;
SELECT set_config('test.owner','no',false);
DO $$ BEGIN
 BEGIN
  PERFORM self_schedule_champ_match('55555555-5555-5555-5555-555555555555',13,'2027-01-12','19:00',30);
  RAISE EXCEPTION 'Non-participant was allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('test.owner','yes',false);
INSERT INTO bookings(club_id,source,external_id,court_id,date,start_time,end_time,status,external_booker_name) VALUES('22222222-2222-2222-2222-222222222222','club_event','legacy-hold',13,'2027-01-13','18:00','20:30','active','Club Championships');
SELECT self_schedule_champ_match('55555555-5555-5555-5555-555555555555',13,'2027-01-13','18:00',30);
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM bookings WHERE external_id LIKE 'champ:%55555555' AND date='2027-01-13' AND end_time='20:30') THEN RAISE EXCEPTION 'Legacy whole-hold behaviour changed'; END IF;
END $$;
