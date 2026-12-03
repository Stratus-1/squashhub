CREATE OR REPLACE FUNCTION public.fill_birth_date_from_id_number()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_dob date;
BEGIN
  IF NEW.person_id IS NULL OR NULLIF(NEW.id_number, '') IS NULL THEN RETURN NEW; END IF;
  v_dob := public._sa_id_dob(NEW.id_number);
  IF v_dob IS NULL OR v_dob > current_date THEN RETURN NEW; END IF;
  INSERT INTO public.people_private (person_id, date_of_birth) VALUES (NEW.person_id, v_dob)
  ON CONFLICT (person_id) DO UPDATE
    SET date_of_birth = COALESCE(public.people_private.date_of_birth, EXCLUDED.date_of_birth), updated_at = now()
    WHERE public.people_private.date_of_birth IS NULL;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.fill_birth_date_from_id_number() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_fill_birth_date_from_id_number ON public.club_members;
CREATE TRIGGER trg_fill_birth_date_from_id_number
AFTER INSERT OR UPDATE OF id_number, person_id ON public.club_members
FOR EACH ROW EXECUTE FUNCTION public.fill_birth_date_from_id_number();

DO $$
DECLARE d text; n text; f regprocedure;
BEGIN
  FOREACH f IN ARRAY ARRAY['public._club_fee_age_moves(uuid, date)'::regprocedure, 'public._member_is_under_age(uuid, integer, date)'::regprocedure] LOOP
    d := pg_get_functiondef(f);
    n := replace(d, 'COALESCE(pp.date_of_birth, public._sa_id_dob(COALESCE(NULLIF(m.id_number, ''''), pp.id_number)))', 'pp.date_of_birth');
    IF n = d THEN RAISE EXCEPTION 'expected expression not found in %', f; END IF;
    EXECUTE n;
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public._club_fee_age_moves(uuid, date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._member_is_under_age(uuid, integer, date) FROM PUBLIC, anon, authenticated;