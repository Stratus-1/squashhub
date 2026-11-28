CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT null::uuid $$;
CREATE TABLE public.club_members(id uuid PRIMARY KEY, club_id uuid, email text, phone text, user_id uuid, name text, role text default 'member', balance numeric default 0);
CREATE TABLE public.club_champs(id uuid PRIMARY KEY, club_id uuid);
CREATE TABLE public.club_champs_registrations(champ_id uuid, club_member_id uuid, invite_token text, invite_revoked_at timestamptz);
CREATE TABLE public.profiles(id uuid, email text);
CREATE TABLE public.audit_events(club_id uuid,actor_user_id uuid,entity_type text,entity_id uuid,action text,reason text,before_data jsonb,after_data jsonb);
CREATE FUNCTION public.champ_actor_member(p_champ_id uuid,p_token text,p_verify text) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE m uuid; BEGIN
SELECT club_member_id INTO m FROM club_champs_registrations WHERE champ_id=p_champ_id AND invite_token=p_token AND invite_revoked_at IS NULL;
IF m IS NULL OR p_verify IS DISTINCT FROM 'Phillips' THEN RAISE EXCEPTION 'Could not verify invitation'; END IF; RETURN m; END $$;
INSERT INTO club_champs VALUES ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000010');
INSERT INTO club_members(id,club_id,name) VALUES ('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000020','Test Phillips'),('00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000010','Host Phillips');
INSERT INTO club_champs_registrations VALUES ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002',repeat('a',64),null),('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000003',repeat('b',64),null);
