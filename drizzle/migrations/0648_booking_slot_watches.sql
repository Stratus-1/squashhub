CREATE TABLE public.booking_slot_watches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  court_id integer NOT NULL REFERENCES public.courts(id) ON DELETE CASCADE,
  date date NOT NULL,
  start_time time NOT NULL,
  end_time time NOT NULL,
  club_member_id uuid NOT NULL REFERENCES public.club_members(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  notified_at timestamptz,
  UNIQUE (court_id, date, start_time, club_member_id)
);
CREATE INDEX booking_slot_watches_slot_idx ON public.booking_slot_watches (court_id, date);
CREATE INDEX booking_slot_watches_club_date_idx ON public.booking_slot_watches (club_id, date);
CREATE INDEX booking_slot_watches_member_idx ON public.booking_slot_watches (club_member_id);
CREATE INDEX booking_slot_watches_user_idx ON public.booking_slot_watches (user_id);

GRANT SELECT ON public.booking_slot_watches TO authenticated;
GRANT ALL ON public.booking_slot_watches TO service_role;
ALTER TABLE public.booking_slot_watches ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read their own slot watches" ON public.booking_slot_watches
  FOR SELECT TO authenticated USING (user_id = auth.uid());

COMMENT ON TABLE public.booking_slot_watches IS 'A member asked to be emailed when a booked court slot opens up. Written only through slot_watch_set; emailed once by _slot_watch_notify.';

-- Ask for (or stop) a notice on one booked slot.
CREATE OR REPLACE FUNCTION public.slot_watch_set(p_member_id uuid, p_court_id integer, p_date date, p_start time, p_end time, p_on boolean)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE m public.club_members%ROWTYPE; v_open int;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Please log in again.'; END IF;
  SELECT * INTO m FROM public.club_members WHERE id = p_member_id AND user_id = auth.uid() AND status = 'active';
  IF NOT FOUND THEN RAISE EXCEPTION 'Only an active club member can ask for this notice.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.courts c WHERE c.id = p_court_id AND c.club_id = m.club_id) THEN
    RAISE EXCEPTION 'That court is not at your club.';
  END IF;

  DELETE FROM public.booking_slot_watches WHERE club_member_id = m.id AND date < (now() AT TIME ZONE 'Africa/Johannesburg')::date;

  IF NOT p_on THEN
    DELETE FROM public.booking_slot_watches
     WHERE club_member_id = m.id AND court_id = p_court_id AND date = p_date AND start_time = p_start;
    RETURN false;
  END IF;

  IF p_end <= p_start THEN RAISE EXCEPTION 'That slot is not valid.'; END IF;
  IF (p_date + p_start) <= (now() AT TIME ZONE 'Africa/Johannesburg') THEN
    RAISE EXCEPTION 'That slot has already started.';
  END IF;
  IF trim(COALESCE(m.email, '')) NOT LIKE '%@%' THEN
    RAISE EXCEPTION 'Add an email address to your profile first, so we can tell you when the slot opens.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.bookings b WHERE b.court_id = p_court_id AND b.date = p_date
                   AND b.status = 'active' AND b.start_time < p_end AND b.end_time > p_start) THEN
    RAISE EXCEPTION 'That slot is open already — you can book it now.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.bookings b WHERE b.court_id = p_court_id AND b.date = p_date
               AND b.status = 'active' AND b.start_time < p_end AND b.end_time > p_start
               AND m.id IN (b.club_member_id, b.opponent_member_id)) THEN
    RAISE EXCEPTION 'You are already on this booking.';
  END IF;
  SELECT count(*) INTO v_open FROM public.booking_slot_watches WHERE club_member_id = m.id AND notified_at IS NULL;
  IF v_open >= 20 THEN RAISE EXCEPTION 'You are already waiting for 20 slots. Remove one first.'; END IF;

  INSERT INTO public.booking_slot_watches (club_id, court_id, date, start_time, end_time, club_member_id, user_id)
  VALUES (m.club_id, p_court_id, p_date, p_start, p_end, m.id, auth.uid())
  ON CONFLICT (court_id, date, start_time, club_member_id)
  DO UPDATE SET notified_at = NULL, end_time = EXCLUDED.end_time, created_at = now();
  RETURN true;
END; $$;
REVOKE ALL ON FUNCTION public.slot_watch_set(uuid, integer, date, time, time, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.slot_watch_set(uuid, integer, date, time, time, boolean) TO authenticated;

-- How many members are waiting per slot on a day (numbers only, never names).
CREATE OR REPLACE FUNCTION public.slot_watch_list(p_club_id uuid, p_date date, p_member_id uuid DEFAULT NULL)
RETURNS TABLE (court_id integer, start_time time, end_time time, waiting integer, mine boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT w.court_id, w.start_time, max(w.end_time), count(*)::int,
         bool_or(w.user_id = auth.uid() AND (p_member_id IS NULL OR w.club_member_id = p_member_id))
    FROM public.booking_slot_watches w
   WHERE w.club_id = p_club_id AND w.date = p_date AND w.notified_at IS NULL
     AND EXISTS (SELECT 1 FROM public.club_members cm WHERE cm.club_id = p_club_id AND cm.user_id = auth.uid())
   GROUP BY w.court_id, w.start_time;
$$;
REVOKE ALL ON FUNCTION public.slot_watch_list(uuid, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.slot_watch_list(uuid, date, uuid) TO authenticated;

-- Email everyone waiting for a slot that is now free. Each request is emailed once.
CREATE OR REPLACE FUNCTION public._slot_watch_notify(p_court_id integer, p_date date, p_start time, p_end time)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE n int;
BEGIN
  WITH due AS (
    UPDATE public.booking_slot_watches w SET notified_at = now()
     WHERE w.court_id = p_court_id AND w.date = p_date AND w.notified_at IS NULL
       AND w.start_time < p_end AND w.end_time > p_start
       AND (w.date + w.start_time) > (now() AT TIME ZONE 'Africa/Johannesburg')
       AND NOT EXISTS (SELECT 1 FROM public.bookings b WHERE b.court_id = w.court_id AND b.date = w.date
                         AND b.status = 'active' AND b.start_time < w.end_time AND b.end_time > w.start_time)
    RETURNING w.*
  ), ins AS (
    INSERT INTO public.email_outbox (club_id, club_member_id, recipient_email, recipient_name, subject, body, url, cta_label, kind, ref_id)
    SELECT d.club_id, cm.id, trim(cm.email), cm.name,
      'Court slot now open: ' || COALESCE(c.name, 'Court') || ', ' || to_char(d.date, 'Dy FMDD Mon') || ' at ' || to_char(d.start_time, 'HH24:MI'),
      'The court slot you asked about is open again: ' || COALESCE(c.name, 'Court') || ' on '
        || to_char(d.date, 'FMDay FMDD FMMonth YYYY') || ' from ' || to_char(d.start_time, 'HH24:MI') || ' to ' || to_char(d.end_time, 'HH24:MI') || '. '
        || 'Everyone waiting for this slot is told at the same time and the first to book gets it, so book soon if you still want it. '
        || 'This is a once-off notice: you will not be told about this slot again unless you ask again on the booking screen.',
      '/bookings?day=' || d.date::text, 'Book this slot', 'slot_open', d.id
    FROM due d
    JOIN public.club_members cm ON cm.id = d.club_member_id AND cm.status = 'active' AND trim(COALESCE(cm.email, '')) LIKE '%@%'
    LEFT JOIN public.courts c ON c.id = d.court_id
    RETURNING 1
  ) SELECT count(*) INTO n FROM ins;
  RETURN n;
END; $$;
REVOKE ALL ON FUNCTION public._slot_watch_notify(integer, date, time, time) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.trg_slot_watch_on_booking_freed()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF OLD.status = 'active' AND (
       TG_OP = 'DELETE'
       OR NEW.status <> 'active'
       OR NEW.court_id IS DISTINCT FROM OLD.court_id OR NEW.date IS DISTINCT FROM OLD.date
       OR NEW.start_time IS DISTINCT FROM OLD.start_time OR NEW.end_time IS DISTINCT FROM OLD.end_time) THEN
    BEGIN
      PERFORM public._slot_watch_notify(OLD.court_id, OLD.date, OLD.start_time, OLD.end_time);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'slot watch notice failed: %', SQLERRM;
    END;
  END IF;
  RETURN NULL;
END; $$;

-- Deferred to the end of the transaction, so a booking that is replaced in the same step never counts as "opened".
CREATE CONSTRAINT TRIGGER trg_slot_watch_on_booking_freed
  AFTER UPDATE OR DELETE ON public.bookings
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.trg_slot_watch_on_booking_freed();