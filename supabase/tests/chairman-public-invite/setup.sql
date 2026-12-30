ALTER TABLE tournaments ADD COLUMN registration_closes_at timestamptz;
CREATE OR REPLACE VIEW club_champs AS SELECT * FROM tournaments;
ALTER TABLE club_champs_registrations ADD COLUMN invite_token text, ADD COLUMN invite_revoked_at timestamptz, ADD COLUMN invite_viewed_at timestamptz, ADD COLUMN declined_at timestamptz;
CREATE FUNCTION invite_verification_ok(uuid,text) RETURNS boolean LANGUAGE sql AS $$ SELECT coalesce($2='verified',false) $$;
CREATE OR REPLACE FUNCTION refresh_tournament_entry_fee(p_registration_id uuid) RETURNS uuid LANGUAGE sql AS $$ SELECT fee_payment_id FROM club_champs_registrations WHERE id=$1 $$;
UPDATE tournaments SET registration_closes_at=now()+interval '10 days';
-- Reset the free entry from the existing canonical suite as a fresh public invite.
SELECT set_config('test.uid','',false);
UPDATE club_champs_registrations SET status='invited',confirmed_at=NULL,invite_token=repeat('f',64) WHERE id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
SELECT set_config('test.uid','33333333-3333-3333-3333-333333333333',false);
