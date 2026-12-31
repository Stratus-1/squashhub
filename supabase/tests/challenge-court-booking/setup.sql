-- Stand-ins use the live column shapes needed by this trigger (checked 30 Dec 2026).
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT COALESCE(
    NULLIF(current_setting('request.jwt.claim.sub', true), ''),
    NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
  )::uuid;
$$;

CREATE TABLE public.clubs(
  id uuid PRIMARY KEY,
  name text,
  lights_auto_with_booking boolean NOT NULL DEFAULT false,
  lights_integration_enabled boolean NOT NULL DEFAULT false
);
CREATE TABLE public.courts(id integer PRIMARY KEY, club_id uuid NOT NULL);
CREATE TABLE public.club_members(
  id uuid PRIMARY KEY,
  club_id uuid NOT NULL,
  user_id uuid,
  name text,
  status text NOT NULL DEFAULT 'active'
);
CREATE TABLE public.challenges(
  id uuid PRIMARY KEY,
  challenger_id uuid,
  opponent_id uuid,
  status text NOT NULL DEFAULT 'pending',
  proposed_date date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  club_id uuid,
  proposed_time time without time zone,
  court_id integer,
  counter_date date,
  counter_time time without time zone,
  confirmed_by uuid,
  challenger_member_id uuid,
  opponent_member_id uuid,
  expires_at timestamptz
);
CREATE TABLE public.matches(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), challenge_id uuid, confirmed boolean);
CREATE TABLE public.bookings(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id uuid,
  court_id integer NOT NULL,
  user_id uuid,
  club_member_id uuid,
  opponent_id uuid,
  opponent_member_id uuid,
  date date NOT NULL,
  start_time time without time zone NOT NULL,
  end_time time without time zone NOT NULL,
  challenge_id uuid,
  is_friendly boolean NOT NULL DEFAULT false,
  lights_requested boolean NOT NULL DEFAULT false,
  light_fee_split text NOT NULL DEFAULT 'booker',
  source text NOT NULL DEFAULT 'squashhub',
  booking_type text NOT NULL DEFAULT 'match',
  status text NOT NULL DEFAULT 'active'
);
CREATE TABLE public.booking_checks(
  actor_user_id uuid,
  booking_member_id uuid,
  court_id integer,
  date date,
  start_time time without time zone
);

-- This stands in for the existing booking ownership/rule triggers. It proves which
-- login the new trigger presents to those triggers, and refuses overlap/limit cases.
CREATE FUNCTION public.guard_test_booking() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO public.booking_checks(actor_user_id, booking_member_id, court_id, date, start_time)
  VALUES (auth.uid(), NEW.club_member_id, NEW.court_id, NEW.date, NEW.start_time);
  IF auth.uid() IS NULL OR auth.uid() <> NEW.user_id THEN
    RAISE EXCEPTION 'Booking member ownership mismatch' USING ERRCODE = '42501';
  END IF;
  IF NEW.club_member_id = '00000000-0000-0000-0000-00000000aa09' THEN
    RAISE EXCEPTION 'Challenger booking limit refused' USING ERRCODE = '23514';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.bookings b
    WHERE b.court_id = NEW.court_id AND b.date = NEW.date AND b.status = 'active'
      AND b.start_time < NEW.end_time AND b.end_time > NEW.start_time
  ) THEN
    RAISE EXCEPTION 'Court already booked' USING ERRCODE = '23505';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER aa_guard_test_booking BEFORE INSERT ON public.bookings
FOR EACH ROW EXECUTE FUNCTION public.guard_test_booking();

-- Live automatic-lighting behaviour, reduced to its relevant columns.
CREATE FUNCTION public.apply_auto_lights_on_booking() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.club_id IS NULL OR COALESCE(NEW.lights_requested, false) THEN RETURN NEW; END IF;
  IF COALESCE(NEW.source, 'squashhub') = 'squashhub' AND COALESCE(NEW.booking_type, 'match') = 'match'
     AND COALESCE(NEW.status, 'active') = 'active'
     AND EXISTS (SELECT 1 FROM public.clubs c WHERE c.id = NEW.club_id AND c.lights_auto_with_booking AND c.lights_integration_enabled) THEN
    NEW.lights_requested := true;
    NEW.light_fee_split := COALESCE(NEW.light_fee_split, 'booker');
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER zz_auto_lights_on_booking BEFORE INSERT ON public.bookings
FOR EACH ROW EXECUTE FUNCTION public.apply_auto_lights_on_booking();

-- The live acceptance guard from 0829, without the unrelated head-to-head function.
CREATE FUNCTION public.validate_challenge_update() RETURNS trigger
LANGUAGE plpgsql SET search_path TO 'public' AS $function$
DECLARE uid uuid; match_confirmed boolean; is_opponent boolean; is_challenger boolean;
BEGIN
  uid := auth.uid();
  is_opponent := (uid IS NOT NULL AND uid = OLD.opponent_id);
  IF NOT is_opponent AND OLD.opponent_member_id IS NOT NULL THEN
    SELECT EXISTS (SELECT 1 FROM public.club_members WHERE id = OLD.opponent_member_id AND user_id = uid) INTO is_opponent;
  END IF;
  is_challenger := (uid IS NOT NULL AND uid = OLD.challenger_id);
  IF NOT is_challenger AND OLD.challenger_member_id IS NOT NULL THEN
    SELECT EXISTS (SELECT 1 FROM public.club_members WHERE id = OLD.challenger_member_id AND user_id = uid) INTO is_challenger;
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF OLD.status = 'pending' AND NEW.status = 'accepted' THEN
      IF NOT is_opponent AND NOT (is_challenger AND OLD.counter_date IS NOT NULL) THEN
        RAISE EXCEPTION 'Only the challenged player can accept this challenge';
      END IF;
      RETURN NEW;
    END IF;
    IF OLD.status = 'pending' AND NEW.status = 'declined' THEN
      IF NOT is_opponent AND NOT is_challenger THEN
        RAISE EXCEPTION 'Only participants can decline or withdraw this challenge';
      END IF;
      RETURN NEW;
    END IF;
    IF OLD.status = 'accepted' AND NEW.status = 'completed' THEN
      SELECT EXISTS (SELECT 1 FROM public.matches WHERE challenge_id = OLD.id AND confirmed = true) INTO match_confirmed;
      IF NOT match_confirmed THEN RAISE EXCEPTION 'Cannot complete a challenge without a confirmed match'; END IF;
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Invalid challenge status transition: % -> %', OLD.status, NEW.status;
  END IF;
  RETURN NEW;
END;
$function$;
CREATE TRIGGER validate_challenge_update_trigger BEFORE UPDATE ON public.challenges
FOR EACH ROW EXECUTE FUNCTION public.validate_challenge_update();

INSERT INTO public.clubs(id, name, lights_auto_with_booking, lights_integration_enabled) VALUES
  ('00000000-0000-0000-0000-000000000011', 'Club One', true, true),
  ('00000000-0000-0000-0000-000000000022', 'Club Two', false, false);
INSERT INTO public.courts(id, club_id) VALUES (1, '00000000-0000-0000-0000-000000000011'), (2, '00000000-0000-0000-0000-000000000022');
INSERT INTO public.club_members(id, club_id, user_id, name) VALUES
  ('00000000-0000-0000-0000-00000000aa01', '00000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-0000000000a1', 'Anna Challenger'),
  ('00000000-0000-0000-0000-00000000bb02', '00000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-0000000000b2', 'Ben Challenged'),
  ('00000000-0000-0000-0000-00000000cc03', '00000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-0000000000c3', 'Cara Outsider'),
  ('00000000-0000-0000-0000-00000000aa09', '00000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-0000000000a9', 'No Credit'),
  ('00000000-0000-0000-0000-00000000aa08', '00000000-0000-0000-0000-000000000011', NULL, 'No Login');

INSERT INTO public.challenges(id, club_id, challenger_id, opponent_id, challenger_member_id, opponent_member_id, proposed_date, proposed_time, court_id) VALUES
  ('00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-00000000aa01', '00000000-0000-0000-0000-00000000bb02', '2027-01-10', '18:00', 1),
  ('00000000-0000-0000-0000-00000000d002', '00000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-00000000aa01', '00000000-0000-0000-0000-00000000bb02', '2027-01-11', '18:00', 1),
  ('00000000-0000-0000-0000-00000000d003', '00000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-00000000aa01', '00000000-0000-0000-0000-00000000bb02', NULL, NULL, NULL),
  ('00000000-0000-0000-0000-00000000d004', '00000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-00000000aa01', '00000000-0000-0000-0000-00000000bb02', '2027-01-12', '18:00', 1),
  ('00000000-0000-0000-0000-00000000d005', '00000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-0000000000a9', '00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-00000000aa09', '00000000-0000-0000-0000-00000000bb02', '2027-01-12', '19:00', 1),
  ('00000000-0000-0000-0000-00000000d006', '00000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-00000000aa01', '00000000-0000-0000-0000-00000000bb02', '2027-01-13', '18:00', 1),
  ('00000000-0000-0000-0000-00000000d007', '00000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-00000000aa01', '00000000-0000-0000-0000-00000000bb02', '2027-01-14', '18:00', 2),
  ('00000000-0000-0000-0000-00000000d008', '00000000-0000-0000-0000-000000000011', NULL, '00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-00000000aa08', '00000000-0000-0000-0000-00000000bb02', '2027-01-15', '18:00', 1),
  ('00000000-0000-0000-0000-00000000d009', '00000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-00000000aa01', '00000000-0000-0000-0000-00000000bb02', '2027-01-16', '18:00', 1);
