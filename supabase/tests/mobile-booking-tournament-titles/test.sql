-- Isolated checks for championship labels on the two existing Player booking payloads.
CREATE TABLE public.club_members(
  id uuid PRIMARY KEY, club_id uuid NOT NULL, user_id uuid, name text
);
CREATE TABLE public.profiles(id uuid PRIMARY KEY, name text);
CREATE TABLE public.courts(id integer PRIMARY KEY, club_id uuid NOT NULL, name text, venue_name text);
CREATE TABLE public.bookings(
  id uuid PRIMARY KEY, club_id uuid NOT NULL, court_id integer NOT NULL,
  club_member_id uuid, opponent_member_id uuid, opponent_id uuid,
  date date NOT NULL, start_time time NOT NULL, end_time time NOT NULL,
  status text, booking_type text, is_friendly boolean, guest_name text,
  source text, external_id text, gobook_sync_status text, gobook_sync_error text,
  challenge_id uuid, lights_requested boolean DEFAULT false, light_fee_split text,
  shelly_schedule_on_id text, shelly_schedule_off_id text, created_at timestamptz DEFAULT now()
);
CREATE TABLE public.tournaments(id uuid PRIMARY KEY, club_id uuid NOT NULL, name text, group_labels jsonb);
CREATE TABLE public.club_champs_matches(
  id uuid PRIMARY KEY, champ_id uuid NOT NULL, booking_id uuid,
  player_a_member_id uuid, player_b_member_id uuid,
  partner_a_member_id uuid, partner_b_member_id uuid,
  group_number integer, is_bye boolean DEFAULT false,
  placeholder_a text, placeholder_b text
);
CREATE FUNCTION public.mobile_internal_secret_ok(p text) RETURNS boolean
LANGUAGE sql STABLE AS $$ SELECT p = 'good' $$;

-- Exact current row-payload shape before the prepared additive patch.
CREATE FUNCTION public.mobile_booking_row_payload(p_booking bookings)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT jsonb_build_object(
    'id', p_booking.id,
    'club_id', p_booking.club_id,
    'club_member_id', p_booking.club_member_id,
    'player_member_id', p_booking.club_member_id,
    'player_name', booker.name,
    'court_id', p_booking.court_id,
    'court_name', court.name,
    'court_type', COALESCE(court.venue_name, 'Court'),
    'date', p_booking.date,
    'start_time', p_booking.start_time,
    'end_time', p_booking.end_time,
    'status', p_booking.status,
    'booking_type', p_booking.booking_type,
    'is_friendly', p_booking.is_friendly,
    'guest_name', p_booking.guest_name,
    'opponent_member_id', p_booking.opponent_member_id,
    'opponent_name', opponent.name,
    'source', p_booking.source,
    'external_id', p_booking.external_id,
    'gobook_sync_status', p_booking.gobook_sync_status,
    'gobook_sync_error', p_booking.gobook_sync_error,
    'challenge_id', p_booking.challenge_id,
    'lights_requested', p_booking.lights_requested,
    'light_fee_split', p_booking.light_fee_split,
    'light_status', CASE
      WHEN p_booking.lights_requested AND p_booking.shelly_schedule_on_id IS NOT NULL AND p_booking.shelly_schedule_off_id IS NOT NULL THEN 'scheduled'
      WHEN p_booking.lights_requested THEN 'requested'
      ELSE 'not_requested'
    END,
    'canManage', (
      COALESCE(p_booking.source, 'squashhub') = 'squashhub'
      AND COALESCE(p_booking.status, 'active') = 'active'
    ),
    'canCancel', COALESCE(p_booking.status, 'active') = 'active',
    'canMove', (
      COALESCE(p_booking.source, 'squashhub') = 'squashhub'
      AND COALESCE(p_booking.status, 'active') = 'active'
    ),
    'created_at', p_booking.created_at
  )
  FROM public.courts court
  LEFT JOIN public.club_members booker ON booker.id = p_booking.club_member_id
  LEFT JOIN public.club_members opponent ON opponent.id = p_booking.opponent_member_id
  WHERE court.id = p_booking.court_id;
$function$;

-- Minimal home builder with the live booking JSON and anchors verbatim. The
-- unrelated club/player/device projections are not needed for this contract test.
CREATE FUNCTION public.mobile_player_home_payload_base(
  p_sync_secret text, p_club_id uuid, p_member_id uuid,
  p_from date DEFAULT CURRENT_DATE, p_to date DEFAULT CURRENT_DATE + 7
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  v_member public.club_members%ROWTYPE; v_bookings jsonb;
BEGIN
  IF NOT public.mobile_internal_secret_ok(p_sync_secret) THEN RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_member FROM public.club_members WHERE id = p_member_id AND club_id = p_club_id LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Member does not belong to selected club' USING ERRCODE = '42501'; END IF;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id',b.id,'club_id',b.club_id,'club_member_id',b.club_member_id,'player_member_id',b.club_member_id,'player_name',booker.name,'court_id',b.court_id,'court_name',court.name,'court_type',COALESCE(court.venue_name,'Court'),'date',b.date,'start_time',b.start_time,'end_time',b.end_time,'status',b.status,'booking_type',b.booking_type,'is_friendly',b.is_friendly,'guest_name',b.guest_name,'opponent_member_id',COALESCE(b.opponent_member_id,b.opponent_id),'opponent_name',opponent.name,'source',b.source,'external_id',b.external_id,'gobook_sync_status',b.gobook_sync_status,'gobook_sync_error',b.gobook_sync_error,'challenge_id',b.challenge_id,'lights_requested',b.lights_requested,'light_fee_split',b.light_fee_split,'light_status',CASE WHEN b.lights_requested AND b.shelly_schedule_on_id IS NOT NULL AND b.shelly_schedule_off_id IS NOT NULL THEN 'scheduled' WHEN b.lights_requested THEN 'requested' ELSE 'not_requested' END,'created_at',b.created_at) ORDER BY b.date,b.start_time),'[]'::jsonb) INTO v_bookings FROM public.bookings b LEFT JOIN public.courts court ON court.id=b.court_id LEFT JOIN public.club_members booker ON booker.id=b.club_member_id LEFT JOIN public.club_members opponent ON opponent.id=COALESCE(b.opponent_member_id,b.opponent_id) WHERE b.club_id=p_club_id AND b.date>=COALESCE(p_from,CURRENT_DATE) AND b.date<=COALESCE(p_to,CURRENT_DATE+7) AND lower(COALESCE(b.status,''))<>'cancelled';
  RETURN jsonb_build_object('bookings',v_bookings);
END; $function$;

REVOKE ALL ON FUNCTION public.mobile_booking_row_payload(public.bookings) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mobile_booking_row_payload(public.bookings) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.mobile_player_home_payload_base(text,uuid,uuid,date,date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mobile_player_home_payload_base(text,uuid,uuid,date,date) TO service_role;

INSERT INTO public.profiles VALUES ('bbbbbbbb-0000-0000-0000-000000000008','Pat Profile');
INSERT INTO public.club_members VALUES
  ('aaaaaaaa-0000-0000-0000-000000000001','11111111-0000-0000-0000-000000000001',NULL,'Tiaan Goosen'),
  ('aaaaaaaa-0000-0000-0000-000000000002','11111111-0000-0000-0000-000000000001',NULL,'  Duane Rossouw '),
  ('aaaaaaaa-0000-0000-0000-000000000003','11111111-0000-0000-0000-000000000001',NULL,'Jane Smith'),
  ('aaaaaaaa-0000-0000-0000-000000000004','11111111-0000-0000-0000-000000000001',NULL,'John Brown'),
  ('aaaaaaaa-0000-0000-0000-000000000005','11111111-0000-0000-0000-000000000001',NULL,'Event Creator'),
  ('aaaaaaaa-0000-0000-0000-000000000006','22222222-0000-0000-0000-000000000001',NULL,'Other Club'),
  ('aaaaaaaa-0000-0000-0000-000000000007','11111111-0000-0000-0000-000000000001',NULL,'Mad Dog'),
  ('aaaaaaaa-0000-0000-0000-000000000008','11111111-0000-0000-0000-000000000001','bbbbbbbb-0000-0000-0000-000000000008',NULL),
  ('aaaaaaaa-0000-0000-0000-000000000009','11111111-0000-0000-0000-000000000001',NULL,'Cher');
INSERT INTO public.courts VALUES
  (1,'11111111-0000-0000-0000-000000000001','Court 1','Main venue'),
  (2,'22222222-0000-0000-0000-000000000001','Court 2','Other venue');
INSERT INTO public.tournaments VALUES
  ('11111111-1111-1111-1111-111111111111','11111111-0000-0000-0000-000000000001','Uitsig Club Champs 2026',
   '{"2":"Mens B · Singles","3":"6","4":"  Ladies A  "}'::jsonb),
  ('22222222-2222-2222-2222-222222222222','22222222-0000-0000-0000-000000000001','Other Club Champs','{}'::jsonb);

INSERT INTO public.club_champs_matches VALUES
  ('f0000000-0000-0000-0000-000000000001','11111111-1111-1111-1111-111111111111','e0000000-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000002',NULL,NULL,2,false),
  ('f0000000-0000-0000-0000-000000000002','11111111-1111-1111-1111-111111111111','e0000000-0000-0000-0000-000000000002','aaaaaaaa-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000002','aaaaaaaa-0000-0000-0000-000000000003','aaaaaaaa-0000-0000-0000-000000000004',2,false),
  ('f0000000-0000-0000-0000-000000000003','11111111-1111-1111-1111-111111111111','e0000000-0000-0000-0000-000000000003','aaaaaaaa-0000-0000-0000-000000000001',NULL,NULL,NULL,2,true),
  ('f0000000-0000-0000-0000-000000000004','11111111-1111-1111-1111-111111111111','e0000000-0000-0000-0000-000000000004',NULL,'aaaaaaaa-0000-0000-0000-000000000002',NULL,NULL,2,false),
  ('f0000000-0000-0000-0000-000000000005','11111111-1111-1111-1111-111111111111','e0000000-0000-0000-0000-000000000005',NULL,NULL,NULL,NULL,3,false),
  ('f0000000-0000-0000-0000-000000000006','11111111-1111-1111-1111-111111111111','e0000000-0000-0000-0000-000000000010',NULL,NULL,NULL,NULL,4,false),
  ('f0000000-0000-0000-0000-000000000007','11111111-1111-1111-1111-111111111111','e0000000-0000-0000-0000-000000000011',NULL,NULL,NULL,NULL,9,false),
  ('f0000000-0000-0000-0000-000000000008','11111111-1111-1111-1111-111111111111','e0000000-0000-0000-0000-000000000012','aaaaaaaa-0000-0000-0000-000000000007','aaaaaaaa-0000-0000-0000-000000000002',NULL,NULL,2,false);
INSERT INTO public.club_champs_matches VALUES
  ('f0000000-0000-0000-0000-000000000009','11111111-1111-1111-1111-111111111111','e0000000-0000-0000-0000-000000000014',NULL,NULL,NULL,NULL,2,false,' Position 1 ','Winner SF2'),
  ('f0000000-0000-0000-0000-00000000000a','11111111-1111-1111-1111-111111111111','e0000000-0000-0000-0000-000000000015','aaaaaaaa-0000-0000-0000-000000000008','aaaaaaaa-0000-0000-0000-000000000009',NULL,NULL,2,false,'Position 3',NULL);

INSERT INTO public.bookings(
  id,club_id,court_id,club_member_id,opponent_member_id,opponent_id,date,start_time,end_time,
  status,booking_type,is_friendly,guest_name,source,external_id,gobook_sync_status,gobook_sync_error,
  lights_requested,light_fee_split
) VALUES
  ('e0000000-0000-0000-0000-000000000001','11111111-0000-0000-0000-000000000001',1,'aaaaaaaa-0000-0000-0000-000000000005',NULL,NULL,'2099-01-01','10:00','10:45','active','match',false,NULL,'club_event','champ:11111111-1111-1111-1111-111111111111:match:f0000000-0000-0000-0000-000000000001',NULL,NULL,true,'split'),
  ('e0000000-0000-0000-0000-000000000002','11111111-0000-0000-0000-000000000001',1,'aaaaaaaa-0000-0000-0000-000000000005',NULL,NULL,'2099-01-01','11:00','11:45','active','match',false,NULL,'club_event','champ:11111111-1111-1111-1111-111111111111:match:f0000000-0000-0000-0000-000000000002',NULL,NULL,true,'split'),
  ('e0000000-0000-0000-0000-000000000003','11111111-0000-0000-0000-000000000001',1,'aaaaaaaa-0000-0000-0000-000000000005',NULL,NULL,'2099-01-01','12:00','12:45','active','match',false,NULL,'club_event','champ:11111111-1111-1111-1111-111111111111:match:f0000000-0000-0000-0000-000000000003',NULL,NULL,true,'split'),
  ('e0000000-0000-0000-0000-000000000004','11111111-0000-0000-0000-000000000001',1,'aaaaaaaa-0000-0000-0000-000000000005',NULL,NULL,'2099-01-01','13:00','13:45','active','match',false,NULL,'club_event','champ:11111111-1111-1111-1111-111111111111:match:f0000000-0000-0000-0000-000000000004',NULL,NULL,true,'split'),
  ('e0000000-0000-0000-0000-000000000005','11111111-0000-0000-0000-000000000001',1,'aaaaaaaa-0000-0000-0000-000000000005',NULL,NULL,'2099-01-01','14:00','14:45','active','match',false,NULL,'club_event','champ:11111111-1111-1111-1111-111111111111:match:f0000000-0000-0000-0000-000000000005',NULL,NULL,true,'split'),
  ('e0000000-0000-0000-0000-000000000006','11111111-0000-0000-0000-000000000001',1,'aaaaaaaa-0000-0000-0000-000000000005',NULL,'aaaaaaaa-0000-0000-0000-000000000002','2099-01-01','15:00','15:45','active','friendly',true,'Thursday Socials','club_event',NULL,'pending',NULL,false,'booker'),
  ('e0000000-0000-0000-0000-000000000007','11111111-0000-0000-0000-000000000001',1,'aaaaaaaa-0000-0000-0000-000000000005',NULL,NULL,'2099-01-01','16:00','16:45','active','match',false,NULL,'club_event','champ:not-a-uuid:match:not-a-uuid',NULL,NULL,false,'booker'),
  ('e0000000-0000-0000-0000-000000000008','22222222-0000-0000-0000-000000000001',2,'aaaaaaaa-0000-0000-0000-000000000006',NULL,NULL,'2099-01-01','10:00','10:45','active','match',false,NULL,'club_event','champ:11111111-1111-1111-1111-111111111111:match:f0000000-0000-0000-0000-000000000001',NULL,NULL,false,'booker'),
  ('e0000000-0000-0000-0000-000000000009','11111111-0000-0000-0000-000000000001',1,'aaaaaaaa-0000-0000-0000-000000000005',NULL,NULL,'2099-01-01','17:00','17:45','active','match',false,NULL,'club_event','champ:22222222-2222-2222-2222-222222222222:match:f0000000-0000-0000-0000-000000000001',NULL,NULL,false,'booker'),
  ('e0000000-0000-0000-0000-000000000010','11111111-0000-0000-0000-000000000001',1,'aaaaaaaa-0000-0000-0000-000000000005',NULL,NULL,'2099-01-01','18:00','18:45','active','match',false,NULL,'club_event','champ:11111111-1111-1111-1111-111111111111:match:f0000000-0000-0000-0000-000000000006',NULL,NULL,false,'booker'),
  ('e0000000-0000-0000-0000-000000000011','11111111-0000-0000-0000-000000000001',1,'aaaaaaaa-0000-0000-0000-000000000005',NULL,NULL,'2099-01-01','19:00','19:45','active','match',false,NULL,'club_event','champ:11111111-1111-1111-1111-111111111111:match:f0000000-0000-0000-0000-000000000007',NULL,NULL,false,'booker'),
  ('e0000000-0000-0000-0000-000000000012','11111111-0000-0000-0000-000000000001',1,'aaaaaaaa-0000-0000-0000-000000000005',NULL,NULL,'2099-01-01','20:00','20:45','active','match',false,NULL,'club_event','champ:11111111-1111-1111-1111-111111111111:match:f0000000-0000-0000-0000-000000000008',NULL,NULL,false,'booker'),
  ('e0000000-0000-0000-0000-000000000013','11111111-0000-0000-0000-000000000001',1,'aaaaaaaa-0000-0000-0000-000000000005',NULL,NULL,'2099-01-01','21:00','21:45','active','match',false,NULL,'club_event','champ:------------------------------------:match:------------------------------------',NULL,NULL,false,'booker'),
  ('e0000000-0000-0000-0000-000000000014','11111111-0000-0000-0000-000000000001',1,'aaaaaaaa-0000-0000-0000-000000000005',NULL,NULL,'2099-01-01','22:00','22:45','active','match',false,NULL,'club_event','champ:11111111-1111-1111-1111-111111111111:match:f0000000-0000-0000-0000-000000000009',NULL,NULL,false,'booker'),
  ('e0000000-0000-0000-0000-000000000015','11111111-0000-0000-0000-000000000001',1,'aaaaaaaa-0000-0000-0000-000000000005',NULL,NULL,'2099-01-01','23:00','23:45','active','match',false,NULL,'club_event','champ:11111111-1111-1111-1111-111111111111:match:f0000000-0000-0000-0000-00000000000a',NULL,NULL,false,'booker');

CREATE TEMP TABLE baseline_rows AS
  SELECT b.id, public.mobile_booking_row_payload(b) AS payload FROM public.bookings b;
CREATE TEMP TABLE baseline_home AS
  SELECT public.mobile_player_home_payload_base('good','11111111-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000001','2099-01-01','2099-01-02') AS payload;
CREATE TEMP TABLE baseline_objects AS
  SELECT (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public') AS functions,
         (SELECT count(*) FROM pg_tables WHERE schemaname='public') AS tables;

\i :migration

CREATE FUNCTION pg_temp.row_payload(p_id uuid) RETURNS jsonb LANGUAGE sql AS $$
  SELECT public.mobile_booking_row_payload(b) FROM public.bookings b WHERE b.id=p_id
$$;
CREATE FUNCTION pg_temp.home_payload(p_club uuid DEFAULT '11111111-0000-0000-0000-000000000001', p_member uuid DEFAULT 'aaaaaaaa-0000-0000-0000-000000000001') RETURNS jsonb LANGUAGE sql AS $$
  SELECT public.mobile_player_home_payload_base('good',p_club,p_member,'2099-01-01','2099-01-02')
$$;
CREATE FUNCTION pg_temp.expect_label(p_id uuid, p_full text, p_compact text, p_context text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE r jsonb := pg_temp.row_payload(p_id);
BEGIN
  IF r->>'champ_title' IS DISTINCT FROM p_full OR r->>'champ_compact_title' IS DISTINCT FROM p_compact OR r->>'champ_context' IS DISTINCT FROM p_context THEN
    RAISE EXCEPTION 'Label mismatch for %: expected % / % / %, got %',p_id,p_full,p_compact,p_context,r;
  END IF;
END $$;

-- 1–10. Exact web-calendar title mapping (booking-label.ts): singles, doubles, bye, TBD,
-- empty match, numeric category, trimmed category, fallback category, placeholders, profile-name fallback.
SELECT pg_temp.expect_label('e0000000-0000-0000-0000-000000000001','Tiaan Goosen vs Duane Rossouw','T. Goosen v D. Rossouw','Uitsig Club Champs 2026 · Mens B · Singles');
SELECT pg_temp.expect_label('e0000000-0000-0000-0000-000000000002','Tiaan Goosen / Jane Smith vs Duane Rossouw / John Brown','T. Goosen / J. Smith v D. Rossouw / J. Brown','Uitsig Club Champs 2026 · Mens B · Singles');
SELECT pg_temp.expect_label('e0000000-0000-0000-0000-000000000003','Tiaan Goosen (bye)','T. Goosen (bye)','Uitsig Club Champs 2026 · Mens B · Singles');
SELECT pg_temp.expect_label('e0000000-0000-0000-0000-000000000004','TBD vs Duane Rossouw','TBD v D. Rossouw','Uitsig Club Champs 2026 · Mens B · Singles');
SELECT pg_temp.expect_label('e0000000-0000-0000-0000-000000000005','Uitsig Club Champs 2026 · League 6','Uitsig Club Champs 2026 · League 6','Uitsig Club Champs 2026 · League 6');
SELECT pg_temp.expect_label('e0000000-0000-0000-0000-000000000010','Uitsig Club Champs 2026 · Ladies A','Uitsig Club Champs 2026 · Ladies A','Uitsig Club Champs 2026 · Ladies A');
SELECT pg_temp.expect_label('e0000000-0000-0000-0000-000000000011','Uitsig Club Champs 2026 · League 9','Uitsig Club Champs 2026 · League 9','Uitsig Club Champs 2026 · League 9');
SELECT pg_temp.expect_label('e0000000-0000-0000-0000-000000000012','Mad Dog vs Duane Rossouw','M. Dog v D. Rossouw','Uitsig Club Champs 2026 · Mens B · Singles');
SELECT pg_temp.expect_label('e0000000-0000-0000-0000-000000000014','Position 1 vs Winner SF2','P. 1 v W. SF2','Uitsig Club Champs 2026 · Mens B · Singles');
SELECT pg_temp.expect_label('e0000000-0000-0000-0000-000000000015','Pat Profile vs Cher','P. Profile v Cher','Uitsig Club Champs 2026 · Mens B · Singles');

-- 9–13. Ordinary/malformed/cross-club/mismatched links stay null and cannot error or leak.
SELECT pg_temp.expect_label('e0000000-0000-0000-0000-000000000006',NULL,NULL,NULL);
SELECT pg_temp.expect_label('e0000000-0000-0000-0000-000000000007',NULL,NULL,NULL);
SELECT pg_temp.expect_label('e0000000-0000-0000-0000-000000000008',NULL,NULL,NULL);
SELECT pg_temp.expect_label('e0000000-0000-0000-0000-000000000009',NULL,NULL,NULL);
SELECT pg_temp.expect_label('e0000000-0000-0000-0000-000000000013',NULL,NULL,NULL);

DO $$
DECLARE r jsonb; h jsonb; old jsonb; item jsonb; baseline_item jsonb; b public.bookings; rec record;
BEGIN
  -- 13. All three keys exist on every row; removing them reproduces every legacy value exactly.
  FOR rec IN SELECT public.mobile_booking_row_payload(bk) AS payload, bk.id FROM public.bookings bk LOOP
    r := rec.payload;
    IF NOT (r ? 'champ_title') OR NOT (r ? 'champ_compact_title') OR NOT (r ? 'champ_context') THEN
      RAISE EXCEPTION 'Missing additive key on %: %',rec.id,r;
    END IF;
    SELECT payload INTO old FROM baseline_rows WHERE id=rec.id;
    IF r - 'champ_title' - 'champ_compact_title' - 'champ_context' IS DISTINCT FROM old THEN
      RAISE EXCEPTION 'Legacy row payload changed for %: old %, new %',rec.id,old,r;
    END IF;
  END LOOP;

  -- 14. A fabricated or retargeted composite cannot resolve another booking's championship.
  SELECT * INTO b FROM public.bookings WHERE id='e0000000-0000-0000-0000-000000000001';
  b.id := gen_random_uuid();
  r := public.mobile_booking_row_payload(b);
  IF r->>'champ_title' IS NOT NULL OR r->>'champ_context' IS NOT NULL THEN RAISE EXCEPTION 'Fabricated booking resolved labels: %',r; END IF;
  SELECT * INTO b FROM public.bookings WHERE id='e0000000-0000-0000-0000-000000000001';
  b.club_id := '22222222-0000-0000-0000-000000000001';
  r := public.mobile_booking_row_payload(b);
  IF r->>'champ_title' IS NOT NULL THEN RAISE EXCEPTION 'Retargeted club resolved labels: %',r; END IF;

  -- 15. Home includes exactly the same three values and preserves all old home fields,
  -- including its historical opponent_id fallback (the row payload stays direct-only).
  h := pg_temp.home_payload();
  FOR rec IN SELECT value FROM jsonb_array_elements(h->'bookings') LOOP
    item := rec.value;
    SELECT p INTO baseline_item FROM jsonb_array_elements((SELECT payload->'bookings' FROM baseline_home)) p WHERE p->>'id'=item->>'id';
    IF item - 'champ_title' - 'champ_compact_title' - 'champ_context' IS DISTINCT FROM baseline_item THEN
      RAISE EXCEPTION 'Legacy home booking changed: old %, new %',baseline_item,item;
    END IF;
    IF item->'champ_title' IS DISTINCT FROM pg_temp.row_payload((item->>'id')::uuid)->'champ_title'
       OR item->'champ_compact_title' IS DISTINCT FROM pg_temp.row_payload((item->>'id')::uuid)->'champ_compact_title'
       OR item->'champ_context' IS DISTINCT FROM pg_temp.row_payload((item->>'id')::uuid)->'champ_context' THEN
      RAISE EXCEPTION 'Home and row labels differ: %',item;
    END IF;
  END LOOP;
  SELECT value INTO item FROM jsonb_array_elements(h->'bookings') WHERE value->>'id'='e0000000-0000-0000-0000-000000000006';
  IF item->>'opponent_member_id' <> 'aaaaaaaa-0000-0000-0000-000000000002' THEN RAISE EXCEPTION 'Home opponent fallback changed: %',item; END IF;
  IF pg_temp.row_payload('e0000000-0000-0000-0000-000000000006')->>'opponent_member_id' IS NOT NULL THEN RAISE EXCEPTION 'Row opponent semantics changed'; END IF;

  -- 16. Cross-club home output remains scoped and null.
  h := pg_temp.home_payload('22222222-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000006');
  SELECT value INTO item FROM jsonb_array_elements(h->'bookings') WHERE value->>'id'='e0000000-0000-0000-0000-000000000008';
  IF item->>'champ_title' IS NOT NULL OR item->>'champ_context' IS NOT NULL THEN RAISE EXCEPTION 'Cross-club home leak: %',item; END IF;

  -- 17. Existing internal-secret and member/club checks still refuse exactly.
  BEGIN
    PERFORM public.mobile_player_home_payload_base('bad','11111111-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000001','2099-01-01','2099-01-02');
    RAISE EXCEPTION 'Wrong secret accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM public.mobile_player_home_payload_base('good','11111111-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000006','2099-01-01','2099-01-02');
    RAISE EXCEPTION 'Other-club member accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  -- 18. No table or function was created by the migration.
  IF (SELECT functions FROM baseline_objects) <> (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public')
     OR (SELECT tables FROM baseline_objects) <> (SELECT count(*) FROM pg_tables WHERE schemaname='public') THEN
    RAISE EXCEPTION 'Migration created a new table or function';
  END IF;
END $$;

-- 19. Function security/volatility/search_path and grants are unchanged.
DO $$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.proname='mobile_booking_row_payload' AND p.prosecdef AND p.provolatile='s'
      AND p.proconfig=ARRAY['search_path=public']) THEN RAISE EXCEPTION 'Row payload metadata changed'; END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.proname='mobile_player_home_payload_base' AND p.prosecdef AND p.provolatile='v'
      AND p.proconfig=ARRAY['search_path=public']) THEN RAISE EXCEPTION 'Home payload metadata changed'; END IF;
  IF EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace,
    LATERAL aclexplode(p.proacl) acl
    WHERE n.nspname='public' AND p.proname IN ('mobile_booking_row_payload','mobile_player_home_payload_base')
      AND acl.grantee=0 AND acl.privilege_type='EXECUTE') THEN
    RAISE EXCEPTION 'PUBLIC execute was granted';
  END IF;
  IF NOT has_function_privilege('anon','public.mobile_booking_row_payload(public.bookings)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.mobile_booking_row_payload(public.bookings)','EXECUTE')
     OR NOT has_function_privilege('service_role','public.mobile_booking_row_payload(public.bookings)','EXECUTE')
     OR NOT has_function_privilege('service_role','public.mobile_player_home_payload_base(text,uuid,uuid,date,date)','EXECUTE') THEN
    RAISE EXCEPTION 'Existing execute grant lost';
  END IF;
  IF has_function_privilege('anon','public.mobile_player_home_payload_base(text,uuid,uuid,date,date)','EXECUTE')
     OR has_function_privilege('authenticated','public.mobile_player_home_payload_base(text,uuid,uuid,date,date)','EXECUTE') THEN
    RAISE EXCEPTION 'Home base grant widened';
  END IF;
END $$;
