-- Each assertion pins a numerical or authorization rule; no production records are used.
DO $$ BEGIN
 IF _rating_score_based_delta(800,800,true,0)<>2.50 OR _rating_score_based_delta(800,800,false,0)<>-2.50 THEN RAISE EXCEPTION 'equal 3-0 must be +/-2.50'; END IF;
 IF _rating_score_based_delta(800,800,true,2)<>0.50 OR _rating_score_based_delta(800,800,false,2)<>-0.50 THEN RAISE EXCEPTION 'equal 3-2 must be +/-0.50'; END IF;
 IF _rating_score_based_delta(800,802,true,0)<>2.52 OR _rating_score_based_delta(802,800,false,0)<>-2.52 THEN RAISE EXCEPTION '800 beats 802 must be +/-2.52'; END IF;
 IF _rating_score_based_delta(920,690,true,1)<>0 OR _rating_score_based_delta(690,920,false,1)<>0.65 THEN RAISE EXCEPTION 'winner protection and non-zero-sum loser gain'; END IF;
 IF _rating_score_based_delta(920,690,true,2)<>0 OR _rating_score_based_delta(690,920,false,2)<>1.65 THEN RAISE EXCEPTION '920 v 690 close score'; END IF;
 IF _rating_score_based_delta(690,920,true,0)<>4.65 THEN RAISE EXCEPTION 'upset'; END IF;
 IF EXISTS(SELECT 1 FROM generate_series(600,1000,20) a CROSS JOIN generate_series(600,1000,20) b CROSS JOIN generate_series(0,2) g WHERE abs(_rating_score_based_delta(a,b,true,g))>10 OR abs(_rating_score_based_delta(a,b,false,g))>10) THEN RAISE EXCEPTION 'independent 10-point limit'; END IF;
 IF _rating_games_from_score('11-7, 8-11, 11-9, 11-5')<>ARRAY[3,1] OR _rating_games_from_score('0–3')<>ARRAY[0,3] THEN RAISE EXCEPTION 'saved game scores'; END IF;
 IF _rating_games_from_score('39-22') IS NOT NULL OR _rating_games_from_score('2-0') IS NOT NULL OR _rating_games_from_score('3-3') IS NOT NULL THEN RAISE EXCEPTION 'unsupported scores must not rate'; END IF;
 IF has_function_privilege('authenticated','_ladder_rating_change(uuid,uuid,numeric,boolean,text,uuid)','EXECUTE') OR has_function_privilege('anon','_rating_saved_games(uuid,uuid,boolean,text,uuid)','EXECUTE') THEN RAISE EXCEPTION 'private writer exposed'; END IF;
END $$;

INSERT INTO club_members VALUES ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001'),('20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001'),('20000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000002');
INSERT INTO ladder_configs VALUES ('10000000-0000-0000-0000-000000000001',true,true,true,true,true);
INSERT INTO club_member_ratings(club_member_id,club_id,rating,rated_results,updated_at) VALUES ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001',800,0,now()),('20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001',802,0,now());
INSERT INTO matches VALUES ('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001',true,false,'3-0',NULL,'2026-12-03',NULL,NULL);
SELECT ladder_rating_after_result('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002','challenge','30000000-0000-0000-0000-000000000001');
DO $$ BEGIN
 IF (SELECT rating_exact FROM club_member_ratings WHERE club_member_id='20000000-0000-0000-0000-000000000001')<>802.52 OR (SELECT rating_exact FROM club_member_ratings WHERE club_member_id='20000000-0000-0000-0000-000000000002')<>799.48 THEN RAISE EXCEPTION 'pre-match rating snapshot or precision'; END IF;
 IF (SELECT count(*) FROM club_member_rating_history WHERE model_version='score-based-1.0')<>2 THEN RAISE EXCEPTION 'versioned audit'; END IF;
END $$;

-- Confirming through the real AFTER trigger rates the saved row exactly once.
INSERT INTO matches VALUES ('30000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001',false,false,'3-2',NULL,'2026-12-03','80000000-0000-0000-0000-000000000001','ladder');
UPDATE matches SET confirmed=true WHERE id='30000000-0000-0000-0000-000000000002';
SELECT ladder_rating_after_result('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002','challenge','80000000-0000-0000-0000-000000000001');
DO $$ BEGIN IF (SELECT count(*) FROM club_member_rating_history WHERE source_id='30000000-0000-0000-0000-000000000002')<>2 THEN RAISE EXCEPTION 'saved challenge trigger or canonical alias deduplication'; END IF; END $$;
SELECT ladder_rating_after_result('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002','challenge','30000000-0000-0000-0000-000000000001');
DO $$ BEGIN IF (SELECT count(*) FROM club_member_rating_history WHERE source_id='30000000-0000-0000-0000-000000000001')<>2 THEN RAISE EXCEPTION 'retry counted twice'; END IF; END $$;

DO $$ DECLARE c uuid:='10000000-0000-0000-0000-000000000001'; m uuid:='20000000-0000-0000-0000-000000000001'; s uuid:='30000000-0000-0000-0000-000000000001'; BEGIN
 IF _rating_saved_games(c,'20000000-0000-0000-0000-000000000003',true,'challenge',s) IS NOT NULL THEN RAISE EXCEPTION 'foreign member'; END IF;
 IF _rating_saved_games(c,m,false,'challenge',s) IS NOT NULL THEN RAISE EXCEPTION 'wrong winner'; END IF;
 UPDATE matches SET match_date='2026-12-01';
 IF _rating_saved_games(c,m,true,'challenge',s) IS NOT NULL THEN RAISE EXCEPTION 'historical games remain proposal-only'; END IF;
 UPDATE matches SET match_date='2026-12-03',score='11-0, 11-0, 11-0';
 IF _rating_saved_games(c,m,true,'challenge',s) IS NOT NULL THEN RAISE EXCEPTION 'walkover'; END IF;
 UPDATE matches SET score='3-0',disputed=true;
 IF _rating_saved_games(c,m,true,'challenge',s) IS NOT NULL THEN RAISE EXCEPTION 'disputed'; END IF;
END $$;

INSERT INTO tournaments VALUES ('40000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
INSERT INTO club_champs_matches(id,champ_id,player_a_member_id,player_b_member_id,winner_member_id,status,score,scheduled_date) VALUES ('50000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','completed','3-1','2026-12-03');
DO $$ BEGIN
 IF _rating_saved_games('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001',true,'tournament','50000000-0000-0000-0000-000000000001')<>ARRAY[3,1] THEN RAISE EXCEPTION 'tournament score resolver'; END IF;
 UPDATE ladder_configs SET rating_from_tournament_singles=false;
 PERFORM ladder_rating_after_result('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002','tournament','50000000-0000-0000-0000-000000000001');
 IF EXISTS(SELECT 1 FROM club_member_rating_history WHERE source_id='50000000-0000-0000-0000-000000000001') THEN RAISE EXCEPTION 'category off'; END IF;
 UPDATE club_champs_matches SET score='39-22';
 IF _rating_saved_games('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001',true,'tournament','50000000-0000-0000-0000-000000000001') IS NOT NULL THEN RAISE EXCEPTION 'Bells rally totals must not rate'; END IF;
END $$;

INSERT INTO platform_league_fixtures VALUES ('60000000-0000-0000-0000-000000000001','2026-12-03');
INSERT INTO league_match_results VALUES ('70000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002',NULL,NULL,'away',false,2,3);
DO $$ BEGIN
 IF _rating_saved_games('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002',true,'league','70000000-0000-0000-0000-000000000001')<>ARRAY[2,3] THEN RAISE EXCEPTION 'league games'; END IF;
 PERFORM ladder_rating_after_result('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','league','70000000-0000-0000-0000-000000000001');
 PERFORM ladder_rating_after_result('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','system_league','70000000-0000-0000-0000-000000000001');
 IF (SELECT count(*) FROM club_member_rating_history WHERE source_id='70000000-0000-0000-0000-000000000001')<>2 THEN RAISE EXCEPTION 'league alias deduplication'; END IF;
 UPDATE league_match_results SET is_forfeit=true;
 IF _rating_saved_games('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002',true,'league','70000000-0000-0000-0000-000000000001') IS NOT NULL THEN RAISE EXCEPTION 'league forfeit'; END IF;
END $$;

-- Existing explicit admin proposal writers still use the legacy field, which must supersede exact values.
UPDATE club_member_ratings SET rating=850 WHERE club_member_id='20000000-0000-0000-0000-000000000001';
DO $$ BEGIN
 IF _ladder_rating_of('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001')<>850 THEN RAISE EXCEPTION 'legacy admin writer did not replace exact rating'; END IF;
END $$;