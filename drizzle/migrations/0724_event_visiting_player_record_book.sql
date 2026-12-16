-- Owner rule (Willem, 17 Dec 2026): an event organiser (e.g. Misfits) keeps a private
-- record of what visiting players paid him and what light-fee shares they used.
-- Record only: no member account, bank or ledger posting. Organiser-only.

ALTER TABLE public.club_event_light_guest_shares ADD COLUMN IF NOT EXISTS guest_member_id uuid;
UPDATE public.club_event_light_guest_shares s SET guest_member_id = g.guest_member_id
  FROM public.club_event_guests g WHERE g.id = s.guest_id AND s.guest_member_id IS NULL;
CREATE INDEX IF NOT EXISTS club_event_light_guest_shares_guest_member_idx ON public.club_event_light_guest_shares (guest_member_id);

CREATE OR REPLACE FUNCTION public._event_guest_share_set_member()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.guest_member_id IS NULL AND NEW.guest_id IS NOT NULL THEN
    SELECT g.guest_member_id INTO NEW.guest_member_id FROM public.club_event_guests g WHERE g.id = NEW.guest_id;
  END IF;
  RETURN NEW;
END $function$;
REVOKE EXECUTE ON FUNCTION public._event_guest_share_set_member() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS event_guest_share_set_member ON public.club_event_light_guest_shares;
CREATE TRIGGER event_guest_share_set_member BEFORE INSERT ON public.club_event_light_guest_shares
  FOR EACH ROW EXECUTE FUNCTION public._event_guest_share_set_member();

CREATE TABLE public.club_event_guest_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  organiser_user_id uuid NOT NULL,
  guest_member_id uuid NOT NULL REFERENCES public.club_members(id) ON DELETE CASCADE,
  guest_name text NOT NULL,
  home_club_name text NOT NULL DEFAULT '',
  amount numeric(12,2) NOT NULL CHECK (amount > 0 AND amount <= 100000),
  paid_on date NOT NULL DEFAULT CURRENT_DATE,
  method text NOT NULL DEFAULT 'cash' CHECK (method IN ('cash','eft','other')),
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX club_event_guest_payments_owner_idx ON public.club_event_guest_payments (organiser_user_id, club_id, guest_member_id);
CREATE INDEX club_event_guest_payments_guest_idx ON public.club_event_guest_payments (guest_member_id);
CREATE INDEX club_event_guest_payments_club_idx ON public.club_event_guest_payments (club_id);
-- Reached only through the organiser-only functions below.
GRANT ALL ON public.club_event_guest_payments TO service_role;
ALTER TABLE public.club_event_guest_payments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Organiser reads own visiting player payments" ON public.club_event_guest_payments
  FOR SELECT TO authenticated USING (organiser_user_id = (select auth.uid()));

CREATE OR REPLACE FUNCTION public.event_guest_ledger(_event_id uuid)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE ce public.club_events; v_players jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Please log in again'; END IF;
  SELECT * INTO ce FROM public.club_events WHERE id = _event_id;
  IF ce.id IS NULL OR ce.created_by <> auth.uid() THEN
    RETURN jsonb_build_object('organiser', false, 'players', '[]'::jsonb);
  END IF;
  WITH my_events AS (
    SELECT e.id, e.title FROM public.club_events e WHERE e.club_id = ce.club_id AND e.created_by = auth.uid()
  ), lines AS (
    SELECT s.guest_member_id AS gm, s.guest_name AS name, s.home_club_name AS club, 'share'::text AS kind, s.id,
           s.occurrence_date AS day, s.amount, me.title AS label, NULL::text AS method, NULL::text AS note, s.created_at
    FROM public.club_event_light_guest_shares s JOIN my_events me ON me.id = s.event_id
    WHERE s.guest_member_id IS NOT NULL
    UNION ALL
    SELECT p.guest_member_id, p.guest_name, p.home_club_name, 'payment', p.id, p.paid_on, p.amount, NULL, p.method, p.note, p.created_at
    FROM public.club_event_guest_payments p
    WHERE p.organiser_user_id = auth.uid() AND p.club_id = ce.club_id
  ), people AS (
    SELECT g.guest_member_id AS gm, g.guest_name AS name, g.home_club_name AS club
    FROM public.club_event_guests g WHERE g.event_id = ce.id
    UNION
    SELECT DISTINCT ON (l.gm) l.gm, l.name, l.club FROM lines l
    WHERE l.gm NOT IN (SELECT g.guest_member_id FROM public.club_event_guests g WHERE g.event_id = ce.id)
    ORDER BY 1
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'guest_member_id', p.gm, 'name', p.name, 'club_name', p.club,
      'on_event', EXISTS (SELECT 1 FROM public.club_event_guests g WHERE g.event_id = ce.id AND g.guest_member_id = p.gm),
      'lines', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', l.id, 'kind', l.kind, 'date', l.day, 'amount', l.amount,
                 'label', l.label, 'method', l.method, 'note', l.note) ORDER BY l.day, l.created_at)
               FROM lines l WHERE l.gm = p.gm), '[]'::jsonb)
    ) ORDER BY p.name), '[]'::jsonb)
  INTO v_players FROM people p;
  RETURN jsonb_build_object('organiser', true, 'players', v_players);
END $function$;

CREATE OR REPLACE FUNCTION public.event_guest_payment_add(_event_id uuid, _guest_member_id uuid, _amount numeric, _paid_on date DEFAULT NULL, _method text DEFAULT 'cash', _note text DEFAULT NULL)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE ce public.club_events; v_name text; v_club text; v_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Please log in again'; END IF;
  SELECT * INTO ce FROM public.club_events WHERE id = _event_id;
  IF ce.id IS NULL OR ce.created_by <> auth.uid() THEN RAISE EXCEPTION 'Only the event organiser can record a visiting player''s payment'; END IF;
  IF _amount IS NULL OR _amount <= 0 OR _amount > 100000 THEN RAISE EXCEPTION 'Enter an amount above zero'; END IF;
  IF COALESCE(_method, 'cash') NOT IN ('cash','eft','other') THEN RAISE EXCEPTION 'Unknown payment method'; END IF;
  IF COALESCE(_paid_on, CURRENT_DATE) > CURRENT_DATE + 1 THEN RAISE EXCEPTION 'The payment date cannot be in the future'; END IF;
  SELECT g.guest_name, g.home_club_name INTO v_name, v_club
  FROM public.club_event_guests g JOIN public.club_events e ON e.id = g.event_id
  WHERE g.guest_member_id = _guest_member_id AND e.club_id = ce.club_id AND e.created_by = auth.uid()
  ORDER BY (g.event_id = ce.id) DESC, g.created_at DESC LIMIT 1;
  IF v_name IS NULL THEN
    SELECT s.guest_name, s.home_club_name INTO v_name, v_club
    FROM public.club_event_light_guest_shares s JOIN public.club_events e ON e.id = s.event_id
    WHERE s.guest_member_id = _guest_member_id AND e.club_id = ce.club_id AND e.created_by = auth.uid()
    ORDER BY s.created_at DESC LIMIT 1;
  END IF;
  IF v_name IS NULL THEN RAISE EXCEPTION 'This player is not a visiting player on your events'; END IF;
  INSERT INTO public.club_event_guest_payments (club_id, organiser_user_id, guest_member_id, guest_name, home_club_name, amount, paid_on, method, note)
  VALUES (ce.club_id, auth.uid(), _guest_member_id, v_name, COALESCE(v_club, ''), round(_amount, 2), COALESCE(_paid_on, CURRENT_DATE), COALESCE(_method, 'cash'), NULLIF(left(btrim(COALESCE(_note, '')), 200), ''))
  RETURNING id INTO v_id;
  RETURN v_id;
END $function$;

CREATE OR REPLACE FUNCTION public.event_guest_payment_remove(_payment_id uuid)
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Please log in again'; END IF;
  DELETE FROM public.club_event_guest_payments WHERE id = _payment_id AND organiser_user_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment not found'; END IF;
  RETURN true;
END $function$;

REVOKE EXECUTE ON FUNCTION public.event_guest_ledger(uuid) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.event_guest_payment_add(uuid, uuid, numeric, date, text, text) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.event_guest_payment_remove(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.event_guest_ledger(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.event_guest_payment_add(uuid, uuid, numeric, date, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.event_guest_payment_remove(uuid) TO authenticated, service_role;