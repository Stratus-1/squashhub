CREATE OR REPLACE FUNCTION public.book_challenge_court_on_accept()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_is_challenger boolean := false;
  v_challenger_user uuid;
  v_end time without time zone;
  v_prev_sub text := current_setting('request.jwt.claim.sub', true);
  v_prev_claims text := current_setting('request.jwt.claims', true);
BEGIN
  IF OLD.status <> 'pending' OR NEW.status <> 'accepted' THEN RETURN NEW; END IF;

  v_is_challenger := (v_actor IS NOT NULL AND v_actor = OLD.challenger_id);
  IF NOT v_is_challenger AND OLD.challenger_member_id IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.club_members cm
      WHERE cm.id = OLD.challenger_member_id AND cm.user_id = v_actor
    ) INTO v_is_challenger;
  END IF;

  -- Acceptance cannot silently turn into a different court or time. The one
  -- allowed change is the challenger accepting the saved counter-proposal.
  IF NEW.court_id IS DISTINCT FROM OLD.court_id THEN
    RAISE EXCEPTION 'Accept the challenge with its saved court' USING ERRCODE = 'check_violation';
  END IF;
  IF (NEW.proposed_date IS DISTINCT FROM OLD.proposed_date OR NEW.proposed_time IS DISTINCT FROM OLD.proposed_time)
     AND NOT (v_is_challenger AND OLD.counter_date IS NOT NULL
              AND NEW.proposed_date = OLD.counter_date AND NEW.proposed_time = OLD.counter_time) THEN
    RAISE EXCEPTION 'Accept the challenge with its saved date and time' USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.court_id IS NULL OR NEW.proposed_date IS NULL OR NEW.proposed_time IS NULL THEN RETURN NEW; END IF;
  IF NEW.club_id IS NULL OR NEW.challenger_member_id IS NULL THEN
    RAISE EXCEPTION 'This challenge has no active challenger to book for' USING ERRCODE = 'check_violation';
  END IF;

  SELECT cm.user_id INTO v_challenger_user
  FROM public.club_members cm
  WHERE cm.id = NEW.challenger_member_id AND cm.club_id = NEW.club_id AND cm.status = 'active';
  IF v_challenger_user IS NULL THEN
    RAISE EXCEPTION 'The challenger needs an active SquashHub login before this court can be booked' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.courts ct WHERE ct.id = NEW.court_id AND ct.club_id = NEW.club_id) THEN
    RAISE EXCEPTION 'The challenge court does not belong to this club' USING ERRCODE = 'check_violation';
  END IF;

  -- A retry after a lost response must not duplicate the booking.
  IF EXISTS (SELECT 1 FROM public.bookings b WHERE b.challenge_id = NEW.id AND b.status = 'active') THEN
    RETURN NEW;
  END IF;

  v_end := NEW.proposed_time + interval '1 hour';

  -- Transaction-local: all existing booking triggers and RLS see the challenger,
  -- so his own balance, limits, suspension, membership and light rules apply.
  PERFORM set_config('request.jwt.claim.sub', v_challenger_user::text, true);
  PERFORM set_config('request.jwt.claims',
    jsonb_build_object('sub', v_challenger_user, 'role', 'authenticated')::text, true);

  INSERT INTO public.bookings(
    club_id, court_id, user_id, club_member_id, opponent_id, opponent_member_id,
    date, start_time, end_time, challenge_id, is_friendly, source, booking_type, status
  ) VALUES (
    NEW.club_id, NEW.court_id, v_challenger_user, NEW.challenger_member_id,
    NEW.opponent_id, NEW.opponent_member_id,
    NEW.proposed_date, NEW.proposed_time, v_end, NEW.id, false, 'squashhub', 'match', 'active'
  );

  PERFORM set_config('request.jwt.claim.sub', COALESCE(v_prev_sub, ''), true);
  PERFORM set_config('request.jwt.claims', COALESCE(v_prev_claims, ''), true);
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('request.jwt.claim.sub', COALESCE(v_prev_sub, ''), true);
  PERFORM set_config('request.jwt.claims', COALESCE(v_prev_claims, ''), true);
  RAISE;
END;
$function$;

DROP TRIGGER IF EXISTS book_challenge_court_on_accept ON public.challenges;
CREATE TRIGGER book_challenge_court_on_accept
AFTER UPDATE OF status ON public.challenges
FOR EACH ROW EXECUTE FUNCTION public.book_challenge_court_on_accept();

REVOKE ALL ON FUNCTION public.book_challenge_court_on_accept() FROM PUBLIC, anon, authenticated;
