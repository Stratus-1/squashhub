-- lovable-cron-fallback-reviewed: PR #86 approved 15-minute after-game reminder and late-agreement settlement cadence
-- The other player agrees before paying half of the court lights.
--
-- light_fee_split stays the one value that decides who pays (court-lights and end_booking_game are not changed), but a
-- booking now only becomes 'shared' once the other player said yes. Until then it is saved as 'booker': no answer is
-- never a yes. Every way to book passes the same trigger: website, Player app and court QR.
--
--  * Bookings that are already shared when this runs stay as they are. Only new requests are asked.
--  * The other player answers in the app, or on a private page from the email. Opening that page changes nothing.
--  * "Always share with this player" is that player's own choice, and can be stopped.
--  * After the game: one reminder to both, and seven days to still say yes. Half then moves back to the booker.
--  * Without enough credit for half, the other player is asked to top up before saying yes, and until then the booker
--    pays. Only the other player sees that. A club without a minimum balance for bookings asks nobody for credit.
--  * Events are left out: they have no other player on the booking, and keep their own sharing by attendance.

CREATE TABLE IF NOT EXISTS public.booking_light_shares (
  booking_id uuid PRIMARY KEY REFERENCES public.bookings(id) ON DELETE CASCADE,
  opponent_member_id uuid NOT NULL REFERENCES public.club_members(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'asked' CHECK (status IN ('asked', 'yes', 'no')),
  -- The key of the private page. Only ever sent to the other player: the booker could answer for them with it.
  token uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  asked_at timestamptz NOT NULL DEFAULT now(),
  told_at timestamptz,
  answered_at timestamptz,
  reminded_at timestamptz
);
CREATE INDEX IF NOT EXISTS booking_light_shares_opponent_idx ON public.booking_light_shares (opponent_member_id);

CREATE TABLE IF NOT EXISTS public.light_share_always (
  member_id uuid NOT NULL REFERENCES public.club_members(id) ON DELETE CASCADE,
  with_member_id uuid NOT NULL REFERENCES public.club_members(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (member_id, with_member_id)
);

-- Each whole charge is moved once.
CREATE TABLE IF NOT EXISTS public.light_share_moves (
  charge_txn_id uuid PRIMARY KEY,
  booking_id uuid NOT NULL,
  given_back numeric NOT NULL,
  partner_paid numeric NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.booking_light_shares ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.light_share_always ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.light_share_moves ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.booking_light_shares, public.light_share_always, public.light_share_moves FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.booking_light_shares, public.light_share_always, public.light_share_moves TO service_role;
-- The app reads and writes these only through the functions below, which never give the booker the token.

-- What a player is short to pay _half, by the club's own rule for a member account (invoices not due yet, monthly
-- payments and allowances count as they do for a booking). 0 when the club has no minimum balance, or pays their lights.
-- shortcut: another yes whose lights were not charged yet does not count, as with bookings. Add those up if members run into debt that way.
CREATE OR REPLACE FUNCTION public._light_share_short(_member uuid, _half numeric)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE WHEN COALESCE(_half, 0) <= 0 OR (public._club_booking_rules(c, m.id)).min_booking_balance IS NULL OR public.member_free_lights(m.id) THEN 0
              ELSE (SELECT g.shortfall FROM public.member_account_gate(m.id, _half) g) END
    FROM public.club_members m JOIN public.clubs c ON c.id = m.club_id WHERE m.id = _member;
$$;

-- "Always share" counts while there is credit for half of this game, at the player's highest rate: the exact one is only
-- known once the booking is saved. The booker never hears that somebody always shares: a question after that would mean too little credit.
CREATE OR REPLACE FUNCTION public._light_share_always(_member uuid, _with uuid, _hours numeric)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.light_share_always a
      JOIN public.club_members m ON m.id = a.member_id JOIN public.clubs c ON c.id = m.club_id
      CROSS JOIN LATERAL public._booking_category_rule(m.id) r
     WHERE a.member_id = _member AND a.with_member_id = _with
       AND public._light_share_short(m.id, round(_hours / 2
             * GREATEST(COALESCE(r.peak_light_fee_per_hour, c.light_fee_per_hour), COALESCE(r.normal_light_fee_per_hour, c.light_fee_per_hour), 0), 2)) = 0);
$$;

-- 1. Saving a booking -------------------------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.light_share_needs_yes()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  s public.booking_light_shares;
  v_want boolean := COALESCE(NEW.light_fee_split IN ('shared', 'split'), false);
  v_agreed boolean;
BEGIN
  -- GoBook can hand a booking to another person, with the other player still on it: the yes was for the first booker.
  IF TG_OP = 'UPDATE' AND OLD.club_member_id IS NOT NULL AND NEW.club_member_id IS DISTINCT FROM OLD.club_member_id THEN
    DELETE FROM public.booking_light_shares WHERE booking_id = NEW.id;
    IF v_want THEN NEW.light_fee_split := 'booker'; END IF;
    RETURN NEW;
  END IF;
  -- The Player app sends 'booker' with every change of a booking, as its server and without a login. That is not a choice:
  -- what the booker wanted stands, also for a booking that was shared before this rule.
  IF TG_OP = 'UPDATE' AND auth.uid() IS NULL AND NOT v_want
     AND (OLD.light_fee_split IN ('shared', 'split') OR EXISTS (SELECT 1 FROM public.booking_light_shares l WHERE l.booking_id = NEW.id)) THEN
    v_want := true; NEW.light_fee_split := 'shared';
  END IF;
  IF NEW.opponent_member_id IS NULL THEN
    -- Nobody to share with now, and the time changes: an answer about the old time may not count when a player is chosen again.
    IF TG_OP = 'UPDATE' AND (NEW.date <> OLD.date OR NEW.start_time <> OLD.start_time OR NEW.end_time > OLD.end_time) THEN
      DELETE FROM public.booking_light_shares WHERE booking_id = NEW.id;
      IF FOUND THEN NEW.light_fee_split := 'shared'; END IF; -- what the booker wanted, so the next player is asked
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    -- The website saves with an upsert. Saved again, it goes on as an update: that answers for itself below.
    IF EXISTS (SELECT 1 FROM public.bookings b WHERE b.id = NEW.id) THEN RETURN NEW; END IF;
  ELSE
    SELECT * INTO s FROM public.booking_light_shares WHERE booking_id = NEW.id;
    IF OLD.light_fee_split IN ('shared', 'split') AND OLD.opponent_member_id = NEW.opponent_member_id THEN
      -- The booker pays after all: the yes is no longer needed.
      IF NOT v_want THEN DELETE FROM public.booking_light_shares WHERE booking_id = NEW.id; RETURN NEW; END IF;
      -- Agreed, or booked before this rule. A yes is for this time only: longer or on another moment is asked again.
      IF s.booking_id IS NULL OR (NEW.date = OLD.date AND NEW.start_time = OLD.start_time AND NEW.end_time <= OLD.end_time) THEN RETURN NEW; END IF;
    -- The game is now longer or on another moment: the old question, its link and a yes are about a game that is gone, so this one is asked. A no stays a no.
    ELSIF s.opponent_member_id = NEW.opponent_member_id AND NOT (s.status IN ('asked', 'yes') AND (NEW.date <> OLD.date OR NEW.start_time <> OLD.start_time OR NEW.end_time > OLD.end_time)) THEN
      IF v_want THEN NEW.light_fee_split := CASE WHEN s.status = 'yes' THEN 'shared' ELSE 'booker' END; END IF;
      RETURN NEW;
    END IF;
    -- Another player, on a booking whose booker wanted to share: ask the new one.
    v_want := v_want OR COALESCE(s.status IN ('asked', 'no'), false);
  END IF;
  IF NOT v_want OR NOT EXISTS (SELECT 1 FROM public.clubs c WHERE c.id = NEW.club_id AND c.lights_integration_enabled) THEN RETURN NEW; END IF;
  -- A member of another club has no account here to share with.
  IF NOT EXISTS (SELECT 1 FROM public.club_members p WHERE p.id = NEW.opponent_member_id AND p.club_id = NEW.club_id) THEN
    NEW.light_fee_split := 'booker'; RETURN NEW;
  END IF;

  -- One login for both players (a family) needs no question: that person is choosing now. The Player app has no login here, and only
  -- books for the member who is signed in to it.
  v_agreed := public._light_share_always(NEW.opponent_member_id, NEW.club_member_id, extract(epoch FROM NEW.end_time - NEW.start_time) / 3600)
    OR EXISTS (SELECT 1 FROM public.club_members p JOIN public.club_members m ON m.user_id = p.user_id
                WHERE p.id = NEW.opponent_member_id AND m.id = NEW.club_member_id AND p.user_id = COALESCE(auth.uid(), m.user_id));
  NEW.light_fee_split := CASE WHEN v_agreed THEN 'shared' ELSE 'booker' END;
  -- The booking itself is only there after this statement; light_share_ask then reads this.
  PERFORM set_config('app.light_share', COALESCE(current_setting('app.light_share', true), '') || NEW.id || CASE WHEN v_agreed THEN ':yes,' ELSE ':asked,' END, true);
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.light_share_ask()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_all text := COALESCE(current_setting('app.light_share', true), '');
  v_status text := substring(v_all FROM NEW.id::text || ':(yes|asked),');
BEGIN
  IF v_status IS NULL THEN RETURN NULL; END IF;
  PERFORM set_config('app.light_share', replace(v_all, NEW.id || ':' || v_status || ',', ''), true);
  INSERT INTO public.booking_light_shares AS s (booking_id, opponent_member_id, status, answered_at)
  VALUES (NEW.id, NEW.opponent_member_id, v_status, CASE WHEN v_status = 'yes' THEN now() END)
  ON CONFLICT (booking_id) DO UPDATE SET opponent_member_id = EXCLUDED.opponent_member_id, status = EXCLUDED.status,
    answered_at = EXCLUDED.answered_at, token = gen_random_uuid(), asked_at = now(), told_at = NULL, reminded_at = NULL;
  RETURN NULL;
END $$;

-- "I'll pay" for a game whose question is still open: nobody is asked any more. Only the website, where it is a real choice:
-- the Player app sends 'booker' with every change of a booking, as its server and without a login.
CREATE OR REPLACE FUNCTION public.light_share_booker_pays()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF auth.uid() IS NOT NULL THEN DELETE FROM public.booking_light_shares WHERE booking_id = NEW.id; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS zy_light_share_booker_pays ON public.bookings;
CREATE TRIGGER zy_light_share_booker_pays BEFORE UPDATE OF light_fee_split ON public.bookings
  FOR EACH ROW WHEN (NEW.light_fee_split = 'booker') EXECUTE FUNCTION public.light_share_booker_pays();

-- After the lights are chosen (trg_zz_auto_lights_with_booking).
DROP TRIGGER IF EXISTS zz_light_share_needs_yes ON public.bookings;
CREATE TRIGGER zz_light_share_needs_yes BEFORE INSERT OR UPDATE OF light_fee_split, opponent_member_id, date, start_time, end_time ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.light_share_needs_yes();
-- Before notify_on_booking_created, which tells the other player.
DROP TRIGGER IF EXISTS aa_light_share_ask ON public.bookings;
CREATE TRIGGER aa_light_share_ask AFTER INSERT OR UPDATE OF light_fee_split, opponent_member_id, date, start_time, end_time ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.light_share_ask();

-- 2. Telling the other player: in the message they already get, so it stays one message --------------------------------

CREATE OR REPLACE FUNCTION public.light_share_in_message()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE s public.booking_light_shares;
BEGIN
  -- Members can write a notification to themselves: the key only goes on one that is addressed to the other player's login.
  SELECT l.* INTO s FROM public.booking_light_shares l JOIN public.club_members p ON p.id = l.opponent_member_id
   WHERE l.booking_id::text = NEW.data->>'booking_id' AND l.opponent_member_id = NEW.club_member_id
     AND COALESCE(NEW.user_id, '00000000-0000-0000-0000-000000000000') = COALESCE(p.user_id, '00000000-0000-0000-0000-000000000000');
  IF s.status = 'yes' THEN
    NEW.message := NEW.message || '. You share the lights with this player, half each';
  ELSIF s.status = 'asked' THEN
    NEW.message := NEW.message || '. Will you pay half of the lights? You pay nothing unless you say yes';
    NEW.url := '/share-lights/' || s.token;
    -- A question about money also goes by email, whatever the club chose for its confirmations.
    NEW.data := NEW.data - 'suppress_email';
    UPDATE public.booking_light_shares SET told_at = now() WHERE booking_id = s.booking_id;
  END IF;
  RETURN NEW;
END $$;
-- The name puts it after the club's own switches: a message they stop is not counted as told.
DROP TRIGGER IF EXISTS zz_light_share_in_message ON public.notifications;
CREATE TRIGGER zz_light_share_in_message BEFORE INSERT ON public.notifications
  FOR EACH ROW WHEN (NEW.title = 'Court booked with you') EXECUTE FUNCTION public.light_share_in_message();

-- At the end of the transaction: nobody was told yet (messages switched off, or sharing chosen later), so ask now.
CREATE OR REPLACE FUNCTION public.light_share_tell()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE s record;
BEGIN
  SELECT l.token, b.id, b.date, b.start_time, p.id AS member, p.user_id, m.name AS booker, c.name AS court INTO s
    FROM public.booking_light_shares l
    JOIN public.bookings b ON b.id = l.booking_id
    JOIN public.club_members p ON p.id = l.opponent_member_id
    LEFT JOIN public.club_members m ON m.id = b.club_member_id
    LEFT JOIN public.courts c ON c.id = b.court_id
   WHERE l.booking_id = NEW.booking_id AND l.status = 'asked' AND l.told_at IS NULL AND l.token = NEW.token
     AND COALESCE(b.status, 'active') = 'active';
  IF NOT FOUND THEN RETURN NULL; END IF;
  INSERT INTO public.notifications (club_member_id, user_id, title, message, type, url, data)
  VALUES (s.member, COALESCE(s.user_id, '00000000-0000-0000-0000-000000000000'), 'Share the court lights?',
    COALESCE(s.booker, 'A player') || ' booked ' || COALESCE(s.court, 'a court') || ' with you on ' || s.date || ' at ' || left(s.start_time::text, 5)
      || '. Will you pay half of the lights? You pay nothing unless you say yes.',
    'booking', '/share-lights/' || s.token, jsonb_build_object('booking_id', s.id));
  UPDATE public.booking_light_shares SET told_at = now() WHERE booking_id = s.id;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS light_share_tell ON public.booking_light_shares;
CREATE CONSTRAINT TRIGGER light_share_tell AFTER INSERT OR UPDATE OF token ON public.booking_light_shares
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.light_share_tell();

-- 3. Money that was already charged -----------------------------------------------------------------------------------

-- The whole-game light charges of a booking that were not moved yet, and what half is: each player at his own rate, as
-- lightSessionCharges in court-lights has it. What the club paid (free lights) is not the booker's to share: court-lights
-- writes that just after the charge, so a charge waits two minutes.
-- Lights that went on before _light_share_from are of an earlier game and do not count.
CREATE INDEX IF NOT EXISTS member_credit_transactions_light_charge_idx ON public.member_credit_transactions (reference)
  WHERE type = 'credit' AND method = 'system';
-- From when lights belong to the game that is asked about. The Player app can move a booking that was played to a new time, with another
-- player. That asks again, so lights from before both the question and the start are not of this game.
CREATE OR REPLACE FUNCTION public._light_share_from(_booking uuid)
RETURNS timestamptz LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT LEAST((b.date + b.start_time) AT TIME ZONE 'Africa/Johannesburg', s.asked_at)
    FROM public.bookings b LEFT JOIN public.booking_light_shares s ON s.booking_id = b.id WHERE b.id = _booking;
$$;
CREATE OR REPLACE FUNCTION public._light_share_halves(_booking uuid)
RETURNS TABLE (charge_id uuid, session_id uuid, minutes numeric, given_back numeric, partner_pays numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT t.id, l.id, l.minutes,
         round((t.amount - round(l.minutes / 120 * l.booker_rate, 2)) * f.unpaid, 2),
         round(round(l.minutes / 120 * l.partner_rate, 2) * f.unpaid, 2)
    FROM public.bookings b
    JOIN public.member_credit_transactions t ON t.reference = b.id::text AND t.club_member_id = b.club_member_id
     AND t.type = 'credit' AND t.method = 'system' AND t.status = 'confirmed' AND t.amount > 0
     AND t.description LIKE 'Court lights – %' AND t.confirmed_at < now() - interval '2 minutes'
    JOIN LATERAL (
      SELECT x.id, x.started_at, x.duration_minutes::numeric AS minutes, COALESCE(x.fee_per_hour, 0)::numeric AS booker_rate,
             COALESCE(x.opponent_fee_per_hour, x.fee_per_hour, 0)::numeric AS partner_rate
        FROM public.light_sessions x
       WHERE x.booking_id = b.id AND x.status = 'completed' AND x.manual_by_member_id IS NULL AND x.fee_charged = t.amount
       ORDER BY abs(extract(epoch FROM x.ended_at - t.confirmed_at)) LIMIT 1
    ) l ON true
    CROSS JOIN LATERAL (
      SELECT GREATEST(0, 1 - COALESCE((SELECT sum(p.amount) FROM public.light_fee_sponsorships p WHERE p.charge_txn_id = t.id), 0) / t.amount) AS unpaid
    ) f
   WHERE b.id = _booking AND f.unpaid > 0 AND l.started_at >= public._light_share_from(b.id)
     AND NOT EXISTS (SELECT 1 FROM public.light_share_moves v WHERE v.charge_txn_id = t.id);
$$;

-- Only called by the job below, never by the answer itself: one path, without the rights or limits of who pressed Yes.
CREATE OR REPLACE FUNCTION public._light_share_settle(_booking uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE b record; h record; v_back uuid; v_pay uuid; v_ref uuid; v_note text;
BEGIN
  SELECT k.id, k.club_id, k.club_member_id, k.opponent_member_id, m.user_id, p.user_id AS partner_user, p.name AS partner, c.name AS court INTO b
    FROM public.bookings k JOIN public.club_members p ON p.id = k.opponent_member_id AND p.club_id = k.club_id
    LEFT JOIN public.club_members m ON m.id = k.club_member_id LEFT JOIN public.courts c ON c.id = k.court_id
   WHERE k.id = _booking AND k.light_fee_split IN ('shared', 'split') FOR UPDATE OF k;
  IF NOT FOUND THEN RETURN; END IF;
  FOR h IN SELECT * FROM public._light_share_halves(_booking) LOOP
    INSERT INTO public.light_share_moves (charge_txn_id, booking_id, given_back, partner_paid)
    VALUES (h.charge_id, _booking, h.given_back, h.partner_pays) ON CONFLICT DO NOTHING;
    IF NOT FOUND THEN CONTINUE; END IF;

    IF h.given_back > 0 THEN
      v_note := 'Court lights – half back, shared with ' || COALESCE(b.partner, 'the other player') || ' (' || round(h.minutes) || 'min on ' || COALESCE(b.court, 'court') || ')';
      INSERT INTO public.member_credit_transactions (user_id, club_id, club_member_id, amount, type, method, status, confirmed_at, description, reference)
      VALUES (b.user_id, b.club_id, b.club_member_id, h.given_back, 'debit', 'system', 'confirmed', now(), v_note, _booking::text) RETURNING id INTO v_back;
      v_ref := gen_random_uuid();
      INSERT INTO public.club_journal_entries (club_id, club_member_id, account, debit, credit, description, journal_ref, transaction_id, created_at) VALUES
        (b.club_id, b.club_member_id, 'light_fees_income', h.given_back, 0, v_note, v_ref, v_back, now()),
        (b.club_id, b.club_member_id, 'debtors', 0, h.given_back, v_note, v_ref, v_back, now());
    END IF;
    IF h.partner_pays > 0 THEN
      -- As court-lights writes a shared charge: trg_journal_light_fee posts it, and the club's free lights still apply.
      INSERT INTO public.member_credit_transactions (user_id, club_id, club_member_id, amount, type, method, status, confirmed_at, description, reference)
      VALUES (b.partner_user, b.club_id, b.opponent_member_id, h.partner_pays, 'credit', 'system', 'confirmed', now(),
        'Court lights (50%) – ' || round(h.minutes) || 'min on ' || COALESCE(b.court, 'court'), _booking::text) RETURNING id INTO v_pay;
      PERFORM public.free_lights_sponsor(h.session_id, ARRAY[v_pay]);
    END IF;
  END LOOP;
END $$;

-- 4. The answer -------------------------------------------------------------------------------------------------------

-- What the other player is asked. state: asked, yes, no, closed (seven days after the game) or gone (cancelled, or someone else plays).
CREATE OR REPLACE FUNCTION public._light_share_view(_booking uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT jsonb_build_object(
    'booking_id', b.id,
    -- What is asked about. It comes back with the answer, so a yes never counts for a time that was not on the screen.
    'game', md5(concat_ws('|', b.date, b.start_time, b.end_time, s.opponent_member_id)),
    'state', CASE WHEN COALESCE(b.status, 'active') <> 'active' OR b.opponent_member_id IS DISTINCT FROM s.opponent_member_id THEN 'gone'
                  WHEN s.status <> 'yes' AND now() > e.ends + interval '7 days' THEN 'closed' ELSE s.status END,
    'club', cl.name, 'booker', m.name, 'partner', p.name, 'court', c.name,
    'date', b.date, 'start_time', left(b.start_time::text, 5), 'end_time', left(b.end_time::text, 5),
    'over', now() > e.ends, 'last_day', ((e.ends + interval '7 days') AT TIME ZONE 'Africa/Johannesburg')::date,
    'charged', h.half IS NOT NULL,
    'currency', jsonb_build_object('currency_symbol', cl.currency_symbol, 'currency_code', cl.currency_code),
    -- What was charged, or else about what the whole time costs. While the lights are on, or a charge is still too new to
    -- move, more is coming: then the higher of the two, so nobody says yes with credit for only a part.
    'half', CASE WHEN l.is_on OR EXISTS (SELECT 1 FROM public.member_credit_transactions t
                       WHERE t.reference = b.id::text AND t.type = 'credit' AND t.method = 'system' AND t.confirmed_at >= now() - interval '2 minutes')
                 THEN GREATEST(h.half, a.half) ELSE COALESCE(h.half, a.half) END,
    'always', EXISTS (SELECT 1 FROM public.light_share_always a WHERE a.member_id = s.opponent_member_id AND a.with_member_id = b.club_member_id))
    FROM public.booking_light_shares s
    JOIN public.bookings b ON b.id = s.booking_id
    JOIN public.clubs cl ON cl.id = b.club_id
    JOIN public.club_members p ON p.id = s.opponent_member_id
    LEFT JOIN public.club_members m ON m.id = b.club_member_id
    LEFT JOIN public.courts c ON c.id = b.court_id
    CROSS JOIN LATERAL (SELECT (b.date + b.end_time) AT TIME ZONE 'Africa/Johannesburg' AS ends) e
    CROSS JOIN LATERAL (SELECT sum(partner_pays) AS half FROM public._light_share_halves(b.id)) h
    -- Lights are charged at the rate from when they went on, not at one the club changed since. Also just after they went off.
    LEFT JOIN LATERAL (SELECT COALESCE(x.opponent_fee_per_hour, x.fee_per_hour)::numeric AS rate, x.status = 'active' AS is_on FROM public.light_sessions x
                        WHERE x.booking_id = b.id AND (x.status = 'active' OR (x.status = 'completed' AND x.manual_by_member_id IS NULL))
                          AND x.started_at >= public._light_share_from(b.id)
                        ORDER BY x.status = 'active' DESC, x.started_at DESC LIMIT 1) l ON true
    CROSS JOIN LATERAL (SELECT round((extract(epoch FROM b.end_time - b.start_time) / 7200)::numeric
                                 * COALESCE(l.rate, public.booking_light_fee_per_hour(b.id, s.opponent_member_id), 0), 2) AS half) a
   WHERE s.booking_id = _booking;
$$;

-- The same for the other player only, with whether there is enough credit to say yes. Never for the booker: it is not their business.
CREATE OR REPLACE FUNCTION public._light_share_own_view(_booking uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v jsonb := public._light_share_view(_booking); v_short numeric := 0;
BEGIN
  IF v->>'state' IN ('asked', 'no') THEN
    SELECT public._light_share_short(s.opponent_member_id, (v->>'half')::numeric) INTO v_short FROM public.booking_light_shares s WHERE s.booking_id = _booking;
  END IF;
  RETURN v || jsonb_build_object('short', v_short > 0, 'short_by', v_short);
END $$;

CREATE OR REPLACE FUNCTION public._light_share_answer(_booking uuid, _token uuid, _game text, _yes boolean, _always boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE b public.bookings; s public.booking_light_shares; v jsonb;
BEGIN
  SELECT * INTO b FROM public.bookings WHERE id = _booking FOR UPDATE;
  SELECT * INTO s FROM public.booking_light_shares WHERE booking_id = _booking;
  -- Another player was chosen while this answer was on its way: it is not theirs to answer any more.
  IF s.token IS DISTINCT FROM _token THEN RETURN jsonb_build_object('state', 'gone'); END IF;
  v := public._light_share_own_view(_booking);
  -- A yes stands: the booker counts on it. A no can still become a yes.
  IF _yes IS NULL OR v->>'state' NOT IN ('asked', 'no') THEN RETURN v; END IF;
  -- The game changed while the question was on the screen: nothing is saved, and the new one is shown.
  IF v->>'game' IS DISTINCT FROM _game THEN RETURN v; END IF;
  -- Too little credit: nothing is saved, so the question stays open and the booker hears nothing.
  IF _yes AND (v->>'short')::boolean THEN RETURN v; END IF;

  UPDATE public.booking_light_shares SET status = CASE WHEN _yes THEN 'yes' ELSE 'no' END, answered_at = now() WHERE booking_id = _booking;
  UPDATE public.notifications SET read = true
   WHERE club_member_id = s.opponent_member_id AND NOT COALESCE(read, false) AND data->>'booking_id' = _booking::text AND url LIKE '/share-lights/%';
  IF _yes THEN
    IF COALESCE(_always, false) THEN
      INSERT INTO public.light_share_always (member_id, with_member_id) VALUES (s.opponent_member_id, b.club_member_id) ON CONFLICT DO NOTHING;
    END IF;
    -- Only who pays changes, so the rules for making a booking are skipped as in end_booking_game (0808). They look at
    -- the credit of the booker, and would refuse the other player.
    PERFORM set_config('app.ending_game', '1', true);
    UPDATE public.bookings SET light_fee_split = 'shared' WHERE id = _booking;
    PERFORM set_config('app.ending_game', '', true);
    -- Lights that were charged already: light_share_after_game moves the half, within a quarter of an hour.
  ELSIF s.status = 'asked' THEN
    INSERT INTO public.notifications (club_member_id, user_id, title, message, type, url, data)
    SELECT m.id, COALESCE(m.user_id, '00000000-0000-0000-0000-000000000000'), 'Lights not shared',
           (SELECT name FROM public.club_members WHERE id = s.opponent_member_id) || ' does not want to share the lights on ' || b.date || ' at ' || left(b.start_time::text, 5) || ', so they stay on your account.',
           'booking', '/bookings?date=' || b.date, jsonb_build_object('booking_id', b.id, 'suppress_email', 'true')
      FROM public.club_members m WHERE m.id = b.club_member_id;
  END IF;
  INSERT INTO public.audit_events (club_id, actor_user_id, entity_type, entity_id, action, before_data, after_data)
  VALUES (b.club_id, auth.uid(), 'booking', b.id, 'light_share_answered', jsonb_build_object('status', s.status),
          jsonb_build_object('status', CASE WHEN _yes THEN 'yes' ELSE 'no' END, 'member_id', s.opponent_member_id, 'always', COALESCE(_yes AND _always, false)));
  RETURN public._light_share_own_view(_booking);
END $$;

-- In the app: only the other player. An administrator who is looking on cannot answer for them.
CREATE OR REPLACE FUNCTION public.answer_light_share(_booking_id uuid, _game text, _yes boolean, _always boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_token uuid;
BEGIN
  SELECT token INTO v_token FROM public.booking_light_shares WHERE booking_id = _booking_id AND public.is_member_owner(opponent_member_id);
  IF v_token IS NULL THEN
    RAISE EXCEPTION 'Only the other player can answer this' USING ERRCODE = '42501';
  END IF;
  RETURN public._light_share_answer(_booking_id, v_token, _game, _yes, _always);
END $$;

-- The private page. Without _yes it only shows the question: mail scanners open links too.
CREATE OR REPLACE FUNCTION public.light_share_link(_token uuid, _game text DEFAULT NULL, _yes boolean DEFAULT NULL, _always boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_booking uuid; v jsonb;
BEGIN
  SELECT booking_id INTO v_booking FROM public.booking_light_shares WHERE token = _token;
  IF v_booking IS NULL THEN RETURN jsonb_build_object('state', 'gone'); END IF;
  v := CASE WHEN _yes IS NULL THEN public._light_share_own_view(v_booking) ELSE public._light_share_answer(v_booking, _token, _game, _yes, _always) END;
  -- An old link says nothing about a game that is off: no names, no court.
  -- And an email can be forwarded: it says that there is too little credit, not how much.
  RETURN CASE WHEN v->>'state' = 'gone' THEN jsonb_build_object('state', 'gone') ELSE v - 'short_by' END;
END $$;

-- For the two players: where one booking stands. NULL when nobody was asked.
CREATE OR REPLACE FUNCTION public.booking_light_share(_booking_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE WHEN public.is_member_owner(b.opponent_member_id) THEN public._light_share_own_view(b.id) ELSE public._light_share_view(b.id) - 'always' END FROM public.bookings b
   WHERE b.id = _booking_id AND (public.is_member_owner(b.club_member_id) OR public.is_member_owner(b.opponent_member_id));
$$;

-- What one player still has to answer, and with whom they always share.
CREATE OR REPLACE FUNCTION public.my_light_shares(_member_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.is_member_owner(_member_id) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object(
    'asks', (SELECT COALESCE(jsonb_agg(v.ask ORDER BY v.ask->>'date', v.ask->>'start_time'), '[]')
      FROM public.booking_light_shares s JOIN public.bookings b ON b.id = s.booking_id
      CROSS JOIN LATERAL (SELECT public._light_share_own_view(s.booking_id) AS ask OFFSET 0) v -- OFFSET 0: worked out once, not for every use below
      WHERE s.opponent_member_id = _member_id AND s.status = 'asked' AND b.date >= current_date - 8 AND v.ask->>'state' = 'asked'
        -- Played without lights: there is nothing to share.
        AND (NOT (v.ask->>'over')::boolean OR (v.ask->>'charged')::boolean)),
    'always', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name) ORDER BY m.name), '[]')
      FROM public.light_share_always a JOIN public.club_members m ON m.id = a.with_member_id WHERE a.member_id = _member_id));
END $$;

CREATE OR REPLACE FUNCTION public.stop_light_share_always(_member_id uuid, _with_member_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.is_member_owner(_member_id) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  DELETE FROM public.light_share_always WHERE member_id = _member_id AND with_member_id = _with_member_id;
END $$;

-- 5. After the game ---------------------------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.light_share_after_game()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r record; v jsonb;
BEGIN
  FOR r IN SELECT s.booking_id, s.opponent_member_id, s.token, b.club_member_id
             FROM public.booking_light_shares s JOIN public.bookings b ON b.id = s.booking_id
            WHERE (s.status = 'yes' OR (s.status = 'asked' AND s.reminded_at IS NULL)) AND b.date >= current_date - 8
              AND now() > (b.date + b.end_time) AT TIME ZONE 'Africa/Johannesburg' LOOP
    v := public._light_share_view(r.booking_id);
    IF NOT (v->>'charged')::boolean THEN CONTINUE; END IF;
    IF v->>'state' = 'yes' THEN PERFORM public._light_share_settle(r.booking_id); END IF;
    IF v->>'state' <> 'asked' THEN CONTINUE; END IF;
    UPDATE public.booking_light_shares SET reminded_at = now() WHERE booking_id = r.booking_id AND token = r.token AND status = 'asked' AND reminded_at IS NULL;
    IF NOT FOUND THEN CONTINUE; END IF;
    INSERT INTO public.notifications (club_member_id, user_id, title, message, type, url, data)
    SELECT m.id, COALESCE(m.user_id, '00000000-0000-0000-0000-000000000000'),
           CASE WHEN m.id = r.opponent_member_id THEN 'Share the court lights?' ELSE 'Lights not shared yet' END,
           CASE WHEN m.id = r.opponent_member_id
             THEN COALESCE(v->>'booker', 'The other player') || ' paid for all the lights of your game on ' || (v->>'date') || '. You can still pay half until ' || (v->>'last_day') || '.'
             ELSE (SELECT name FROM public.club_members WHERE id = r.opponent_member_id) || ' has not answered yet, so you paid for all the lights of your game on ' || (v->>'date') || '. Half comes back to you if they say yes by ' || (v->>'last_day') || '.' END,
           'booking', CASE WHEN m.id = r.opponent_member_id THEN '/share-lights/' || r.token ELSE '/bookings?date=' || (v->>'date') END,
           jsonb_build_object('booking_id', r.booking_id)
      FROM public.club_members m WHERE m.id IN (r.opponent_member_id, r.club_member_id);
  END LOOP;
END $$;

REVOKE ALL ON FUNCTION public.light_share_booker_pays(), public.light_share_needs_yes(), public.light_share_ask(), public.light_share_in_message(), public.light_share_tell(),
  public._light_share_from(uuid), public._light_share_halves(uuid), public._light_share_settle(uuid), public._light_share_view(uuid), public._light_share_own_view(uuid),
  public._light_share_short(uuid, numeric), public._light_share_always(uuid, uuid, numeric), public._light_share_answer(uuid, uuid, text, boolean, boolean),
  public.light_share_after_game() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.answer_light_share(uuid, text, boolean, boolean), public.booking_light_share(uuid), public.my_light_shares(uuid), public.stop_light_share_always(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.light_share_link(uuid, text, boolean, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.answer_light_share(uuid, text, boolean, boolean), public.booking_light_share(uuid), public.my_light_shares(uuid), public.stop_light_share_always(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.light_share_link(uuid, text, boolean, boolean) TO anon, authenticated;

SELECT cron.schedule('light-share-after-game', '*/15 * * * *', 'SELECT public.light_share_after_game()');
