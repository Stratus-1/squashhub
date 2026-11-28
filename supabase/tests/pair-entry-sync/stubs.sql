DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
END $$;

CREATE TABLE public.tournaments(
  id uuid PRIMARY KEY,
  beta_lifecycle jsonb
);
CREATE TABLE public.champ_doubles_pairs(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  champ_id uuid NOT NULL,
  group_number integer NOT NULL,
  member_a uuid NOT NULL,
  member_b uuid NOT NULL,
  status text NOT NULL DEFAULT 'awaiting_payment'
);
CREATE TABLE public.club_champs_registrations(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  champ_id uuid NOT NULL,
  club_member_id uuid NOT NULL,
  division_choices integer[],
  division_partners jsonb,
  partner_member_id uuid,
  status text,
  registration_status text
);

INSERT INTO public.tournaments VALUES
  ('00000000-0000-0000-0000-000000000010', '{"category_types":{"1":"mens","2":"ladies","3":"mixed"}}'),
  ('00000000-0000-0000-0000-000000000011', '{}');
