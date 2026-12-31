CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
ALTER TABLE clubs ADD COLUMN light_fee_per_hour numeric DEFAULT 60;
CREATE TABLE tournaments(id uuid PRIMARY KEY,club_id uuid,beta_lifecycle jsonb);
INSERT INTO tournaments SELECT id,club_id,'{"answers":{"planId":"plan"}}'::jsonb FROM club_champs;
CREATE TABLE club_booking_category_rules(peak_light_fee_per_hour numeric,normal_light_fee_per_hour numeric);
CREATE FUNCTION _booking_category_rule(uuid) RETURNS club_booking_category_rules LANGUAGE sql AS $$ SELECT null::numeric,null::numeric $$;
CREATE FUNCTION club_peak_window(clubs,date) RETURNS TABLE(peak_start time,peak_end time) LANGUAGE sql AS $$ SELECT '17:00'::time,'21:00'::time $$;
UPDATE bookings SET external_id='sbs:plan:player-block:'||external_id WHERE source='club_event';
INSERT INTO clubs(id) VALUES('22222222-2222-2222-2222-222222222222');
