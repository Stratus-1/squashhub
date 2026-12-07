-- Free court lights for chosen members (club sponsored). Everything is OFF by default for every club.
-- Only applies where SquashHub switches the lights and charges a light fee.

ALTER TABLE public.clubs
  ADD COLUMN IF NOT EXISTS free_lights_office_bearers boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS free_lights_shared_mode text NOT NULL DEFAULT 'own_share';
DO $$ BEGIN
  ALTER TABLE public.clubs ADD CONSTRAINT clubs_free_lights_shared_mode_chk CHECK (free_lights_shared_mode IN ('own_share','whole_game'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER TABLE public.member_fee_categories ADD COLUMN IF NOT EXISTS free_court_lights boolean NOT NULL DEFAULT false;
-- NULL = follow the club rule (fee category / office bearer); true/false = an admin's choice for this member.
ALTER TABLE public.club_members ADD COLUMN IF NOT EXISTS free_lights_override boolean;

CREATE TABLE IF NOT EXISTS public.light_fee_sponsorships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id uuid NOT NULL,
  club_member_id uuid NOT NULL,
  session_id uuid NOT NULL,
  booking_id uuid,
  charge_txn_id uuid NOT NULL UNIQUE,
  offset_txn_id uuid,
  amount numeric NOT NULL,
  duration_minutes numeric,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS light_fee_sponsorships_club_created_idx ON public.light_fee_sponsorships (club_id, created_at);
CREATE INDEX IF NOT EXISTS light_fee_sponsorships_member_idx ON public.light_fee_sponsorships (club_member_id);
CREATE INDEX IF NOT EXISTS light_fee_sponsorships_session_idx ON public.light_fee_sponsorships (session_id);
GRANT SELECT ON public.light_fee_sponsorships TO authenticated;
GRANT ALL ON public.light_fee_sponsorships TO service_role;
ALTER TABLE public.light_fee_sponsorships ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Club admins and finance read free lights" ON public.light_fee_sponsorships;
CREATE POLICY "Club admins and finance read free lights" ON public.light_fee_sponsorships
  FOR SELECT TO authenticated
  USING (public.is_club_admin(auth.uid(), club_id) OR public.is_club_finance_writer(auth.uid(), club_id));

-- Does this member play with free lights right now? The one rule every other function uses.
CREATE OR REPLACE FUNCTION public.member_free_lights(_member uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT COALESCE((
    SELECT CASE
      WHEN NOT (COALESCE(c.lights_integration_enabled,false) AND COALESCE(c.light_fee_per_hour,0) > 0) THEN false
      WHEN m.free_lights_override IS NOT NULL THEN m.free_lights_override
      ELSE COALESCE(fc.free_court_lights,false)
        OR (c.free_lights_office_bearers AND EXISTS (
              SELECT 1 FROM public.club_offices o
               WHERE o.club_member_id = m.id AND o.club_id = m.club_id AND o.ended_at IS NULL))
    END
    FROM public.club_members m
    JOIN public.clubs c ON c.id = m.club_id
    LEFT JOIN public.member_fee_categories fc ON fc.id = m.fee_category_id AND fc.club_id = m.club_id
    WHERE m.id = _member), false)
$$;
REVOKE ALL ON FUNCTION public.member_free_lights(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.member_free_lights(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public._free_lights_can_edit(_club uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT auth.uid() IS NOT NULL AND (public.is_club_admin(auth.uid(), _club) OR public.has_role(auth.uid(), 'admin'::public.app_role))
$$;
REVOKE ALL ON FUNCTION public._free_lights_can_edit(uuid) FROM PUBLIC, anon, authenticated;

-- What the member screen shows: whether free lights apply, and why.
CREATE OR REPLACE FUNCTION public.free_lights_member_status(_member uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE m record; v_cat boolean; v_office boolean; v_applies boolean;
BEGIN
  SELECT cm.id, cm.club_id, cm.fee_category_id, cm.free_lights_override,
         c.free_lights_office_bearers, c.lights_integration_enabled, c.light_fee_per_hour
    INTO m FROM public.club_members cm JOIN public.clubs c ON c.id = cm.club_id WHERE cm.id = _member;
  IF NOT FOUND THEN RAISE EXCEPTION 'Member not found'; END IF;
  IF NOT (public._free_lights_can_edit(m.club_id) OR public.is_club_admin_or_permitted(auth.uid(), m.club_id, 'members.edit')) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  v_applies := COALESCE(m.lights_integration_enabled,false) AND COALESCE(m.light_fee_per_hour,0) > 0;
  SELECT COALESCE(fc.free_court_lights,false) INTO v_cat FROM public.member_fee_categories fc WHERE fc.id = m.fee_category_id AND fc.club_id = m.club_id;
  v_office := m.free_lights_office_bearers AND EXISTS (SELECT 1 FROM public.club_offices o WHERE o.club_member_id = m.id AND o.club_id = m.club_id AND o.ended_at IS NULL);
  RETURN jsonb_build_object(
    'applies', v_applies,
    'effective', public.member_free_lights(_member),
    'override', m.free_lights_override,
    'by_category', COALESCE(v_cat,false),
    'by_office', COALESCE(v_office,false),
    'can_edit', public._free_lights_can_edit(m.club_id));
END $$;
REVOKE ALL ON FUNCTION public.free_lights_member_status(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.free_lights_member_status(uuid) TO authenticated;

-- Admin choice for one member: true / false, or NULL to follow the club rule again.
CREATE OR REPLACE FUNCTION public.free_lights_set_member(_member uuid, _override boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_club uuid; v_old boolean;
BEGIN
  SELECT club_id, free_lights_override INTO v_club, v_old FROM public.club_members WHERE id = _member FOR UPDATE;
  IF v_club IS NULL THEN RAISE EXCEPTION 'Member not found'; END IF;
  IF NOT public._free_lights_can_edit(v_club) THEN RAISE EXCEPTION 'Only a club administrator can change free court lights' USING ERRCODE = '42501'; END IF;
  IF v_old IS NOT DISTINCT FROM _override THEN RETURN public.free_lights_member_status(_member); END IF;
  UPDATE public.club_members SET free_lights_override = _override WHERE id = _member;
  INSERT INTO public.audit_events (club_id, actor_user_id, entity_type, entity_id, action, before_data, after_data)
  VALUES (v_club, auth.uid(), 'club_member', _member, 'free_lights_member_changed',
          jsonb_build_object('override', v_old), jsonb_build_object('override', _override));
  RETURN public.free_lights_member_status(_member);
END $$;
REVOKE ALL ON FUNCTION public.free_lights_set_member(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.free_lights_set_member(uuid, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.free_lights_set_category(_category uuid, _free boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_club uuid; v_old boolean;
BEGIN
  SELECT club_id, free_court_lights INTO v_club, v_old FROM public.member_fee_categories WHERE id = _category FOR UPDATE;
  IF v_club IS NULL THEN RAISE EXCEPTION 'Fee category not found'; END IF;
  IF NOT public._free_lights_can_edit(v_club) THEN RAISE EXCEPTION 'Only a club administrator can change free court lights' USING ERRCODE = '42501'; END IF;
  IF v_old IS NOT DISTINCT FROM COALESCE(_free,false) THEN RETURN v_old; END IF;
  UPDATE public.member_fee_categories SET free_court_lights = COALESCE(_free,false) WHERE id = _category;
  INSERT INTO public.audit_events (club_id, actor_user_id, entity_type, entity_id, action, before_data, after_data)
  VALUES (v_club, auth.uid(), 'member_fee_category', _category, 'free_lights_category_changed',
          jsonb_build_object('free_court_lights', v_old), jsonb_build_object('free_court_lights', COALESCE(_free,false)));
  RETURN COALESCE(_free,false);
END $$;
REVOKE ALL ON FUNCTION public.free_lights_set_category(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.free_lights_set_category(uuid, boolean) TO authenticated;

-- Club choices: office bearers free, and what happens when a free member shares a game.
CREATE OR REPLACE FUNCTION public.free_lights_set_club(_club uuid, _office_bearers boolean, _shared_mode text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE o record;
BEGIN
  SELECT free_lights_office_bearers AS ob, free_lights_shared_mode AS sm INTO o FROM public.clubs WHERE id = _club FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Club not found'; END IF;
  IF NOT public._free_lights_can_edit(_club) THEN RAISE EXCEPTION 'Only a club administrator can change free court lights' USING ERRCODE = '42501'; END IF;
  IF _shared_mode IS NOT NULL AND _shared_mode NOT IN ('own_share','whole_game') THEN RAISE EXCEPTION 'Unknown shared game choice'; END IF;
  UPDATE public.clubs SET free_lights_office_bearers = COALESCE(_office_bearers, o.ob), free_lights_shared_mode = COALESCE(_shared_mode, o.sm) WHERE id = _club;
  IF COALESCE(_office_bearers, o.ob) IS DISTINCT FROM o.ob OR COALESCE(_shared_mode, o.sm) IS DISTINCT FROM o.sm THEN
    INSERT INTO public.audit_events (club_id, actor_user_id, entity_type, entity_id, action, before_data, after_data)
    VALUES (_club, auth.uid(), 'club', _club, 'free_lights_settings_changed',
            jsonb_build_object('office_bearers', o.ob, 'shared_mode', o.sm),
            jsonb_build_object('office_bearers', COALESCE(_office_bearers, o.ob), 'shared_mode', COALESCE(_shared_mode, o.sm)));
  END IF;
  RETURN jsonb_build_object('office_bearers', COALESCE(_office_bearers, o.ob), 'shared_mode', COALESCE(_shared_mode, o.sm));
END $$;
REVOKE ALL ON FUNCTION public.free_lights_set_club(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.free_lights_set_club(uuid, boolean, text) TO authenticated;

-- Called by the lights function right after it charged the normal light fee for a finished session.
-- Each charge the club carries gets one matching account credit and a club expense entry, never twice.
CREATE OR REPLACE FUNCTION public.free_lights_sponsor(_session uuid, _charge_ids uuid[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE s record; b record; t record; v_mode text; v_any boolean := false; v_own boolean; v_id uuid; v_off uuid; v_ref uuid;
        v_desc text; v_reason text; v_count int := 0; v_total numeric := 0;
BEGIN
  SELECT id, club_id, booking_id, duration_minutes INTO s FROM public.light_sessions WHERE id = _session;
  IF NOT FOUND OR _charge_ids IS NULL OR cardinality(_charge_ids) = 0 THEN RETURN jsonb_build_object('sponsored', 0, 'amount', 0); END IF;
  SELECT free_lights_shared_mode INTO v_mode FROM public.clubs WHERE id = s.club_id;
  SELECT club_member_id, opponent_member_id INTO b FROM public.bookings WHERE id = s.booking_id;
  IF FOUND AND v_mode = 'whole_game' THEN
    v_any := public.member_free_lights(b.club_member_id) OR public.member_free_lights(b.opponent_member_id);
  END IF;
  FOR t IN
    SELECT * FROM public.member_credit_transactions
     WHERE id = ANY(_charge_ids) AND club_id = s.club_id AND club_member_id IS NOT NULL
       AND type = 'credit' AND method = 'system' AND status = 'confirmed' AND amount > 0
       AND reference = s.booking_id::text
     ORDER BY created_at, id
  LOOP
    v_own := public.member_free_lights(t.club_member_id);
    IF NOT (v_own OR v_any) THEN CONTINUE; END IF;
    v_reason := CASE WHEN v_own THEN 'member' ELSE 'shared_game' END;
    v_id := NULL;
    INSERT INTO public.light_fee_sponsorships (club_id, club_member_id, session_id, booking_id, charge_txn_id, amount, duration_minutes, reason)
    VALUES (s.club_id, t.club_member_id, s.id, s.booking_id, t.id, t.amount, s.duration_minutes, v_reason)
    ON CONFLICT (charge_txn_id) DO NOTHING RETURNING id INTO v_id;
    IF v_id IS NULL THEN CONTINUE; END IF;
    v_desc := 'Free court lights – paid by the club (' || t.description || ')';
    INSERT INTO public.member_credit_transactions (club_id, club_member_id, amount, type, method, status, confirmed_at, description, reference)
    VALUES (s.club_id, t.club_member_id, t.amount, 'debit', 'system', 'confirmed', now(), v_desc, t.reference)
    RETURNING id INTO v_off;
    v_ref := gen_random_uuid();
    INSERT INTO public.club_journal_entries (club_id, club_member_id, account, debit, credit, description, journal_ref, transaction_id, created_at) VALUES
      (s.club_id, t.club_member_id, 'free_court_lights'::public.gl_account, t.amount, 0, v_desc, v_ref, v_off, now()),
      (s.club_id, t.club_member_id, 'debtors'::public.gl_account, 0, t.amount, v_desc, v_ref, v_off, now());
    UPDATE public.light_fee_sponsorships SET offset_txn_id = v_off WHERE id = v_id;
    v_count := v_count + 1; v_total := v_total + t.amount;
  END LOOP;
  RETURN jsonb_build_object('sponsored', v_count, 'amount', v_total);
END $$;
REVOKE ALL ON FUNCTION public.free_lights_sponsor(uuid, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.free_lights_sponsor(uuid, uuid[]) TO service_role;

-- How often each member played with free lights, for the committee.
CREATE OR REPLACE FUNCTION public.free_lights_usage(_club uuid, _from date, _to date)
RETURNS TABLE (club_member_id uuid, member_name text, sessions bigint, minutes numeric, amount numeric)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT (public._free_lights_can_edit(_club) OR public.is_club_finance_writer(auth.uid(), _club)) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT f.club_member_id, m.name, count(DISTINCT f.session_id), COALESCE(sum(f.duration_minutes),0), COALESCE(sum(f.amount),0)
    FROM public.light_fee_sponsorships f JOIN public.club_members m ON m.id = f.club_member_id
   WHERE f.club_id = _club
     AND (f.created_at AT TIME ZONE 'Africa/Johannesburg')::date BETWEEN COALESCE(_from, '2000-01-01') AND COALESCE(_to, '2999-12-31')
   GROUP BY f.club_member_id, m.name ORDER BY sum(f.amount) DESC, m.name;
END $$;
REVOKE ALL ON FUNCTION public.free_lights_usage(uuid, date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.free_lights_usage(uuid, date, date) TO authenticated;