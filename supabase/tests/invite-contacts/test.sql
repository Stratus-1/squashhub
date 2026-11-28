DO $$ BEGIN
 IF tournament_invite_contact_context(repeat('a',64)) <> '{"external":true,"needs_email":true,"needs_phone":true}'::jsonb THEN RAISE EXCEPTION 'External flags wrong'; END IF;
 IF (tournament_invite_contact_context(repeat('b',64))->>'external')::boolean THEN RAISE EXCEPTION 'Host misclassified'; END IF;
 BEGIN PERFORM tournament_invite_save_contact(repeat('a',64),'wrong','test@example.com','0821234567'); RAISE EXCEPTION 'Wrong verification accepted'; EXCEPTION WHEN OTHERS THEN IF SQLERRM='Wrong verification accepted' THEN RAISE; END IF; END;
 BEGIN PERFORM tournament_invite_save_contact(repeat('a',64),'Phillips','bad','0821234567'); RAISE EXCEPTION 'Bad email accepted'; EXCEPTION WHEN OTHERS THEN IF SQLERRM='Bad email accepted' THEN RAISE; END IF; END;
 BEGIN PERFORM tournament_invite_save_contact(repeat('a',64),'Phillips','test@example.com','123'); RAISE EXCEPTION 'Bad phone accepted'; EXCEPTION WHEN OTHERS THEN IF SQLERRM='Bad phone accepted' THEN RAISE; END IF; END;
 BEGIN PERFORM tournament_invite_save_contact(repeat('b',64),'Phillips','test@example.com','0821234567'); RAISE EXCEPTION 'Host write accepted'; EXCEPTION WHEN OTHERS THEN IF SQLERRM='Host write accepted' THEN RAISE; END IF; END;
 INSERT INTO profiles VALUES('00000000-0000-0000-0000-000000000004','occupied@example.com');
 BEGIN PERFORM tournament_invite_save_contact(repeat('a',64),'Phillips','occupied@example.com','0821234567'); RAISE EXCEPTION 'Other login accepted'; EXCEPTION WHEN OTHERS THEN IF SQLERRM='Other login accepted' THEN RAISE; END IF; END;
 PERFORM tournament_invite_save_contact(repeat('a',64),'Phillips',' TEST@example.com ','+27 82 123 4567');
 IF NOT EXISTS(SELECT 1 FROM club_members WHERE id='00000000-0000-0000-0000-000000000002' AND email='test@example.com' AND phone='+27 82 123 4567' AND user_id IS NULL AND role='member' AND balance=0 AND club_id='00000000-0000-0000-0000-000000000020') THEN RAISE EXCEPTION 'Contact save or identity preservation failed'; END IF;
 IF (SELECT count(*) FROM audit_events)<>1 THEN RAISE EXCEPTION 'Missing audit'; END IF;
 PERFORM tournament_invite_save_contact(repeat('a',64),'Phillips','replace@example.com','0829999999');
 IF NOT EXISTS(SELECT 1 FROM club_members WHERE email='test@example.com' AND phone='+27 82 123 4567') OR (SELECT count(*) FROM audit_events)<>1 THEN RAISE EXCEPTION 'Existing contacts overwritten or retry audited twice'; END IF;
 IF tournament_invite_contact_context(repeat('a',64)) <> '{"external":true,"needs_email":false,"needs_phone":false}'::jsonb THEN RAISE EXCEPTION 'Missing flags not cleared'; END IF;
 UPDATE club_champs_registrations SET invite_revoked_at=now() WHERE invite_token=repeat('a',64);
 BEGIN PERFORM tournament_invite_save_contact(repeat('a',64),'Phillips','test@example.com','0821234567'); RAISE EXCEPTION 'Revoked accepted'; EXCEPTION WHEN OTHERS THEN IF SQLERRM='Revoked accepted' THEN RAISE; END IF; END;
END $$;
