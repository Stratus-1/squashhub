SELECT set_config('test.uid','33333333-3333-3333-3333-333333333333',false);
DO $$ DECLARE result jsonb; BEGIN
 result:=respond_tournament_invite_public(repeat('f',64),true,NULL,ARRAY[1]);
 IF result->>'status'<>'paid' OR NOT EXISTS(SELECT 1 FROM club_champs_registrations WHERE id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' AND confirmed_at IS NOT NULL AND registration_status='registered' AND fee_status='not_required') THEN RAISE EXCEPTION 'Chairman free public entry failed'; END IF;
 IF (SELECT count(*) FROM club_member_fee_payments WHERE fee_type='tournament_entry')<>1 THEN RAISE EXCEPTION 'Free entry raised a fee'; END IF;
 result:=respond_tournament_invite_public(repeat('f',64),true,NULL,NULL);
 IF result->>'already'<>'true' THEN RAISE EXCEPTION 'Repeat acceptance not idempotent'; END IF;
 IF EXISTS(SELECT 1 FROM chairman_action_context) THEN RAISE EXCEPTION 'Context leaked after acceptance'; END IF;
 -- Decline uses the same scoped authority and clears it.
 PERFORM respond_tournament_invite_public(repeat('f',64),false,NULL,NULL);
 IF (SELECT status FROM club_champs_registrations WHERE id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa')<>'cancelled' THEN RAISE EXCEPTION 'Decline failed'; END IF;
 IF EXISTS(SELECT 1 FROM chairman_action_context) THEN RAISE EXCEPTION 'Context leaked after decline'; END IF;
 -- No bypass for direct financial mutations.
 BEGIN UPDATE club_champs_registrations SET status='waived' WHERE id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'; RAISE EXCEPTION 'Waiver bypass'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 -- Failed category validation rolls back the private context.
 BEGIN PERFORM respond_tournament_invite_public(repeat('f',64),true,NULL,ARRAY[99]); RAISE EXCEPTION 'Invalid category accepted'; EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Please choose%' THEN RAISE; END IF; END;
 IF EXISTS(SELECT 1 FROM chairman_action_context) THEN RAISE EXCEPTION 'Failed action leaked context'; END IF;
END $$;
-- New paid invitation: an unpaid assessment, never a payment/waiver.
SELECT set_config('test.uid','',false);
INSERT INTO club_champs_registrations(id,champ_id,club_member_id,status,invite_token) VALUES('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','44444444-4444-4444-4444-444444444444','33333333-3333-3333-3333-333333333333','invited',repeat('p',64));
SELECT set_config('test.uid','33333333-3333-3333-3333-333333333333',false);
DO $$ DECLARE result jsonb; f uuid; BEGIN
 result:=respond_tournament_invite_public(repeat('p',64),true,NULL,ARRAY[1]);
 f:=(result->>'fee_payment_id')::uuid;
 IF result->>'status'<>'pending_payment' OR f IS NULL OR NOT EXISTS(SELECT 1 FROM club_member_fee_payments WHERE id=f AND amount=150 AND NOT paid) THEN RAISE EXCEPTION 'Paid invitation assessment failed'; END IF;
 PERFORM respond_tournament_invite_public(repeat('p',64),true,NULL,NULL);
 IF EXISTS(SELECT 1 FROM chairman_action_context) THEN RAISE EXCEPTION 'Paid entry leaked context'; END IF;
 BEGIN UPDATE club_member_fee_payments SET paid=true WHERE id=f; RAISE EXCEPTION 'Payment bypass'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
-- Wrong owner without verification stays refused; anonymous verified reply remains valid.
SELECT set_config('test.uid','66666666-6666-6666-6666-666666666666',false);
DO $$ BEGIN
 BEGIN PERFORM respond_tournament_invite_public(repeat('f',64),true,NULL,ARRAY[1]); RAISE EXCEPTION 'Wrong owner accepted'; EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'We could not verify%' THEN RAISE; END IF; END;
END $$;
SELECT set_config('test.uid','',false);
SELECT respond_tournament_invite_public(repeat('f',64),true,'verified',ARRAY[1]);
DO $$ BEGIN IF EXISTS(SELECT 1 FROM chairman_action_context) THEN RAISE EXCEPTION 'Anonymous reply created context'; END IF; END $$;
