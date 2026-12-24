-- Disposable database only. Run through deleted-unsent-invoices.test.ts.
BEGIN;
CREATE SCHEMA auth;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
END $$;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT '11111111-1111-4111-8111-111111111111'::uuid $$;
CREATE TABLE club_members(id uuid PRIMARY KEY, club_id uuid);
CREATE TABLE club_member_fee_payments(id uuid PRIMARY KEY,club_member_id uuid,invoice_issued_at timestamptz,invoice_email_sent_at timestamptz,paid boolean);
CREATE TABLE club_journal_entries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),club_id uuid,club_member_id uuid,fee_payment_id uuid,transaction_id uuid,account text,debit numeric DEFAULT 0,credit numeric DEFAULT 0,description text,custom_account_id uuid,created_at timestamptz DEFAULT now(),journal_ref uuid,reverses_journal_ref uuid,created_by uuid);
CREATE TABLE club_journal_entry_changes(id uuid DEFAULT gen_random_uuid(),club_id uuid,entry_id uuid,journal_ref uuid,club_member_id uuid,action text,actor_user_id uuid,old_row jsonb,new_row jsonb,note text,changed_at timestamptz DEFAULT now());
CREATE TABLE club_renewal_invoice_batches(club_id uuid,deleted_at timestamptz,deleted_count int,deleted_by uuid);
CREATE TABLE ledger_audit_log(club_id uuid,journal_ref uuid,action text,actor_user_id uuid,note text,created_at timestamptz);
CREATE FUNCTION journal_read_club_ids() RETURNS SETOF uuid LANGUAGE sql AS $$ SELECT '22222222-2222-4222-8222-222222222222'::uuid $$;
CREATE FUNCTION _ledger_actor_name(uuid,uuid) RETURNS text LANGUAGE sql AS $$ SELECT 'Test finance user'::text $$;
\ir ../../drizzle/migrations/0799_hide_deleted_unsent_invoice_ledger_lines.sql
CREATE TRIGGER journal_entry_audit AFTER UPDATE OR DELETE ON club_journal_entries FOR EACH ROW EXECUTE FUNCTION _journal_entry_audit();

DO $$
DECLARE
 club uuid := '22222222-2222-4222-8222-222222222222';
 member uuid := gen_random_uuid(); fee uuid; entry uuid; n int; scenario text;
BEGIN
 INSERT INTO club_members VALUES(member,club);
 FOREACH scenario IN ARRAY ARRAY['unsent','sent','paid','partial','other'] LOOP
  fee := gen_random_uuid(); entry := gen_random_uuid();
  INSERT INTO club_member_fee_payments VALUES(fee,member,now(),CASE WHEN scenario='sent' THEN now() END,scenario='paid');
  INSERT INTO club_journal_entries(id,club_id,club_member_id,fee_payment_id,account,debit,description)
  VALUES(entry,club,member,fee,'debtors',150,CASE WHEN scenario='other' THEN 'Manual adjustment' ELSE 'Fee raised: Renewal Fees 2027' END);
  IF scenario='partial' THEN
   INSERT INTO club_journal_entries(club_id,club_member_id,fee_payment_id,account,credit,description) VALUES(club,member,fee,'debtors',20,'Part payment');
  END IF;
  DELETE FROM club_journal_entries WHERE id=entry;
  DELETE FROM club_member_fee_payments WHERE id=fee;
  IF (SELECT count(*) FROM club_journal_entry_changes WHERE entry_id=entry)<>1 THEN RAISE EXCEPTION 'Audit must remain: %',scenario; END IF;
  SELECT count(*) INTO n FROM club_ledger_audit_trail(club) WHERE entry_id=entry;
  IF n<>(CASE WHEN scenario='unsent' THEN 0 ELSE 1 END) THEN RAISE EXCEPTION 'Wrong visibility: % = %',scenario,n; END IF;
 END LOOP;
 RAISE NOTICE 'PASS: unsent invoices hidden, sent/paid/partial/manual deletions visible, audits retained';

 entry:=gen_random_uuid();
 INSERT INTO club_journal_entry_changes(club_id,entry_id,action,actor_user_id,old_row)
 VALUES(club,entry,'delete',auth.uid(),jsonb_build_object('fee_payment_id',gen_random_uuid(),'description','Fee raised: Renewal Fees 2027'));
 INSERT INTO club_renewal_invoice_batches VALUES(club,now(),104,auth.uid());
 IF EXISTS(SELECT 1 FROM club_ledger_audit_trail(club) WHERE entry_id=entry) THEN RAISE EXCEPTION 'Historical unsent batch must be hidden'; END IF;
 IF NOT EXISTS(SELECT 1 FROM club_journal_entry_changes WHERE entry_id=entry) THEN RAISE EXCEPTION 'Historical audit removed'; END IF;
 RAISE NOTICE 'PASS: historical unsent batch hidden without erasing audit';

 INSERT INTO club_journal_entry_changes(club_id,entry_id,action,actor_user_id,old_row,changed_at)
 VALUES(club,gen_random_uuid(),'delete',auth.uid(),jsonb_build_object('fee_payment_id',gen_random_uuid(),'description','Fee raised: Renewal Fees 2027'),now()-interval '1 day');
 SELECT count(*) INTO n FROM club_ledger_audit_trail(club) WHERE changed_at=now()-interval '1 day';
 IF n<>1 THEN RAISE EXCEPTION 'Unproven historical deletion must stay visible'; END IF;
 BEGIN
  PERFORM * FROM club_ledger_audit_trail(gen_random_uuid());
  RAISE EXCEPTION 'Cross-club access allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 RAISE NOTICE 'PASS: unmatched historical deletion and club authorization preserved';
END $$;

ROLLBACK;
