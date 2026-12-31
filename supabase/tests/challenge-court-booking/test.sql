DO $$
DECLARE
  booking_row public.bookings;
  msg text;
  A uuid := '00000000-0000-0000-0000-0000000000a1';
  B uuid := '00000000-0000-0000-0000-0000000000b2';
  C uuid := '00000000-0000-0000-0000-0000000000c3';
BEGIN
  -- Ordinary acceptance: the booking belongs to the challenger, and the existing
  -- booking triggers saw his login rather than the accepting player's.
  PERFORM set_config('request.jwt.claim.sub', B::text, false);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', B, 'role', 'authenticated')::text, false);
  UPDATE public.challenges SET status = 'accepted' WHERE id = '00000000-0000-0000-0000-00000000d001';
  SELECT * INTO booking_row FROM public.bookings WHERE challenge_id = '00000000-0000-0000-0000-00000000d001';
  ASSERT FOUND, 'ordinary acceptance created its booking';
  ASSERT booking_row.user_id = A AND booking_row.club_member_id = '00000000-0000-0000-0000-00000000aa01', 'challenger owns the booking';
  ASSERT booking_row.opponent_member_id = '00000000-0000-0000-0000-00000000bb02', 'opponent retained';
  ASSERT booking_row.court_id = 1 AND booking_row.date = '2027-01-10' AND booking_row.start_time = '18:00' AND booking_row.end_time = '19:00', 'saved court/date/time only';
  ASSERT NOT booking_row.is_friendly AND booking_row.source = 'squashhub' AND booking_row.booking_type = 'match', 'challenge booking kind';
  ASSERT booking_row.lights_requested AND booking_row.light_fee_split = 'booker', 'normal club lighting applies';
  ASSERT (SELECT actor_user_id = A FROM public.booking_checks WHERE court_id = 1 AND date = '2027-01-10'), 'booking rules ran as challenger';
  ASSERT auth.uid() = B, 'caller identity restored after booking';

  -- Accepting a counter books the counter's saved date/time, not the original.
  PERFORM set_config('request.jwt.claim.sub', B::text, false);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', B, 'role', 'authenticated')::text, false);
  UPDATE public.challenges SET counter_date = '2027-01-17', counter_time = '19:00' WHERE id = '00000000-0000-0000-0000-00000000d002';
  PERFORM set_config('request.jwt.claim.sub', A::text, false);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', A, 'role', 'authenticated')::text, false);
  UPDATE public.challenges SET status = 'accepted', proposed_date = counter_date, proposed_time = counter_time, confirmed_by = A
  WHERE id = '00000000-0000-0000-0000-00000000d002';
  SELECT * INTO booking_row FROM public.bookings WHERE challenge_id = '00000000-0000-0000-0000-00000000d002';
  ASSERT FOUND AND booking_row.date = '2027-01-17' AND booking_row.start_time = '19:00' AND booking_row.end_time = '20:00', 'counter slot booked';

  -- A challenge without court details still accepts, without inventing a booking.
  PERFORM set_config('request.jwt.claim.sub', B::text, false);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', B, 'role', 'authenticated')::text, false);
  UPDATE public.challenges SET status = 'accepted' WHERE id = '00000000-0000-0000-0000-00000000d003';
  ASSERT NOT EXISTS (SELECT 1 FROM public.bookings WHERE challenge_id = '00000000-0000-0000-0000-00000000d003'), 'no court, no booking';

  -- Outsiders remain refused.
  PERFORM set_config('request.jwt.claim.sub', C::text, false);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', C, 'role', 'authenticated')::text, false);
  BEGIN
    UPDATE public.challenges SET status = 'accepted' WHERE id = '00000000-0000-0000-0000-00000000d004';
  EXCEPTION WHEN OTHERS THEN msg := SQLERRM; END;
  ASSERT msg LIKE 'Only the challenged player%', 'outsider refused';
  ASSERT (SELECT status = 'pending' FROM public.challenges WHERE id = '00000000-0000-0000-0000-00000000d004'), 'outsider left challenge pending';

  -- The challenger's own booking limit refusal rolls back acceptance as well.
  msg := NULL;
  PERFORM set_config('request.jwt.claim.sub', B::text, false);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', B, 'role', 'authenticated')::text, false);
  BEGIN
    UPDATE public.challenges SET status = 'accepted' WHERE id = '00000000-0000-0000-0000-00000000d005';
  EXCEPTION WHEN OTHERS THEN msg := SQLERRM; END;
  ASSERT msg = 'Challenger booking limit refused', 'challenger limit is enforced';
  ASSERT (SELECT status = 'pending' FROM public.challenges WHERE id = '00000000-0000-0000-0000-00000000d005'), 'refused booking rolls back acceptance';
  ASSERT NOT EXISTS (SELECT 1 FROM public.bookings WHERE challenge_id = '00000000-0000-0000-0000-00000000d005'), 'refused booking not saved';

  -- A court conflict also leaves the challenge pending.
  PERFORM set_config('request.jwt.claim.sub', A::text, false);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', A, 'role', 'authenticated')::text, false);
  INSERT INTO public.bookings(club_id, court_id, user_id, club_member_id, date, start_time, end_time)
  VALUES ('00000000-0000-0000-0000-000000000011', 1, A, '00000000-0000-0000-0000-00000000aa01', '2027-01-13', '18:30', '19:30');
  msg := NULL;
  PERFORM set_config('request.jwt.claim.sub', B::text, false);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', B, 'role', 'authenticated')::text, false);
  BEGIN
    UPDATE public.challenges SET status = 'accepted' WHERE id = '00000000-0000-0000-0000-00000000d006';
  EXCEPTION WHEN OTHERS THEN msg := SQLERRM; END;
  ASSERT msg = 'Court already booked', 'court conflict is enforced';
  ASSERT (SELECT status = 'pending' FROM public.challenges WHERE id = '00000000-0000-0000-0000-00000000d006'), 'conflict rolls back acceptance';

  -- The accepting player cannot substitute another club's court.
  msg := NULL;
  BEGIN
    UPDATE public.challenges SET status = 'accepted' WHERE id = '00000000-0000-0000-0000-00000000d007';
  EXCEPTION WHEN OTHERS THEN msg := SQLERRM; END;
  ASSERT msg = 'The challenge court does not belong to this club', 'cross-club court refused';
  ASSERT (SELECT status = 'pending' FROM public.challenges WHERE id = '00000000-0000-0000-0000-00000000d007'), 'cross-club refusal rolls back';

  -- No login means no silent bypass of the challenger's account rules.
  msg := NULL;
  BEGIN
    UPDATE public.challenges SET status = 'accepted' WHERE id = '00000000-0000-0000-0000-00000000d008';
  EXCEPTION WHEN OTHERS THEN msg := SQLERRM; END;
  ASSERT msg = 'The challenger needs an active SquashHub login before this court can be booked', 'unlinked challenger refused safely';
  ASSERT (SELECT status = 'pending' FROM public.challenges WHERE id = '00000000-0000-0000-0000-00000000d008'), 'unlinked refusal rolls back';

  -- Acceptance may not change the saved terms to obtain another slot.
  msg := NULL;
  BEGIN
    UPDATE public.challenges SET status = 'accepted', court_id = 2, proposed_date = '2027-01-20', proposed_time = '20:00'
    WHERE id = '00000000-0000-0000-0000-00000000d009';
  EXCEPTION WHEN OTHERS THEN msg := SQLERRM; END;
  ASSERT msg = 'Accept the challenge with its saved court', 'changed court refused';
  ASSERT (SELECT status = 'pending' FROM public.challenges WHERE id = '00000000-0000-0000-0000-00000000d009'), 'changed terms roll back';
END;
$$;
