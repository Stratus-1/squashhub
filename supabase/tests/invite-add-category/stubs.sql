CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT NULL::uuid $$;

CREATE TABLE public.club_members(
  id uuid PRIMARY KEY,
  club_id uuid,
  name text,
  phone text,
  user_id uuid
);
CREATE TABLE public.club_champs(
  id uuid PRIMARY KEY,
  club_id uuid,
  name text,
  start_date date,
  registration_closes_at timestamptz,
  entry_fee_cents integer DEFAULT 21000,
  payment_required boolean DEFAULT true
);
CREATE TABLE public.club_champs_registrations(
  id uuid PRIMARY KEY,
  champ_id uuid,
  club_member_id uuid,
  status text,
  fee_payment_id uuid,
  fee_paid_cents integer DEFAULT 0,
  confirmed_at timestamptz,
  confirmed_by uuid,
  confirmation_source text,
  declined_at timestamptz,
  invite_token text,
  invite_revoked_at timestamptz,
  invite_viewed_at timestamptz,
  division_choices integer[]
);
CREATE TABLE public.club_member_fee_payments(
  id uuid PRIMARY KEY,
  club_member_id uuid,
  fee_type text,
  fee_label text,
  amount numeric,
  paid boolean,
  season_year integer
);
CREATE TABLE public.ensure_calls(registration_id uuid, resulting_fee_id uuid);
CREATE TABLE public.refresh_calls(registration_id uuid);
CREATE TABLE public.applied_choices(registration_id uuid);

CREATE FUNCTION public.invite_verification_ok(p_member_id uuid, p_verify text)
RETURNS boolean LANGUAGE sql AS $$ SELECT p_verify = 'Barnard' $$;
CREATE FUNCTION public.tournament_division_options(p_champ_id uuid, p_member_id uuid)
RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_array(
    jsonb_build_object('group_number', 2, 'label', 'Ladies'),
    jsonb_build_object('group_number', 3, 'label', 'Mixed')
  )
$$;
CREATE FUNCTION public.ensure_tournament_entry_fee(p_registration_id uuid)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE new_id uuid := '00000000-0000-0000-0000-000000000102';
BEGIN
  INSERT INTO public.ensure_calls VALUES (p_registration_id, new_id);
  INSERT INTO public.club_member_fee_payments
  VALUES (new_id, '00000000-0000-0000-0000-000000000002', 'tournament_entry', 'Additional category', 100, false, 2026)
  ON CONFLICT (id) DO NOTHING;
  RETURN new_id;
END $$;
CREATE FUNCTION public.apply_registration_division_choices(p_registration_id uuid)
RETURNS void LANGUAGE sql AS $$ INSERT INTO public.applied_choices VALUES (p_registration_id) $$;
CREATE FUNCTION public.refresh_tournament_entry_fee(p_registration_id uuid)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE chosen_fee uuid;
BEGIN
  INSERT INTO public.refresh_calls VALUES (p_registration_id);
  SELECT fee_payment_id INTO chosen_fee FROM public.club_champs_registrations WHERE id = p_registration_id;
  RETURN chosen_fee;
END $$;

INSERT INTO public.club_members(id, club_id, name)
VALUES ('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000010', 'Bernice Barnard');
INSERT INTO public.club_champs(id, club_id, name, start_date, registration_closes_at)
VALUES ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000010', 'No Frills Doubles', '2026-12-01', '2026-11-29 23:59:59+02');
INSERT INTO public.club_member_fee_payments
VALUES ('00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-000000000002', 'tournament_entry', 'Mixed paid', 210, true, 2026);
INSERT INTO public.club_champs_registrations(
  id, champ_id, club_member_id, status, fee_payment_id, fee_paid_cents,
  confirmed_at, invite_token, division_choices
) VALUES (
  '00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000002', 'paid', '00000000-0000-0000-0000-000000000101',
  21000, '2026-11-16 10:13:34+00', repeat('a', 64), ARRAY[3]
);
