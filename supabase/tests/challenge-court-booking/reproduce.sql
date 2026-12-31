-- Before the trigger, the accepting player cannot save a booking in the challenger's name.
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', false);
SELECT set_config('request.jwt.claims', jsonb_build_object('sub', '00000000-0000-0000-0000-0000000000b2', 'role', 'authenticated')::text, false);
DO $$
BEGIN
  BEGIN
    INSERT INTO public.bookings(club_id, court_id, user_id, club_member_id, opponent_id, opponent_member_id, date, start_time, end_time, challenge_id)
    VALUES ('00000000-0000-0000-0000-000000000011', 1, '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000aa01', '00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-00000000bb02', '2027-01-10', '18:00', '19:00', '00000000-0000-0000-0000-00000000d001');
    RAISE EXCEPTION 'The old direct booking unexpectedly succeeded' USING ERRCODE = 'XX999';
  EXCEPTION
    WHEN SQLSTATE 'XX999' THEN RAISE;
    WHEN SQLSTATE '42501' THEN NULL;
  END;
END;
$$;
