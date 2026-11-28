CREATE FUNCTION public.assert_true(v boolean, msg text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN
  IF v IS DISTINCT FROM true THEN RAISE EXCEPTION 'FAILED: %',msg; END IF;
END $$;
CREATE FUNCTION public.expect_error(stmt text, expected text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN
  BEGIN EXECUTE stmt; EXCEPTION WHEN OTHERS THEN
    IF position(expected IN SQLERRM)>0 THEN RETURN; END IF;
    RAISE EXCEPTION 'Unexpected refusal: %',SQLERRM;
  END;
  RAISE EXCEPTION 'Expected refusal: %',expected;
END $$;
INSERT INTO tournaments VALUES
 ('00000000-0000-0000-0000-000000000001','11111111-1111-1111-1111-111111111111','2026-11-28 18:00+00','doubles','{"2":"singles"}','{"category_types":{"1":"mens","2":"open","3":"mixed"}}'),
 ('00000000-0000-0000-0000-000000000002','11111111-1111-1111-1111-111111111111','2026-11-01','doubles','{}','{}'),
 ('00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000090','2026-11-28 18:00+00','doubles','{}','{}');
SELECT assert_true(NOT _tournament_entry_pilot('00000000-0000-0000-0000-000000000001'),'missing flag is off');
INSERT INTO club_beta_features VALUES ('11111111-1111-1111-1111-111111111111','tournament_entry_safeguards'),('00000000-0000-0000-0000-000000000090','tournament_entry_safeguards');
SELECT assert_true(_tournament_entry_pilot('00000000-0000-0000-0000-000000000001'),'new Riverside opt-in');
SELECT assert_true(NOT _tournament_entry_pilot('00000000-0000-0000-0000-000000000002'),'existing Riverside protected');
SELECT assert_true(NOT _tournament_entry_pilot('00000000-0000-0000-0000-000000000003'),'other clubs protected even if flagged');
SELECT set_config('app.tournament_join','1',false);
SELECT expect_error($q$INSERT INTO club_members(id,club_id,join_kind,joined_via_tournament_id,gender) VALUES
 ('00000000-0000-0000-0000-000000000010','00000000-0000-0000-0000-000000000091','new','00000000-0000-0000-0000-000000000001','Men')$q$,'not accepting new membership');
SELECT expect_error($q$INSERT INTO club_members(id,club_id,join_kind,joined_via_tournament_id) VALUES
 ('00000000-0000-0000-0000-000000000010','00000000-0000-0000-0000-000000000091','existing_unlisted','00000000-0000-0000-0000-000000000001')$q$,'gender');
INSERT INTO club_members(id,club_id,person_id,join_kind,joined_via_tournament_id,gender) VALUES
 ('00000000-0000-0000-0000-000000000010','00000000-0000-0000-0000-000000000091','00000000-0000-0000-0000-000000000080','existing_unlisted','00000000-0000-0000-0000-000000000001','Men');
SELECT assert_true((SELECT is_pending_approval AND billing_exempt FROM club_members WHERE id='00000000-0000-0000-0000-000000000010'),'unlisted links stay pending/exempt');
SELECT expect_error($q$INSERT INTO club_members(id,club_id,person_id,join_kind,joined_via_tournament_id,gender) VALUES
 ('00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000091','00000000-0000-0000-0000-000000000080','existing_unlisted','00000000-0000-0000-0000-000000000001','Men')$q$,'already has a record');
SELECT expect_error($q$INSERT INTO club_members(id,club_id,join_kind,joined_via_tournament_id,gender,billing_exempt) VALUES
 ('00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000091','existing_unlisted','00000000-0000-0000-0000-000000000001','Men',false)$q$,'pending club approval');
SELECT set_config('test.applications','true',false);
INSERT INTO club_members(id,club_id,join_kind,joined_via_tournament_id,gender) VALUES
 ('00000000-0000-0000-0000-000000000012','00000000-0000-0000-0000-000000000091','new','00000000-0000-0000-0000-000000000001','Ladies');
SELECT set_config('app.tournament_join','',false);
SELECT set_config('app.tournament_join','1',false);
INSERT INTO club_members(id,club_id,join_kind,joined_via_tournament_id,gender,role,is_pending_approval) VALUES
 ('00000000-0000-0000-0000-000000000013','11111111-1111-1111-1111-111111111111','guest','00000000-0000-0000-0000-000000000001','Ladies','visitor',false);
SELECT assert_true((SELECT role='visitor' AND billing_exempt FROM club_members WHERE id='00000000-0000-0000-0000-000000000013'),'permitted tournament guests remain visitors, not membership applications');
SELECT expect_error($q$INSERT INTO club_members(id,club_id,join_kind,joined_via_tournament_id,gender,role,is_pending_approval) VALUES
 ('00000000-0000-0000-0000-000000000014','00000000-0000-0000-0000-000000000091','guest','00000000-0000-0000-0000-000000000001','Ladies','member',false)$q$,'pending club approval');
SELECT set_config('app.tournament_join','',false);
INSERT INTO club_champs_registrations VALUES
 ('00000000-0000-0000-0000-000000000070','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000010','registered',ARRAY[1,2,3]),
 ('00000000-0000-0000-0000-000000000071','00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000010','registered',ARRAY[1]),
 ('00000000-0000-0000-0000-000000000072','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000010','registered',ARRAY[2]);
SELECT assert_true(champ_registration_payable('00000000-0000-0000-0000-000000000070') IS NOT NULL,'unpaid entry remains registered but incomplete pairs cannot pay');
SELECT assert_true(champ_registration_payable('00000000-0000-0000-0000-000000000071') IS NULL,'existing tournament keeps legacy readiness');
SELECT assert_true(champ_registration_payable('00000000-0000-0000-0000-000000000072') IS NULL,'singles needs no pair');
INSERT INTO champ_doubles_pairs(id,champ_id,group_number,member_a,member_b,status) VALUES
 ('00000000-0000-0000-0000-000000000061','00000000-0000-0000-0000-000000000001',1,'00000000-0000-0000-0000-000000000010','00000000-0000-0000-0000-000000000020','awaiting_payment');
SELECT assert_true(champ_registration_payable('00000000-0000-0000-0000-000000000070') IS NOT NULL,'one pair cannot cover another doubles category');
INSERT INTO champ_doubles_pairs(id,champ_id,group_number,member_a,member_b,status) VALUES
 ('00000000-0000-0000-0000-000000000063','00000000-0000-0000-0000-000000000001',3,'00000000-0000-0000-0000-000000000010','00000000-0000-0000-0000-000000000030','pending');
SELECT assert_true(champ_registration_payable('00000000-0000-0000-0000-000000000070') IS NOT NULL,'pending nomination not accepted');
UPDATE champ_doubles_pairs SET status='awaiting_payment' WHERE id='00000000-0000-0000-0000-000000000063';
SELECT assert_true(champ_registration_payable('00000000-0000-0000-0000-000000000070') IS NULL,'different partners per category work');
INSERT INTO champ_doubles_pairs(id,champ_id,group_number,member_a,member_b,status) VALUES
 ('00000000-0000-0000-0000-000000000062','00000000-0000-0000-0000-000000000001',1,'00000000-0000-0000-0000-000000000010','00000000-0000-0000-0000-000000000040','confirmed');
SELECT assert_true(champ_registration_payable('00000000-0000-0000-0000-000000000070') IS NOT NULL,'duplicate active pairs refuse payment');
SELECT set_config('test.family','true',false);
INSERT INTO club_champs_registrations VALUES
 ('00000000-0000-0000-0000-000000000073','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000060','registered',ARRAY[1,3]);
INSERT INTO champ_doubles_pairs VALUES
 ('00000000-0000-0000-0000-000000000065','00000000-0000-0000-0000-000000000001',1,'00000000-0000-0000-0000-000000000021','00000000-0000-0000-0000-000000000022','awaiting_payment','00000000-0000-0000-0000-000000000060','family');
SELECT assert_true(champ_registration_payable('00000000-0000-0000-0000-000000000073') IS NOT NULL,'one managed family pair does not cover all categories');
INSERT INTO champ_doubles_pairs VALUES
 ('00000000-0000-0000-0000-000000000066','00000000-0000-0000-0000-000000000001',3,'00000000-0000-0000-0000-000000000023','00000000-0000-0000-0000-000000000024','awaiting_payment','00000000-0000-0000-0000-000000000060','family');
SELECT assert_true(champ_registration_payable('00000000-0000-0000-0000-000000000073') IS NULL,'family payer may pay exact pairs without being a playing partner');
SELECT assert_true(NOT has_function_privilege('anon','public.champ_registration_payable(uuid)','EXECUTE'),'payment guard remains service-only');