CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT NULL::uuid $$;

CREATE TABLE public.club_members(id uuid PRIMARY KEY, club_id uuid, name text, user_id uuid);
CREATE TABLE public.tournaments(id uuid PRIMARY KEY, club_id uuid);
CREATE TABLE public.club_champs(
  id uuid PRIMARY KEY, club_id uuid, name text, start_date date,
  withdrawals_allowed boolean DEFAULT true, withdrawal_cutoff_days integer DEFAULT 0
);
CREATE TABLE public.club_champs_registrations(
  id uuid PRIMARY KEY, champ_id uuid, club_member_id uuid, status text,
  fee_payment_id uuid, fee_paid_cents integer DEFAULT 0, fee_settled_via text,
  covered_events jsonb DEFAULT '{}'::jsonb, paid_by_member_id uuid,
  confirmed_at timestamptz, confirmed_by uuid, confirmation_source text,
  declined_at timestamptz, invite_token text, invite_revoked_at timestamptz,
  invite_viewed_at timestamptz, division_choices integer[], division_partners jsonb,
  partner_member_id uuid, registration_status text
);
CREATE TABLE public.club_champs_entries(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), champ_id uuid, club_member_id uuid,
  group_number integer, partner_member_id uuid
);
CREATE TABLE public.champ_doubles_pairs(
  id uuid PRIMARY KEY, champ_id uuid, group_number integer, member_a uuid, member_b uuid,
  status text, payer_member_id uuid, responded_at timestamptz, responded_by uuid,
  updated_at timestamptz
);
CREATE TABLE public.club_champs_matches(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), champ_id uuid, group_number integer,
  player_a_member_id uuid, player_b_member_id uuid,
  partner_a_member_id uuid, partner_b_member_id uuid, status text
);
CREATE TABLE public.club_member_fee_payments(
  id uuid PRIMARY KEY, club_member_id uuid, champ_registration_id uuid,
  amount numeric, paid boolean, fee_type text
);
CREATE TABLE public.audit_events(
  id bigint GENERATED ALWAYS AS IDENTITY, club_id uuid, actor_user_id uuid,
  entity_type text, entity_id uuid, action text, reason text,
  before_data jsonb, after_data jsonb
);
CREATE TABLE public.refresh_calls(registration_id uuid);

CREATE FUNCTION public.invite_verification_ok(p_member_id uuid, p_verify text)
RETURNS boolean LANGUAGE sql AS $$ SELECT p_verify = 'Barnard' $$;
CREATE FUNCTION public.tournament_withdrawal_deadline(p_start date, p_days integer)
RETURNS timestamptz LANGUAGE sql AS $$ SELECT (p_start - COALESCE(p_days, 0) + 1)::timestamptz $$;
CREATE FUNCTION public.champ_pairing_locked(p_champ_id uuid)
RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
CREATE FUNCTION public.champ_actor_member(p_champ_id uuid, p_token text, p_verify text)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE v_member_id uuid;
BEGIN
  SELECT r.club_member_id INTO v_member_id
  FROM public.club_champs_registrations r WHERE r.invite_token = p_token;
  IF NOT FOUND OR NOT public.invite_verification_ok(v_member_id, p_verify) THEN
    RAISE EXCEPTION 'Could not verify invitation';
  END IF;
  RETURN v_member_id;
END $$;
CREATE FUNCTION public.champ_member_event_paid(p_champ_id uuid, p_member_id uuid, p_group integer)
RETURNS boolean LANGUAGE sql AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.club_champs_registrations r
    JOIN public.club_member_fee_payments f ON f.champ_registration_id = r.id
    WHERE r.champ_id = p_champ_id AND r.club_member_id = p_member_id AND f.paid
  )
$$;
CREATE FUNCTION public.refresh_tournament_entry_fee(p_registration_id uuid)
RETURNS uuid LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO public.refresh_calls VALUES (p_registration_id);
  RETURN NULL;
END $$;

-- Mirror the production invariant: an active pair would restore a removed
-- category. The new writer must cancel the pair before changing registrations.
CREATE FUNCTION public.guard_active_pair_categories() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.champ_doubles_pairs p
    WHERE p.champ_id = NEW.champ_id AND p.status IN ('pending','awaiting_payment','confirmed')
      AND NEW.club_member_id IN (p.member_a, p.member_b)
      AND NOT (p.group_number = ANY (COALESCE(NEW.division_choices, '{}'::integer[])))
  ) THEN
    RAISE EXCEPTION 'Active pair would restore removed category';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_active_pair_categories BEFORE UPDATE OF division_choices, division_partners
ON public.club_champs_registrations FOR EACH ROW EXECUTE FUNCTION public.guard_active_pair_categories();

CREATE PROCEDURE public.seed_scenario() LANGUAGE plpgsql AS $$
BEGIN
  TRUNCATE public.club_champs_matches, public.champ_doubles_pairs, public.club_champs_entries,
    public.club_champs_registrations, public.club_member_fee_payments, public.club_champs,
    public.tournaments, public.club_members, public.refresh_calls, public.audit_events RESTART IDENTITY;
  INSERT INTO public.tournaments VALUES
    ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000010');
  INSERT INTO public.club_champs(id, club_id, name, start_date) VALUES
    ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000010', 'No Frills Doubles', '2026-12-01');
  INSERT INTO public.club_members(id, club_id, name) VALUES
    ('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000010', 'Bernice Barnard'),
    ('00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000010', 'Michelle Schlodder'),
    ('00000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000010', 'Neill Barnard');
  INSERT INTO public.club_champs_registrations(
    id, champ_id, club_member_id, status, fee_payment_id, fee_paid_cents, confirmed_at,
    invite_token, division_choices, division_partners, partner_member_id
  ) VALUES
    ('00000000-0000-0000-0000-000000000020', '00000000-0000-0000-0000-000000000001',
     '00000000-0000-0000-0000-000000000002', 'paid', '00000000-0000-0000-0000-000000000100', 31000,
     '2026-11-16 10:00+00', repeat('a', 64), ARRAY[2,3],
     '{"2":"00000000-0000-0000-0000-000000000003","3":"00000000-0000-0000-0000-000000000004"}'::jsonb, NULL),
    ('00000000-0000-0000-0000-000000000021', '00000000-0000-0000-0000-000000000001',
     '00000000-0000-0000-0000-000000000003', 'paid', NULL, 0,
     '2026-11-16 10:00+00', repeat('b', 64), ARRAY[2],
     '{"2":"00000000-0000-0000-0000-000000000002"}'::jsonb, NULL),
    ('00000000-0000-0000-0000-000000000022', '00000000-0000-0000-0000-000000000001',
     '00000000-0000-0000-0000-000000000004', 'paid', NULL, 0,
     '2026-11-16 10:00+00', repeat('c', 64), ARRAY[3],
     '{"3":"00000000-0000-0000-0000-000000000002"}'::jsonb, NULL);
  INSERT INTO public.club_member_fee_payments VALUES
    ('00000000-0000-0000-0000-000000000100', '00000000-0000-0000-0000-000000000002',
     '00000000-0000-0000-0000-000000000020', 310, true, 'tournament_entry');
  INSERT INTO public.champ_doubles_pairs(id, champ_id, group_number, member_a, member_b, status) VALUES
    ('00000000-0000-0000-0000-000000000200', '00000000-0000-0000-0000-000000000001', 2,
     '00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000003', 'confirmed'),
    ('00000000-0000-0000-0000-000000000201', '00000000-0000-0000-0000-000000000001', 3,
     '00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000004', 'confirmed');
  INSERT INTO public.club_champs_entries(champ_id, club_member_id, group_number, partner_member_id) VALUES
    ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 2, '00000000-0000-0000-0000-000000000003'),
    ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 3, '00000000-0000-0000-0000-000000000004'),
    ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003', 2, '00000000-0000-0000-0000-000000000002'),
    ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000004', 3, '00000000-0000-0000-0000-000000000002');
END $$;
