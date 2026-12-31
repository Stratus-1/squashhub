SELECT self_schedule_champ_match('55555555-5555-5555-5555-555555555555',13,'2027-01-12','18:00',30);
DO $$ DECLARE b uuid; BEGIN
 SELECT booking_id INTO b FROM club_champs_matches WHERE id='55555555-5555-5555-5555-555555555555';
 IF booking_light_fee_per_hour(b)<>0 OR booking_light_fee_per_hour(b,'44444444-4444-4444-4444-444444444444')<>0 THEN RAISE EXCEPTION 'Player block charged lights'; END IF;
 UPDATE bookings SET external_id='not-the-tournament-plan' WHERE status='cancelled';
 IF booking_light_fee_per_hour(b)<>60 THEN RAISE EXCEPTION 'A forged/unrelated block exempted fees'; END IF;
 UPDATE bookings SET external_id='sbs:plan:player-block:0' WHERE status='cancelled';
 IF NOT booking_uses_free_tournament_block(b) THEN RAISE EXCEPTION 'Valid consumed block not recognised'; END IF;
 UPDATE bookings SET source='squashhub' WHERE id=b;
 IF booking_light_fee_per_hour(b)<>60 THEN RAISE EXCEPTION 'Ordinary booking became free'; END IF;
END $$;
TRUNCATE bookings;
UPDATE club_champs_matches SET booking_id=null;
INSERT INTO bookings(club_id,source,external_id,court_id,date,start_time,end_time,status,external_booker_name)
SELECT '22222222-2222-2222-2222-222222222222','club_event','sbs:plan:player-block:'||n||':40',13,'2027-01-15','18:00'::time+n*interval '40 minutes','18:40'::time+n*interval '40 minutes','active','Club Championships — Test Champs' FROM generate_series(0,2) n;
SELECT self_schedule_champ_match('55555555-5555-5555-5555-555555555555',13,'2027-01-15','18:00',40);
DO $$ DECLARE b uuid; BEGIN
 SELECT booking_id INTO b FROM club_champs_matches WHERE id='55555555-5555-5555-5555-555555555555';
 IF NOT EXISTS(SELECT 1 FROM bookings WHERE id=b AND start_time='18:00' AND end_time='18:40') THEN RAISE EXCEPTION '40-minute booking changed'; END IF;
 IF (SELECT count(*) FROM bookings WHERE status='active' AND external_id LIKE 'sbs:%')<>2 THEN RAISE EXCEPTION '40-minute booking consumed other slots'; END IF;
 IF booking_light_fee_per_hour(b)<>0 THEN RAISE EXCEPTION '40-minute free block charged'; END IF;
END $$;
