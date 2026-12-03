DO $$
DECLARE d text; n text;
BEGIN
  d := pg_get_functiondef('public._club_fee_age_moves(uuid, date)'::regprocedure);
  n := replace(d, '(COALESCE(f.annual_fee, 0) = 0 AND f.family_role IS NULL) AS f_free',
                  '(COALESCE(f.annual_fee, 0) = 0 AND f.family_role IS DISTINCT FROM ''additional'') AS f_free');
  IF n = d THEN RAISE EXCEPTION 'expected expression not found'; END IF;
  EXECUTE n;
END $$;
REVOKE ALL ON FUNCTION public._club_fee_age_moves(uuid, date) FROM PUBLIC, anon, authenticated;