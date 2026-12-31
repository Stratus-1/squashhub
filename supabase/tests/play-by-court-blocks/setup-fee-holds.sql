INSERT INTO bookings(club_id,source,external_id,court_id,date,start_time,end_time,status,external_booker_name)
SELECT '22222222-2222-2222-2222-222222222222','club_event','sbs:plan:player-block:'||n,13,'2027-01-12','18:00'::time + n * interval '30 minutes','18:30'::time + n * interval '30 minutes','active','Club Championships — Test Champs' FROM generate_series(0,4) n;
