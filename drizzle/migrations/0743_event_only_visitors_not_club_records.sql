-- Visitors an organiser types in for an event are on the event only: no club member or club visitor record, no member number.
ALTER TABLE public.club_event_guests DROP CONSTRAINT IF EXISTS club_event_guests_guest_member_id_fkey;
-- The chosen payer may be another event-only visitor; attendance submission re-checks the payer every time.
ALTER TABLE public.club_event_guests DROP CONSTRAINT IF EXISTS club_event_guests_paid_by_member_id_fkey;
ALTER TABLE public.club_event_guest_payments DROP CONSTRAINT IF EXISTS club_event_guest_payments_guest_member_id_fkey;
ALTER TABLE public.club_event_guest_pay_links DROP CONSTRAINT IF EXISTS club_event_guest_pay_links_guest_member_id_fkey;
ALTER TABLE public.club_event_guest_contacts DROP CONSTRAINT IF EXISTS club_event_guest_contacts_guest_member_id_fkey;
ALTER TABLE public.club_event_guest_contacts ADD COLUMN name text;
ALTER TABLE public.club_event_guest_contacts ALTER COLUMN guest_member_id SET DEFAULT gen_random_uuid();
COMMENT ON TABLE public.club_event_guest_contacts IS 'Event-only visitors typed in by an organiser. guest_member_id is this visitor''s own key (not a club_members id) and is what club_event_guests, the record book and pay links carry for him.';
COMMENT ON COLUMN public.club_event_guests.guest_member_id IS 'A club_members id for a player from another club, or a club_event_guest_contacts key for an event-only visitor.';

-- Removing a club member still clears his visiting-player rows, as the old foreign keys did.
CREATE OR REPLACE FUNCTION public._event_guest_member_deleted() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  DELETE FROM public.club_event_guests WHERE guest_member_id = OLD.id;
  DELETE FROM public.club_event_guest_payments WHERE guest_member_id = OLD.id;
  DELETE FROM public.club_event_guest_pay_links WHERE guest_member_id = OLD.id;
  RETURN OLD;
END $function$;
DROP TRIGGER IF EXISTS event_guest_member_deleted ON public.club_members;
CREATE TRIGGER event_guest_member_deleted AFTER DELETE ON public.club_members
  FOR EACH ROW EXECUTE FUNCTION public._event_guest_member_deleted();

CREATE OR REPLACE FUNCTION public.event_guest_add_new(_event_id uuid, _name text, _phone text, _email text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE ce public.club_events; v_name text; v_email text; v_phone text; v_key uuid; v_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Please log in again'; END IF;
  SELECT * INTO ce FROM public.club_events WHERE id = _event_id;
  IF ce.id IS NULL THEN RAISE EXCEPTION 'Event not found'; END IF;
  IF NOT public._event_guest_can_manage(_event_id) THEN
    RAISE EXCEPTION 'Only the organiser or a club admin can add visitors to this event';
  END IF;
  v_name := regexp_replace(btrim(COALESCE(_name, '')), '\s+', ' ', 'g');
  IF char_length(v_name) < 2 OR char_length(v_name) > 80 THEN RAISE EXCEPTION 'Please give the visitor''s name'; END IF;
  v_email := lower(btrim(COALESCE(_email, '')));
  IF v_email <> '' AND (char_length(v_email) > 254 OR v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') THEN
    RAISE EXCEPTION 'That email address does not look right';
  END IF;
  v_phone := regexp_replace(COALESCE(_phone, ''), '[^0-9+]', '', 'g');
  IF v_phone <> '' AND v_phone !~ '^\+?[0-9]{7,15}$' THEN RAISE EXCEPTION 'That cell number does not look right'; END IF;
  IF v_email = '' AND v_phone = '' THEN RAISE EXCEPTION 'Please give a cell number or an email address'; END IF;

  -- The same person typed in before at this club is reused, so his balance stays in one place.
  SELECT c.guest_member_id INTO v_key FROM public.club_event_guest_contacts c
  WHERE c.club_id = ce.club_id AND lower(btrim(COALESCE(c.name, ''))) = lower(v_name)
    AND ((v_email <> '' AND c.email = v_email) OR (v_phone <> '' AND c.phone = v_phone))
  ORDER BY c.created_at LIMIT 1;

  IF v_key IS NULL THEN
    -- Event-only visitor: deliberately no club member or club visitor record and no member number.
    INSERT INTO public.club_event_guest_contacts (club_id, name, phone, email, added_by)
    VALUES (ce.club_id, v_name, NULLIF(v_phone, ''), NULLIF(v_email, ''), auth.uid())
    RETURNING guest_member_id INTO v_key;
  ELSE
    UPDATE public.club_event_guest_contacts
       SET phone = COALESCE(NULLIF(v_phone, ''), phone), email = COALESCE(NULLIF(v_email, ''), email)
     WHERE guest_member_id = v_key;
  END IF;

  INSERT INTO public.club_event_guests (club_id, event_id, guest_member_id, guest_name, home_club_name, added_by)
  VALUES (ce.club_id, ce.id, v_key, v_name, 'Visitor', auth.uid())
  ON CONFLICT (event_id, guest_member_id) DO UPDATE SET guest_name = EXCLUDED.guest_name
  RETURNING id INTO v_id;

  INSERT INTO public.audit_events (club_id, actor_user_id, entity_type, entity_id, action, reason, before_data, after_data)
  VALUES (ce.club_id, auth.uid(), 'club_event', ce.id, 'event_visitor_added',
          'Organiser added a visitor who is not on SquashHub', '{}'::jsonb,
          jsonb_build_object('visitor_key', v_key, 'name', v_name));
  RETURN jsonb_build_object('guest_id', v_id, 'member_id', v_key, 'name', v_name, 'club_name', 'Visitor');
END $function$;

CREATE OR REPLACE FUNCTION public.event_guest_set_payer(_guest_id uuid, _member_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE g public.club_event_guests; pm public.club_members; v_name text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Please log in again'; END IF;
  SELECT * INTO g FROM public.club_event_guests WHERE id = _guest_id;
  IF g.id IS NULL THEN RAISE EXCEPTION 'Visiting player not found'; END IF;
  IF NOT public._event_guest_can_manage(g.event_id) THEN
    RAISE EXCEPTION 'Only the organiser or a club admin can choose who pays for a visiting player';
  END IF;
  IF _member_id IS NULL THEN
    UPDATE public.club_event_guests SET paid_by_member_id = NULL, paid_by_name = NULL WHERE id = g.id;
    RETURN jsonb_build_object('paid_by_member_id', NULL, 'paid_by_name', NULL);
  END IF;
  IF _member_id = g.guest_member_id THEN RAISE EXCEPTION 'Choose one of the players invited to this event'; END IF;
  -- Another visiting player on this event, or an active member of the host club.
  SELECT o.guest_name INTO v_name FROM public.club_event_guests o WHERE o.event_id = g.event_id AND o.guest_member_id = _member_id;
  IF v_name IS NULL THEN
    SELECT * INTO pm FROM public.club_members WHERE id = _member_id;
    IF pm.id IS NULL OR pm.status::text <> 'active' OR pm.club_id <> g.club_id THEN
      RAISE EXCEPTION 'Choose one of the players invited to this event';
    END IF;
    v_name := pm.name;
  END IF;
  UPDATE public.club_event_guests SET paid_by_member_id = _member_id, paid_by_name = v_name WHERE id = g.id;
  RETURN jsonb_build_object('paid_by_member_id', _member_id, 'paid_by_name', v_name);
END $function$;

-- Member numbers: back to the rule as it was; event-only visitors no longer pass through here.
CREATE OR REPLACE FUNCTION public.assign_club_member_number()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _next text;
BEGIN
  IF NEW.club_member_number IS NOT NULL AND NEW.club_member_number <> '' THEN
    RETURN NEW;
  END IF;

  -- Clubs on their own plain numeric series keep an empty prefix.
  UPDATE public.clubs
  SET member_number_prefix = public.default_member_number_prefix(name, subdomain)
  WHERE id = NEW.club_id AND COALESCE(member_number_prefix, '') = ''
    AND NOT member_number_plain;

  _next := public.get_next_member_number(NEW.club_id);
  IF _next IS NOT NULL AND _next <> '' THEN
    NEW.club_member_number := _next;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.event_lights_settle(_instance_id uuid, _attended uuid[], _attended_guests uuid[] DEFAULT '{}'::uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  i public.club_event_instances; ce public.club_events;
  v_total numeric; v_active int; v_cents bigint; v_n int; v_base bigint; v_rem bigint;
  v_attended uuid[]; v_guests uuid[]; v_visitors uuid[] := '{}'; v_payers uuid[]; v_org uuid; v_org_user uuid; v_org_paid boolean := false;
  v_settlement uuid; v_guest_cents bigint := 0; v_amt bigint; r record; v_creator_shares boolean;
  v_pm public.club_members; v_mode text; v_member_payers uuid[] := '{}'; v_payer_label text; v_payer_id uuid; v_payer_name text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Please log in again'; END IF;
  SELECT * INTO i FROM public.club_event_instances WHERE id = _instance_id FOR UPDATE;
  IF i.id IS NULL THEN RAISE EXCEPTION 'Event day not found'; END IF;
  SELECT * INTO ce FROM public.club_events WHERE id = i.event_id;
  IF NOT (ce.created_by = auth.uid() OR public.is_club_admin(auth.uid(), ce.club_id) OR public.is_platform_admin(auth.uid())) THEN
    RAISE EXCEPTION 'Only the organiser or a club admin can confirm attendance';
  END IF;
  IF NOT public.chairman_financial_write_allowed(ce.club_id) THEN
    RAISE EXCEPTION 'The Chairman cannot post charges. Ask the Treasurer or another admin to submit the attendance.';
  END IF;
  IF ce.light_fee_split IS DISTINCT FROM 'attendees' THEN
    RAISE EXCEPTION 'This event does not share its light fees among the players';
  END IF;
  IF i.instance_date < DATE '2026-12-11' THEN RAISE EXCEPTION 'This event day is too old to share light fees for'; END IF;
  IF EXISTS (SELECT 1 FROM public.club_event_light_settlements st WHERE st.instance_id = i.id) THEN
    RAISE EXCEPTION 'The attendance for this event day was already submitted';
  END IF;
  IF ((i.instance_date + ce.end_time) AT TIME ZONE 'Africa/Johannesburg') > now() THEN
    RAISE EXCEPTION 'This event has not ended yet';
  END IF;
  SELECT COALESCE(SUM(s.fee_charged) FILTER (WHERE s.status = 'completed'), 0), COUNT(*) FILTER (WHERE s.status = 'active')
    INTO v_total, v_active FROM public._event_instance_light_sessions(i.id) s;
  IF v_active > 0 THEN RAISE EXCEPTION 'The court lights for this event are still on. Try again once they are off.'; END IF;

  v_creator_shares := COALESCE(ce.creator_shares_light_fees, true);

  SELECT COALESCE(array_agg(DISTINCT a), '{}') INTO v_attended FROM unnest(COALESCE(_attended, '{}'::uuid[])) a;
  IF EXISTS (
    SELECT 1 FROM unnest(v_attended) a
    WHERE NOT EXISTS (SELECT 1 FROM public._event_instance_invitees(i.id) v
                      JOIN public.club_members m ON m.id = v.club_member_id AND m.club_id = ce.club_id
                      WHERE v.club_member_id = a)
  ) THEN
    RAISE EXCEPTION 'Only players invited to this event can be ticked';
  END IF;

  SELECT COALESCE(array_agg(DISTINCT a), '{}') INTO v_guests FROM unnest(COALESCE(_attended_guests, '{}'::uuid[])) a;
  IF EXISTS (
    SELECT 1 FROM unnest(v_guests) a
    WHERE NOT EXISTS (SELECT 1 FROM public.club_event_guests g WHERE g.id = a AND g.event_id = ce.id)
  ) THEN
    RAISE EXCEPTION 'Only visiting players added to this event can be ticked';
  END IF;

  v_org := COALESCE(ce.booked_by_member_id,
    (SELECT m.id FROM public.club_members m WHERE m.club_id = ce.club_id AND m.user_id = ce.created_by AND m.status::text = 'active' ORDER BY m.joined_at LIMIT 1));
  SELECT m.user_id INTO v_org_user FROM public.club_members m WHERE m.id = v_org;

  IF NOT v_creator_shares AND v_org IS NOT NULL AND v_org = ANY (v_attended) THEN
    RAISE EXCEPTION 'The event creator does not share in this event''s light fees and cannot be ticked';
  END IF;

  SELECT COALESCE(array_agg(m.id), '{}') INTO v_visitors
  FROM public.club_members m WHERE m.id = ANY (v_attended) AND m.role::text = 'visitor' AND m.id IS DISTINCT FROM v_org;

  v_payers := ARRAY(SELECT a FROM unnest(v_attended) a WHERE NOT (a = ANY (v_visitors)));
  IF cardinality(v_attended) = 0 AND cardinality(v_guests) = 0 THEN
    IF NOT v_creator_shares THEN
      RAISE EXCEPTION 'Tick at least one player. The event creator does not share in this event''s light fees.';
    END IF;
    IF v_org IS NULL THEN
      RAISE EXCEPTION 'Nobody is ticked and the organiser has no member account at this club. Tick at least one player.';
    END IF;
    v_payers := ARRAY[v_org];
    v_attended := ARRAY[v_org];
    v_org_paid := true;
  END IF;
  IF (cardinality(v_guests) > 0 OR cardinality(v_visitors) > 0) AND v_org IS NULL THEN
    RAISE EXCEPTION 'The organiser has no member account at this club to carry the visiting players'' light fees. Untick the visiting players or ask a club admin.';
  END IF;

  v_cents := round(v_total * 100);
  v_n := cardinality(v_attended) + cardinality(v_guests);
  v_base := v_cents / v_n;
  v_rem := v_cents % v_n;

  UPDATE public.club_event_instances SET light_fee_total = v_total WHERE id = i.id;
  INSERT INTO public.club_event_light_settlements
    (club_id, event_id, instance_id, occurrence_date, total, attended_member_ids, payer_member_ids, organiser_paid, settled_by)
  VALUES (ce.club_id, ce.id, i.id, i.instance_date, v_total,
          CASE WHEN v_org_paid THEN '{}'::uuid[] ELSE v_attended END,
          CASE WHEN (cardinality(v_guests) > 0 OR cardinality(v_visitors) > 0) AND NOT (v_org = ANY (v_payers)) THEN v_payers || v_org ELSE v_payers END,
          v_org_paid, auth.uid())
  RETURNING id INTO v_settlement;

  IF v_cents > 0 THEN
    FOR r IN
      SELECT x.*, row_number() OVER (ORDER BY CASE WHEN x.kind = 0 THEN 0 ELSE 1 END, x.kind, x.name, x.id) AS rn FROM (
        SELECT CASE WHEN m.id = ANY (v_visitors) THEN 2 ELSE 0 END AS kind, m.id, m.name, m.user_id,
               CASE WHEN m.id = ANY (v_visitors) THEN COALESCE(NULLIF(btrim(m.home_club_name), ''), 'Visitor') END AS club_name,
               m.id AS guest_member_id, NULL::uuid AS paid_by
          FROM public.club_members m WHERE m.id = ANY (v_attended)
        UNION ALL
        SELECT 1, g.id, g.guest_name, NULL::uuid, g.home_club_name, g.guest_member_id, g.paid_by_member_id
          FROM public.club_event_guests g WHERE g.id = ANY (v_guests)
      ) x
    LOOP
      v_amt := v_base + CASE WHEN r.rn <= v_rem THEN 1 ELSE 0 END;
      v_mode := 'organiser'; v_pm := NULL; v_payer_id := NULL; v_payer_name := NULL; v_payer_label := NULL;
      IF r.kind = 1 AND r.paid_by IS NOT NULL AND r.paid_by IS DISTINCT FROM v_org THEN
        -- The chosen payer must still be on this event: another visiting player, or an invited club member.
        SELECT g2.guest_member_id, g2.guest_name, g2.home_club_name INTO v_payer_id, v_payer_name, v_payer_label
        FROM public.club_event_guests g2 WHERE g2.event_id = ce.id AND g2.guest_member_id = r.paid_by AND g2.id <> r.id LIMIT 1;
        IF v_payer_id IS NOT NULL THEN
          v_mode := 'visiting';
        ELSE
          SELECT pm.* INTO v_pm FROM public.club_members pm
          WHERE pm.id = r.paid_by AND pm.status::text = 'active' AND pm.club_id = ce.club_id
            AND EXISTS (SELECT 1 FROM public._event_instance_invitees(i.id) v WHERE v.club_member_id = pm.id);
          IF v_pm.id IS NOT NULL AND v_pm.role::text <> 'visitor' THEN
            v_mode := 'member';
          ELSIF v_pm.id IS NOT NULL THEN
            v_mode := 'visiting'; v_payer_id := v_pm.id; v_payer_name := v_pm.name;
            v_payer_label := COALESCE(NULLIF(btrim(v_pm.home_club_name), ''), 'Visitor');
          END IF;
        END IF;
      END IF;
      IF v_mode = 'member' THEN
        INSERT INTO public.member_credit_transactions
          (user_id, club_id, club_member_id, amount, type, method, status, confirmed_at, description, reference)
        VALUES
          (v_pm.user_id, ce.club_id, v_pm.id, v_amt / 100.0, 'credit', 'system', 'confirmed', now(),
           'Court lights – ' || ce.title || ' (' || to_char(i.instance_date, 'DD Mon YYYY') || ') – for your guest ' || r.name,
           'event-lights:' || i.id::text);
        v_member_payers := v_member_payers || v_pm.id;
      ELSIF v_mode = 'visiting' THEN
        v_guest_cents := v_guest_cents + v_amt;
        INSERT INTO public.member_credit_transactions
          (user_id, club_id, club_member_id, amount, type, method, status, confirmed_at, description, reference)
        VALUES
          (v_org_user, ce.club_id, v_org, v_amt / 100.0, 'credit', 'system', 'confirmed', now(),
           'Court lights – ' || ce.title || ' (' || to_char(i.instance_date, 'DD Mon YYYY') || ') – for '
              || r.name || ' (' || r.club_name || '), on the balance of ' || v_payer_name,
           'event-lights:' || i.id::text);
        INSERT INTO public.club_event_light_guest_shares
          (club_id, event_id, instance_id, settlement_id, guest_id, guest_member_id, guest_name, home_club_name, for_guest_name, occurrence_date, amount, charged_to_member_id)
        VALUES (ce.club_id, ce.id, i.id, v_settlement, r.id, v_payer_id, v_payer_name, v_payer_label, r.name, i.instance_date, v_amt / 100.0, v_org);
      ELSIF r.kind = 0 THEN
        INSERT INTO public.member_credit_transactions
          (user_id, club_id, club_member_id, amount, type, method, status, confirmed_at, description, reference)
        VALUES
          (r.user_id, ce.club_id, r.id, v_amt / 100.0, 'credit', 'system', 'confirmed', now(),
           'Court lights – ' || ce.title || ' (' || to_char(i.instance_date, 'DD Mon YYYY') || ')'
             || CASE WHEN v_org_paid THEN ' – organiser' ELSE ' – shared by ' || v_n END,
           'event-lights:' || i.id::text);
      ELSE
        v_guest_cents := v_guest_cents + v_amt;
        INSERT INTO public.member_credit_transactions
          (user_id, club_id, club_member_id, amount, type, method, status, confirmed_at, description, reference)
        VALUES
          (v_org_user, ce.club_id, v_org, v_amt / 100.0, 'credit', 'system', 'confirmed', now(),
           'Court lights – ' || ce.title || ' (' || to_char(i.instance_date, 'DD Mon YYYY') || ') – for '
              || r.name || ' (' || CASE WHEN r.kind = 2 THEN 'visitor' ELSE r.club_name END || ')',
           'event-lights:' || i.id::text);
        INSERT INTO public.club_event_light_guest_shares
          (club_id, event_id, instance_id, settlement_id, guest_id, guest_member_id, guest_name, home_club_name, occurrence_date, amount, charged_to_member_id)
        VALUES (ce.club_id, ce.id, i.id, v_settlement, CASE WHEN r.kind = 1 THEN r.id END, r.guest_member_id, r.name, r.club_name, i.instance_date, v_amt / 100.0, v_org);
      END IF;
    END LOOP;
    IF cardinality(v_member_payers) > 0 THEN
      UPDATE public.club_event_light_settlements st
         SET payer_member_ids = st.payer_member_ids || ARRAY(SELECT DISTINCT x FROM unnest(v_member_payers) x WHERE NOT (x = ANY (st.payer_member_ids)))
       WHERE st.id = v_settlement;
    END IF;
  END IF;

  INSERT INTO public.audit_events (club_id, actor_user_id, entity_type, entity_id, action, reason, before_data, after_data)
  VALUES (ce.club_id, auth.uid(), 'club_event_instance', i.id, 'event_light_fees_settled',
          'Organiser confirmed final attendance', '{}'::jsonb,
          jsonb_build_object('total', v_total, 'payers', v_n, 'organiser_paid', v_org_paid, 'creator_shares', v_creator_shares,
                             'visiting_players', cardinality(v_guests) + cardinality(v_visitors), 'visiting_total', v_guest_cents / 100.0));
  RETURN jsonb_build_object('ok', true, 'total', v_total, 'payers', v_n, 'organiser_paid', v_org_paid,
                            'visiting_players', cardinality(v_guests) + cardinality(v_visitors), 'visiting_total', v_guest_cents / 100.0);
END $function$;

CREATE OR REPLACE FUNCTION public.issue_event_guest_invitation_link(p_guest_id uuid, p_instance_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE g public.club_event_guests%ROWTYPE; e public.club_events%ROWTYPE; i public.club_event_instances%ROWTYPE;
  c public.clubs%ROWTYPE; v_email text; v_link_member uuid; t text; expiry timestamptz; s text;
BEGIN
  SELECT * INTO g FROM public.club_event_guests WHERE id = p_guest_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invitation unavailable'; END IF;
  SELECT * INTO e FROM public.club_events WHERE id = g.event_id AND club_id = g.club_id AND status = 'active';
  IF NOT FOUND THEN RAISE EXCEPTION 'Invitation unavailable'; END IF;
  SELECT * INTO i FROM public.club_event_instances WHERE id = p_instance_id AND event_id = e.id AND status = 'scheduled';
  IF NOT FOUND THEN RAISE EXCEPTION 'Invitation unavailable'; END IF;
  expiry := (i.instance_date + e.start_time) AT TIME ZONE 'Africa/Johannesburg';
  IF expiry <= now() THEN RAISE EXCEPTION 'Invitation closed'; END IF;
  SELECT NULLIF(btrim(m.email), '') INTO v_email FROM public.club_members m
   WHERE m.id = g.guest_member_id AND m.status::text = 'active';
  IF v_email IS NULL THEN
    SELECT NULLIF(btrim(c.email), '') INTO v_email FROM public.club_event_guest_contacts c WHERE c.guest_member_id = g.guest_member_id;
  END IF;
  IF v_email IS NULL THEN RETURN jsonb_build_object('state', 'no_email'); END IF;
  INSERT INTO public.club_event_guest_rsvps (guest_id, instance_id, invited_at) VALUES (g.id, i.id, now())
    ON CONFLICT (guest_id, instance_id) DO UPDATE SET invited_at = now()
    RETURNING status INTO s;
  -- A visitor who is on the event only has no club record; his link is held under the organiser's record. The reply itself is kept by guest.
  SELECT COALESCE(
    (SELECT m.id FROM public.club_members m WHERE m.id = g.guest_member_id),
    e.booked_by_member_id,
    (SELECT m.id FROM public.club_members m WHERE m.club_id = e.club_id AND m.user_id = e.created_by AND m.status::text = 'active' ORDER BY m.joined_at LIMIT 1))
    INTO v_link_member;
  IF v_link_member IS NULL THEN RAISE EXCEPTION 'Invitation unavailable'; END IF;
  SELECT * INTO c FROM public.clubs WHERE id = e.club_id;
  t := encode(sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text, 'UTF8')), 'hex');
  INSERT INTO public.event_invitation_links (token_hash, club_id, event_id, instance_id, club_member_id, guest_id, expires_at)
    VALUES (encode(sha256(convert_to(t, 'UTF8')), 'hex'), e.club_id, e.id, i.id, v_link_member, g.id, expiry);
  RETURN jsonb_build_object('state', 'ok', 'token', t, 'subdomain', c.subdomain, 'email', v_email, 'name', g.guest_name,
    'title', e.title, 'instance_date', i.instance_date, 'start_time', e.start_time, 'club_name', c.name, 'club_id', c.id, 'status', s);
END $function$;

