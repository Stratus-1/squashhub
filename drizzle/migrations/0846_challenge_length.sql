-- The challenger chooses how long a challenge is, and accepting books the court for that long.
-- 0830 always booked one hour. At a club with times of 45 minutes that takes two of them, so its members choose 45 or 90.
-- The challenged player may suggest the other length, like another time. The challenger pays for the court, so must accept it.
-- In book_challenge_court_on_accept() only the length is new; everything else is the function of 0830.

ALTER TABLE public.challenges ADD COLUMN IF NOT EXISTS duration_minutes integer;
ALTER TABLE public.challenges ADD COLUMN IF NOT EXISTS counter_duration_minutes integer; -- suggested with counter_date and counter_time

-- Only the lengths the app offers, and only before the answer. The challenger settles it, only the challenged player suggests one.
CREATE OR REPLACE FUNCTION public.keep_challenge_length()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_wrong integer;
BEGIN
  -- A length is suggested together with a time. An app that doesn't know lengths only drops the time, and the length
  -- must not come back with a later one.
  IF NEW.counter_date IS NULL THEN NEW.counter_duration_minutes := NULL; END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.status <> 'pending' THEN
      RAISE EXCEPTION 'The length of a challenge can''t be changed after the answer' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.duration_minutes IS DISTINCT FROM OLD.duration_minutes AND NOT (auth.uid() IS NOT NULL AND (
         auth.uid() = OLD.challenger_id
         OR EXISTS (SELECT 1 FROM public.club_members cm WHERE cm.id = OLD.challenger_member_id AND cm.user_id = auth.uid()))) THEN
      RAISE EXCEPTION 'Only the challenger can change the length of a challenge' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.counter_date IS NOT NULL AND NEW.counter_duration_minutes IS DISTINCT FROM OLD.counter_duration_minutes AND NOT (auth.uid() IS NOT NULL AND (
         auth.uid() = OLD.opponent_id
         OR EXISTS (SELECT 1 FROM public.club_members cm WHERE cm.id = OLD.opponent_member_id AND cm.user_id = auth.uid()))) THEN
      RAISE EXCEPTION 'Only the challenged player can suggest another length' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  SELECT m INTO v_wrong FROM unnest(ARRAY[NEW.duration_minutes, NEW.counter_duration_minutes]) m
  WHERE NOT m = ANY (CASE WHEN EXISTS (
    SELECT 1 FROM public.clubs c WHERE c.id = NEW.club_id AND c.booking_slot_minutes = 45
  ) THEN ARRAY[45, 90] ELSE ARRAY[60] END) LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'This club has no challenges of % minutes', v_wrong USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.keep_challenge_length() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS keep_challenge_length ON public.challenges;
CREATE TRIGGER keep_challenge_length BEFORE UPDATE ON public.challenges
FOR EACH ROW WHEN (NEW.duration_minutes IS DISTINCT FROM OLD.duration_minutes OR NEW.counter_duration_minutes IS DISTINCT FROM OLD.counter_duration_minutes
  OR (OLD.status = 'pending' AND NEW.counter_date IS NULL AND NEW.counter_duration_minutes IS NOT NULL))
EXECUTE FUNCTION public.keep_challenge_length();

-- After aa_populate_challenge_ids and trg_set_challenge_club_id, which fill in the club.
DROP TRIGGER IF EXISTS zz_check_challenge_length ON public.challenges;
CREATE TRIGGER zz_check_challenge_length BEFORE INSERT ON public.challenges
FOR EACH ROW WHEN (NEW.duration_minutes IS NOT NULL OR NEW.counter_duration_minutes IS NOT NULL)
EXECUTE FUNCTION public.keep_challenge_length();

-- Another time or length waits for an answer, so the player who must give it is told. The app can't do that itself:
-- members may only write messages to themselves. Once it is accepted, the booking tells the other player, as always.
CREATE OR REPLACE FUNCTION public.notify_challenge_new_time()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_counter boolean := NEW.counter_date IS NOT NULL;
  v_from uuid := CASE WHEN v_counter THEN NEW.opponent_member_id ELSE NEW.challenger_member_id END;
  v_to uuid := CASE WHEN v_counter THEN NEW.challenger_member_id ELSE NEW.opponent_member_id END;
  v_login uuid := CASE WHEN v_counter THEN NEW.challenger_id ELSE NEW.opponent_id END;
  v_date date := CASE WHEN v_counter THEN NEW.counter_date ELSE NEW.proposed_date END;
  v_time time := CASE WHEN v_counter THEN NEW.counter_time ELSE NEW.proposed_time END;
  v_minutes integer := CASE WHEN v_counter THEN COALESCE(NEW.counter_duration_minutes, NEW.duration_minutes) ELSE NEW.duration_minutes END;
BEGIN
  IF v_date IS NULL THEN RETURN NULL; END IF;
  -- Both players can change this row, so only somebody of this club is ever told or named.
  INSERT INTO public.notifications (club_member_id, user_id, title, message, type, url, data)
  SELECT m.id, m.user_id, 'New time for your challenge',
    COALESCE((SELECT cm.name FROM public.club_members cm WHERE cm.id = v_from AND cm.club_id = NEW.club_id), 'The other player') || ' suggests ' || to_char(v_date, 'FMDy FMDD Mon')
      || COALESCE(' at ' || to_char(v_time, 'HH24:MI'), '') || COALESCE(', ' || v_minutes || ' min', '') || '. Accept it, or choose another time.',
    'challenge', '/challenges', jsonb_build_object('challenge_id', NEW.id)
  FROM public.club_members m
  WHERE m.club_id = NEW.club_id AND (m.id = v_to OR (v_to IS NULL AND m.user_id = v_login)) -- older challenges have no member
  LIMIT 1;
  RETURN NULL;
END;
$function$;
REVOKE ALL ON FUNCTION public.notify_challenge_new_time() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS notify_challenge_new_time ON public.challenges;
CREATE TRIGGER notify_challenge_new_time AFTER UPDATE ON public.challenges
FOR EACH ROW WHEN (OLD.status = 'pending' AND NEW.status = 'pending' AND
  (NEW.proposed_date, NEW.proposed_time, NEW.duration_minutes, NEW.counter_date, NEW.counter_time, NEW.counter_duration_minutes)
  IS DISTINCT FROM (OLD.proposed_date, OLD.proposed_time, OLD.duration_minutes, OLD.counter_date, OLD.counter_time, OLD.counter_duration_minutes))
EXECUTE FUNCTION public.notify_challenge_new_time();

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
  v_minutes integer;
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
  -- An app that doesn't show the suggested length would book, and charge, more than its member agreed to.
  IF NEW.duration_minutes IS DISTINCT FROM
     (CASE WHEN v_is_challenger AND OLD.counter_date IS NOT NULL THEN COALESCE(OLD.counter_duration_minutes, OLD.duration_minutes) ELSE OLD.duration_minutes END) THEN
    RAISE EXCEPTION 'Accept the challenge with its saved length' USING ERRCODE = 'check_violation';
  END IF;
  -- A suggested length belongs to the suggested time, not to the one first asked for.
  IF v_is_challenger AND OLD.counter_date IS NOT NULL AND OLD.counter_duration_minutes IS NOT NULL
     AND (NEW.proposed_date, NEW.proposed_time) IS DISTINCT FROM (OLD.counter_date, OLD.counter_time) THEN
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

  -- The length both agreed on. Without one (Player app, older challenges): one of the club's own times
  -- where these are 45 minutes, else an hour, as before.
  v_minutes := COALESCE(NEW.duration_minutes,
    (SELECT CASE WHEN c.booking_slot_minutes = 45 THEN 45 END FROM public.clubs c WHERE c.id = NEW.club_id), 60);
  v_end := NEW.proposed_time + make_interval(mins => v_minutes);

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

NOTIFY pgrst, 'reload schema';
