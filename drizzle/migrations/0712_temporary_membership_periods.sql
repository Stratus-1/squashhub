-- ===== Columns =====
ALTER TABLE public.member_fee_categories ADD COLUMN IF NOT EXISTS temporary_period_kind text;
ALTER TABLE public.member_fee_categories ADD CONSTRAINT member_fee_categories_temporary_kind_chk
  CHECK (temporary_period_kind IS NULL OR temporary_period_kind IN ('day','three_day','month'));
ALTER TABLE public.member_fee_categories ADD CONSTRAINT member_fee_categories_one_period_kind_chk
  CHECK (temporary_period_kind IS NULL OR visitor_pass_kind IS NULL);
CREATE UNIQUE INDEX IF NOT EXISTS member_fee_categories_temporary_kind_uniq
  ON public.member_fee_categories (club_id, temporary_period_kind) WHERE temporary_period_kind IS NOT NULL;
COMMENT ON COLUMN public.member_fee_categories.temporary_period_kind IS 'Temporary membership type (day / three_day / month); the price is annual_fee. Separate from visitor_pass_kind.';

ALTER TABLE public.club_visitor_passes ADD COLUMN IF NOT EXISTS audience text NOT NULL DEFAULT 'visitor';
ALTER TABLE public.club_visitor_passes ADD COLUMN IF NOT EXISTS requested_start_date date;
ALTER TABLE public.club_visitor_passes ADD CONSTRAINT club_visitor_passes_audience_check CHECK (audience IN ('visitor','temporary'));
COMMENT ON COLUMN public.club_visitor_passes.audience IS 'visitor = visitor pass (pay, then approval where the club requires it); temporary = temporary membership period (approval, then pay).';
COMMENT ON COLUMN public.club_visitor_passes.requested_start_date IS 'Chosen first day (club time). NULL = legacy pass that runs in hours from activation.';

-- ===== Temporary types: off and at 0 for every club =====
INSERT INTO public.member_fee_categories (club_id, name, annual_fee, active, temporary_period_kind, description, pro_rate, billing_period, sort_order)
SELECT c.id, v.label, 0, false, v.kind, 'Temporary membership — chosen on the application, approved by the club, then paid', false, 'annual', 890 + v.ord
FROM public.clubs c
CROSS JOIN (VALUES ('day','Temporary membership – 1 day',1),('three_day','Temporary membership – 3 days',2),('month','Temporary membership – 1 month',3)) AS v(kind,label,ord)
WHERE COALESCE(c.tenant_type,'club') = 'club'
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.seed_visitor_pass_fee_categories()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.member_fee_categories (club_id, name, annual_fee, active, visitor_pass_kind, description, pro_rate, billing_period, sort_order)
  SELECT NEW.id, v.label, 0, false, v.kind, 'Visitor pass — sold at visitor registration', false, 'annual', 900 + v.ord
  FROM (VALUES ('day','Visitor Day Pass',1),('three_day','Visitor 3-Day Pass',2),('month','Visitor Monthly Pass',3)) AS v(kind,label,ord)
  ON CONFLICT DO NOTHING;
  IF COALESCE(NEW.tenant_type,'club') = 'club' THEN
    INSERT INTO public.member_fee_categories (club_id, name, annual_fee, active, temporary_period_kind, description, pro_rate, billing_period, sort_order)
    SELECT NEW.id, v.label, 0, false, v.kind, 'Temporary membership — chosen on the application, approved by the club, then paid', false, 'annual', 890 + v.ord
    FROM (VALUES ('day','Temporary membership – 1 day',1),('three_day','Temporary membership – 3 days',2),('month','Temporary membership – 1 month',3)) AS v(kind,label,ord)
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END; $function$;

-- ===== Helpers =====
CREATE OR REPLACE FUNCTION public._safe_date(p text) RETURNS date LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public' AS $$
BEGIN RETURN p::date; EXCEPTION WHEN OTHERS THEN RETURN NULL; END $$;

CREATE OR REPLACE FUNCTION public.pass_period_window(p_kind text, p_start date)
 RETURNS TABLE(valid_from timestamptz, valid_until timestamptz) LANGUAGE sql STABLE SET search_path TO 'public' AS $$
  SELECT (p_start::timestamp AT TIME ZONE 'Africa/Johannesburg'),
         ((CASE p_kind WHEN 'day' THEN p_start + 1 WHEN 'three_day' THEN p_start + 3
                       ELSE (p_start + interval '1 month')::date END)::timestamp AT TIME ZONE 'Africa/Johannesburg');
$$;

CREATE OR REPLACE FUNCTION public.member_period_covers(p_club_member_id uuid, p_date date)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.club_visitor_passes p
    WHERE p.club_member_id = p_club_member_id AND p.status = 'active'
      AND p.valid_from IS NOT NULL AND p.valid_until IS NOT NULL AND p.valid_until > now()
      AND ((p_date + 1)::timestamp AT TIME ZONE 'Africa/Johannesburg') > p.valid_from
      AND (p_date::timestamp AT TIME ZONE 'Africa/Johannesburg') < p.valid_until);
$$;

CREATE OR REPLACE FUNCTION public.member_has_current_period(p_club_member_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.club_visitor_passes p
    WHERE p.club_member_id = p_club_member_id AND p.status = 'active'
      AND p.valid_until IS NOT NULL AND p.valid_until > now());
$$;

CREATE OR REPLACE FUNCTION public._pass_reverse_unpaid_fee(p_pass_id uuid, p_note text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE p public.club_visitor_passes; v_amount numeric; v_ref uuid; v_acc public.gl_account;
BEGIN
  SELECT * INTO p FROM public.club_visitor_passes WHERE id = p_pass_id;
  IF p.id IS NULL OR p.fee_payment_id IS NULL THEN RETURN; END IF;
  SELECT amount INTO v_amount FROM public.club_member_fee_payments WHERE id = p.fee_payment_id AND paid = false;
  IF COALESCE(v_amount,0) <= 0 THEN RETURN; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.club_journal_entries j WHERE j.fee_payment_id = p.fee_payment_id AND j.account = 'debtors' AND j.debit > 0) THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM public.ledger_audit_log l WHERE l.club_id = p.club_id AND l.action = 'reverse' AND l.after_json->>'pass_id' = p.id::text) THEN RETURN; END IF;
  v_acc := (CASE WHEN p.audience = 'temporary' THEN 'membership_income' ELSE 'visitor_income' END)::public.gl_account;
  v_ref := gen_random_uuid();
  INSERT INTO public.club_journal_entries (club_id, club_member_id, fee_payment_id, account, debit, credit, description, journal_ref)
  VALUES (p.club_id, p.club_member_id, p.fee_payment_id, v_acc, v_amount, 0, p_note, v_ref),
         (p.club_id, p.club_member_id, p.fee_payment_id, 'debtors', 0, v_amount, p_note, v_ref);
  INSERT INTO public.ledger_audit_log (club_id, journal_ref, action, actor_user_id, after_json, note)
  VALUES (p.club_id, v_ref, 'reverse', auth.uid(), jsonb_build_object('pass_id', p.id, 'amount', v_amount), p_note);
END $$;

-- ===== One status engine for passes and temporary periods =====
CREATE OR REPLACE FUNCTION public.visitor_pass_sync(p_pass_id uuid)
 RETURNS club_visitor_passes LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  p public.club_visitor_passes;
  v_settled boolean;
  v_needs_approval boolean;
  v_from timestamptz;
  v_until timestamptz;
BEGIN
  SELECT * INTO p FROM public.club_visitor_passes WHERE id = p_pass_id FOR UPDATE;
  IF p.id IS NULL THEN RAISE EXCEPTION 'Pass not found'; END IF;
  IF p.status IN ('cancelled','expired') THEN RETURN p; END IF;

  IF p.valid_until IS NOT NULL AND p.valid_until <= now() THEN
    UPDATE public.club_visitor_passes SET status = 'expired' WHERE id = p.id RETURNING * INTO p;
    RETURN p;
  END IF;

  IF p.requested_start_date IS NOT NULL THEN
    SELECT w.valid_from, w.valid_until INTO v_from, v_until
    FROM public.pass_period_window(p.pass_kind, p.requested_start_date) w;
    -- Never started and the chosen days are over: it lapses, an unpaid fee is reversed.
    IF p.valid_until IS NULL AND v_until <= now() THEN
      PERFORM public._pass_reverse_unpaid_fee(p.id, 'Period ended before it was approved and paid – charge reversed');
      UPDATE public.club_visitor_passes
         SET status = 'expired', cancel_reason = 'Not approved and paid before the period ended'
       WHERE id = p.id RETURNING * INTO p;
      RETURN p;
    END IF;
  END IF;

  -- Temporary membership: the club approves first, the fee only exists after that.
  IF p.audience = 'temporary' AND p.approved_at IS NULL THEN
    IF p.status <> 'pending_approval' THEN
      UPDATE public.club_visitor_passes SET status = 'pending_approval' WHERE id = p.id RETURNING * INTO p;
    END IF;
    RETURN p;
  END IF;

  v_settled := (COALESCE(p.amount,0) <= 0)
    OR EXISTS (SELECT 1 FROM public.club_member_fee_payments f WHERE f.id = p.fee_payment_id AND f.paid = true);

  IF NOT v_settled THEN
    IF p.status <> 'pending_payment' THEN
      UPDATE public.club_visitor_passes SET status = 'pending_payment' WHERE id = p.id RETURNING * INTO p;
    END IF;
    RETURN p;
  END IF;

  IF p.audience = 'visitor' THEN
    SELECT COALESCE(visitor_pass_requires_approval,false) INTO v_needs_approval FROM public.clubs WHERE id = p.club_id;
    IF v_needs_approval AND p.approved_at IS NULL THEN
      IF p.status <> 'pending_approval' THEN
        UPDATE public.club_visitor_passes SET status = 'pending_approval' WHERE id = p.id RETURNING * INTO p;
      END IF;
      RETURN p;
    END IF;
  END IF;

  UPDATE public.club_visitor_passes
     SET status = 'active',
         valid_from = COALESCE(p.valid_from, v_from, now()),
         valid_until = COALESCE(p.valid_until, v_until, COALESCE(p.valid_from, now()) + public.visitor_pass_duration(p.pass_kind))
   WHERE id = p.id
  RETURNING * INTO p;
  RETURN p;
END; $function$;

CREATE OR REPLACE FUNCTION public.notify_committee_of_visitor_pass()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.audience = 'visitor'
     AND NEW.status IN ('pending_approval', 'active')
     AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
    -- The committee email must never stop a visitor pass from being saved.
    BEGIN
      PERFORM public._visitor_pass_email_committee(NEW.id);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'visitor pass committee email failed: %', SQLERRM;
    END;
  END IF;
  RETURN NEW;
END;
$function$;

-- ===== Visitor pass purchase with an optional start date =====
DROP FUNCTION IF EXISTS public.visitor_purchase_pass(uuid, text);
CREATE FUNCTION public.visitor_purchase_pass(p_club_member_id uuid, p_pass_kind text, p_start_date date DEFAULT NULL)
 RETURNS club_visitor_passes LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  m record;
  cat record;
  v_pass_id uuid;
  v_fee_id uuid;
  v_label text;
  v_today date := (now() AT TIME ZONE 'Africa/Johannesburg')::date;
BEGIN
  SELECT cm.id, cm.club_id, cm.user_id, lower(cm.role::text) AS role INTO m
  FROM public.club_members cm WHERE cm.id = p_club_member_id;
  IF m.id IS NULL THEN RAISE EXCEPTION 'Visitor not found'; END IF;
  IF m.user_id IS DISTINCT FROM auth.uid() AND NOT public.is_club_admin(auth.uid(), m.club_id) THEN
    RAISE EXCEPTION 'Not authorised';
  END IF;
  IF m.role <> 'visitor' THEN RAISE EXCEPTION 'Visitor passes apply to visitors only'; END IF;
  IF p_start_date IS NOT NULL AND p_start_date < v_today THEN
    RAISE EXCEPTION 'Choose today or a later start date';
  END IF;
  IF p_start_date IS NOT NULL AND p_start_date > v_today + 180 THEN
    RAISE EXCEPTION 'Choose a start date within the next six months';
  END IF;

  SELECT id, name, annual_fee, active INTO cat
  FROM public.member_fee_categories
  WHERE club_id = m.club_id AND visitor_pass_kind = p_pass_kind;

  IF cat.id IS NULL OR cat.active IS NOT TRUE THEN
    RAISE EXCEPTION 'This club does not offer that visitor pass';
  END IF;

  IF EXISTS (SELECT 1 FROM public.club_visitor_passes
              WHERE club_member_id = m.id AND status IN ('pending_payment','pending_approval','active')
                AND (status <> 'active' OR valid_until IS NULL OR valid_until > now())) THEN
    RAISE EXCEPTION 'You already have a visitor pass in progress';
  END IF;

  INSERT INTO public.club_visitor_passes (club_id, club_member_id, fee_category_id, pass_kind, amount, status, audience, requested_start_date)
  VALUES (m.club_id, m.id, cat.id, p_pass_kind, COALESCE(cat.annual_fee,0), 'pending_payment', 'visitor', p_start_date)
  RETURNING id INTO v_pass_id;

  IF COALESCE(cat.annual_fee,0) > 0 THEN
    v_label := cat.name || ' – ' || to_char(now(), 'YYYY-MM-DD HH24:MI');
    INSERT INTO public.club_member_fee_payments (club_member_id, fee_type, fee_label, amount, paid, season_year)
    VALUES (m.id, 'visitor_pass', v_label, cat.annual_fee, false, EXTRACT(year FROM now())::int)
    RETURNING id INTO v_fee_id;
    UPDATE public.club_visitor_passes SET fee_payment_id = v_fee_id WHERE id = v_pass_id;
  END IF;

  RETURN public.visitor_pass_sync(v_pass_id);
END; $function$;
REVOKE ALL ON FUNCTION public.visitor_purchase_pass(uuid, text, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.visitor_purchase_pass(uuid, text, date) TO authenticated, service_role;

-- ===== Who may book =====
CREATE OR REPLACE FUNCTION public.booking_visitor_entitled(p_user_id uuid, p_club_id uuid, p_club_member_id uuid)
 RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_member_id uuid;
  v_role text;
  v_offers_pass boolean;
BEGIN
  IF p_club_id IS NULL OR p_user_id IS NULL THEN RETURN true; END IF;
  IF public.is_club_admin(p_user_id, p_club_id) OR public.is_platform_admin(p_user_id) THEN RETURN true; END IF;

  v_member_id := p_club_member_id;
  IF v_member_id IS NULL THEN
    SELECT id INTO v_member_id FROM public.club_members
     WHERE club_id = p_club_id AND user_id = p_user_id
     ORDER BY joined_at NULLS LAST LIMIT 1;
  END IF;
  IF v_member_id IS NULL THEN RETURN true; END IF;

  SELECT lower(role::text) INTO v_role FROM public.club_members WHERE id = v_member_id;
  IF v_role IS DISTINCT FROM 'visitor' THEN RETURN true; END IF;

  -- A paid pass that has not ended, even one that starts later: the booking
  -- date itself is checked by enforce_pass_period_booking_dates.
  IF public.member_has_current_period(v_member_id) THEN RETURN true; END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.member_fee_categories
    WHERE club_id = p_club_id AND visitor_pass_kind IS NOT NULL AND active
  ) INTO v_offers_pass;

  IF NOT v_offers_pass THEN
    RETURN COALESCE((SELECT visitors_can_book FROM public.clubs WHERE id = p_club_id), false);
  END IF;

  RETURN false;
END; $function$;

CREATE OR REPLACE FUNCTION public.club_bookable_visitors(p_club_id uuid)
 RETURNS TABLE(member_id uuid, name text, home_club_name text)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  -- Visitors and temporary members feature in booking pickers only while they
  -- hold a paid (or club-approved free) pass or period that has not ended.
  SELECT cm.id, cm.name, cm.home_club_name
  FROM public.club_members cm
  WHERE cm.club_id = p_club_id
    AND cm.role::text IN ('visitor','temporary')
    AND public.member_has_current_period(cm.id)
    AND (
      EXISTS (
        SELECT 1 FROM public.club_members me
        WHERE me.club_id = p_club_id AND me.user_id = auth.uid()
      )
      OR public.is_club_admin(auth.uid(), p_club_id)
      OR public.is_platform_admin(auth.uid())
    )
  ORDER BY cm.name;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_pass_period_booking_dates()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_role text; v_user uuid; actor uuid := auth.uid();
BEGIN
  IF COALESCE(NEW.status,'active') <> 'active' OR NEW.club_member_id IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND NEW.date IS NOT DISTINCT FROM OLD.date
     AND NEW.club_member_id IS NOT DISTINCT FROM OLD.club_member_id AND OLD.status = 'active' THEN
    RETURN NEW;
  END IF;
  -- Events, work slots, GoBook's own bookings and tournament fixtures are not personal court bookings.
  IF COALESCE(NEW.source,'') IN ('club_event','gobook') OR NEW.event_id IS NOT NULL
     OR COALESCE(NEW.booking_type,'match') <> 'match'
     OR (NEW.guest_name IS NOT NULL AND (NEW.guest_name ~* '\mleague\M' OR NEW.guest_name ~* '\mround\s*\d' OR NEW.guest_name LIKE '% — %')) THEN
    RETURN NEW;
  END IF;
  SELECT role::text, user_id INTO v_role, v_user FROM public.club_members WHERE id = NEW.club_member_id;
  IF v_role IS NULL OR v_role NOT IN ('visitor','temporary') THEN RETURN NEW; END IF;
  IF actor IS NOT NULL AND (public.is_club_admin(actor, NEW.club_id) OR public.is_platform_admin(actor)) THEN RETURN NEW; END IF;
  IF public.member_period_covers(NEW.club_member_id, NEW.date) THEN RETURN NEW; END IF;
  IF v_role = 'temporary' THEN
    RAISE EXCEPTION 'Your temporary membership does not cover %. You can book once a period for that date is approved and paid.', to_char(NEW.date, 'FMDD Mon YYYY')
      USING ERRCODE = 'check_violation';
  END IF;
  -- A visitor booking for himself with a pass: only dates inside the pass.
  IF actor IS NOT NULL AND actor = v_user AND public.member_has_current_period(NEW.club_member_id) THEN
    RAISE EXCEPTION 'Your visitor pass does not cover %. Please choose a date inside your pass.', to_char(NEW.date, 'FMDD Mon YYYY')
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS zzzz_pass_period_booking_dates ON public.bookings;
CREATE TRIGGER zzzz_pass_period_booking_dates BEFORE INSERT OR UPDATE OF date, club_member_id, status ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.enforce_pass_period_booking_dates();

-- ===== Temporary members never get ordinary membership fees or a ladder place =====
CREATE OR REPLACE FUNCTION public.club_members_visitors_off_ladder()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.role IN ('visitor','temporary') THEN
    NEW.ladder_position := NULL;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.skip_membership_fee_for_temporary()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF lower(COALESCE(NEW.fee_type,'')) IN ('club','registration','renewal','league_affiliation')
     AND EXISTS (SELECT 1 FROM public.club_members m WHERE m.id = NEW.club_member_id AND m.role = 'temporary') THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS aaab_skip_membership_fee_for_temporary ON public.club_member_fee_payments;
CREATE TRIGGER aaab_skip_membership_fee_for_temporary BEFORE INSERT ON public.club_member_fee_payments
  FOR EACH ROW EXECUTE FUNCTION public.skip_membership_fee_for_temporary();

-- ===== Approve / decline a period =====
CREATE OR REPLACE FUNCTION public.admin_decide_temporary_period(p_pass_id uuid, p_approve boolean, p_start_date date DEFAULT NULL, p_reason text DEFAULT NULL)
 RETURNS club_visitor_passes LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  p public.club_visitor_passes;
  m public.club_members;
  actor uuid := auth.uid();
  v_today date := (now() AT TIME ZONE 'Africa/Johannesburg')::date;
  v_start date;
  v_cat_name text;
  v_label text;
  v_fee uuid;
BEGIN
  SELECT * INTO p FROM public.club_visitor_passes WHERE id = p_pass_id FOR UPDATE;
  IF p.id IS NULL OR p.audience <> 'temporary' THEN RAISE EXCEPTION 'Temporary membership request not found'; END IF;
  IF actor IS NULL OR NOT (public.is_club_admin_or_permitted(actor, p.club_id, 'members.approve') OR public.is_platform_admin(actor)) THEN
    RAISE EXCEPTION 'Not authorised' USING ERRCODE = '42501';
  END IF;
  IF p.status <> 'pending_approval' THEN RAISE EXCEPTION 'This request has already been dealt with'; END IF;
  SELECT * INTO m FROM public.club_members WHERE id = p.club_member_id FOR UPDATE;

  IF NOT p_approve THEN
    IF m.user_id IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, type, title, message, url)
      VALUES (m.user_id, 'temporary_membership_declined', 'Temporary membership not approved',
              'Your temporary membership request was not approved. Please contact the club for details.', '/');
    END IF;
    INSERT INTO public.audit_events (club_id, actor_user_id, entity_type, entity_id, action, before_data, after_data)
    VALUES (p.club_id, actor, 'temporary_membership_period', p.id, 'temporary_period_declined', to_jsonb(p),
            jsonb_build_object('reason', p_reason, 'member', m.name));
    IF m.is_pending_approval THEN
      -- A first application that is declined leaves no member behind.
      DELETE FROM public.club_members WHERE id = m.id AND is_pending_approval = true;
      p.status := 'cancelled';
      RETURN p;
    END IF;
    UPDATE public.club_visitor_passes
       SET status = 'cancelled', cancelled_at = now(),
           cancel_reason = COALESCE(NULLIF(btrim(COALESCE(p_reason,'')), ''), 'Declined by the club')
     WHERE id = p.id RETURNING * INTO p;
    RETURN p;
  END IF;

  v_start := COALESCE(p_start_date, p.requested_start_date, v_today);
  IF v_start < v_today THEN
    RAISE EXCEPTION 'The start date % has passed. Choose a new start date before approving.', to_char(v_start, 'FMDD Mon YYYY');
  END IF;
  SELECT name INTO v_cat_name FROM public.member_fee_categories WHERE id = p.fee_category_id;

  UPDATE public.club_visitor_passes SET approved_by = actor, approved_at = now(), requested_start_date = v_start WHERE id = p.id;
  UPDATE public.club_members
     SET is_pending_approval = false,
         approved_at = COALESCE(approved_at, now()),
         approved_by = COALESCE(approved_by, actor),
         fee_category_id = COALESCE(p.fee_category_id, fee_category_id)
   WHERE id = m.id;

  IF COALESCE(p.amount,0) > 0 THEN
    v_label := COALESCE(v_cat_name, 'Temporary membership') || ' – from ' || to_char(v_start, 'FMDD Mon YYYY');
    IF EXISTS (SELECT 1 FROM public.club_member_fee_payments f
               WHERE f.club_member_id = m.id AND f.fee_type = 'temporary_membership'
                 AND f.fee_label = v_label AND f.season_year = EXTRACT(year FROM v_start)::int) THEN
      v_label := v_label || ' (' || to_char(now() AT TIME ZONE 'Africa/Johannesburg', 'FMDD Mon HH24:MI') || ')';
    END IF;
    INSERT INTO public.club_member_fee_payments (club_member_id, fee_type, fee_label, amount, paid, season_year)
    VALUES (m.id, 'temporary_membership', v_label, p.amount, false, EXTRACT(year FROM v_start)::int)
    RETURNING id INTO v_fee;
    IF v_fee IS NULL THEN RAISE EXCEPTION 'The fee could not be added to the member account'; END IF;
    UPDATE public.club_visitor_passes SET fee_payment_id = v_fee WHERE id = p.id;
  END IF;

  IF m.user_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, type, title, message, url)
    VALUES (m.user_id, 'temporary_membership_approved', 'Temporary membership approved',
            CASE WHEN COALESCE(p.amount,0) > 0
                 THEN 'Your temporary membership from ' || to_char(v_start, 'FMDD Mon YYYY') || ' is approved. Pay the fee on My Account and you can book courts for those dates.'
                 ELSE 'Your temporary membership from ' || to_char(v_start, 'FMDD Mon YYYY') || ' is approved. You can book courts for those dates.' END,
            CASE WHEN COALESCE(p.amount,0) > 0 THEN '/my-account' ELSE '/' END);
  END IF;
  INSERT INTO public.audit_events (club_id, actor_user_id, entity_type, entity_id, action, before_data, after_data)
  VALUES (p.club_id, actor, 'temporary_membership_period', p.id, 'temporary_period_approved', to_jsonb(p),
          jsonb_build_object('start_date', v_start, 'amount', p.amount, 'member', m.name));

  RETURN public.visitor_pass_sync(p.id);
END $$;
REVOKE ALL ON FUNCTION public.admin_decide_temporary_period(uuid, boolean, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_decide_temporary_period(uuid, boolean, date, text) TO authenticated, service_role;

-- ===== A temporary member asks for another period =====
CREATE OR REPLACE FUNCTION public.temporary_request_period(p_club_member_id uuid, p_kind text, p_start_date date)
 RETURNS club_visitor_passes LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  m record; cat record; r record; p public.club_visitor_passes;
  v_today date := (now() AT TIME ZONE 'Africa/Johannesburg')::date;
BEGIN
  SELECT cm.id, cm.club_id, cm.user_id, cm.name, cm.role::text AS role, cm.status::text AS status INTO m
  FROM public.club_members cm WHERE cm.id = p_club_member_id;
  IF m.id IS NULL THEN RAISE EXCEPTION 'Member not found'; END IF;
  IF auth.uid() IS NULL OR (m.user_id IS DISTINCT FROM auth.uid()
      AND NOT public.is_club_admin_or_permitted(auth.uid(), m.club_id, 'members.approve')) THEN
    RAISE EXCEPTION 'Not authorised' USING ERRCODE = '42501';
  END IF;
  IF m.role <> 'temporary' THEN RAISE EXCEPTION 'Only temporary members can ask for a temporary membership period'; END IF;
  IF m.status <> 'active' THEN RAISE EXCEPTION 'This membership is not active'; END IF;
  IF p_start_date IS NULL OR p_start_date < v_today THEN RAISE EXCEPTION 'Choose today or a later start date'; END IF;
  IF p_start_date > v_today + 180 THEN RAISE EXCEPTION 'Choose a start date within the next six months'; END IF;

  SELECT c.id, c.name, c.annual_fee INTO cat
  FROM public.member_fee_categories c
  WHERE c.club_id = m.club_id AND c.temporary_period_kind = p_kind AND c.active;
  IF cat.id IS NULL THEN RAISE EXCEPTION 'This club does not offer that temporary membership'; END IF;

  FOR r IN SELECT id FROM public.club_visitor_passes
            WHERE club_member_id = m.id AND status IN ('pending_payment','pending_approval','active') LOOP
    PERFORM public.visitor_pass_sync(r.id);
  END LOOP;
  IF EXISTS (SELECT 1 FROM public.club_visitor_passes
              WHERE club_member_id = m.id AND status IN ('pending_payment','pending_approval','active')) THEN
    RAISE EXCEPTION 'You already have a temporary membership period running or waiting';
  END IF;

  INSERT INTO public.club_visitor_passes (club_id, club_member_id, fee_category_id, pass_kind, amount, status, audience, requested_start_date)
  VALUES (m.club_id, m.id, cat.id, p_kind, COALESCE(cat.annual_fee,0), 'pending_approval', 'temporary', p_start_date)
  RETURNING * INTO p;

  INSERT INTO public.notifications (user_id, type, title, message, url, data)
  SELECT DISTINCT cm.user_id, 'temporary_membership_request', 'Temporary membership request',
         COALESCE(m.name, 'A temporary member') || ' has asked for a temporary membership period from '
           || to_char(p_start_date, 'FMDD Mon YYYY') || '. Please approve or decline it.',
         '/club-admin?tab=members&filter=pending',
         jsonb_build_object('club_member_id', m.id, 'club_id', m.club_id, 'pass_id', p.id)
  FROM public.club_members cm
  WHERE cm.club_id = m.club_id AND cm.user_id IS NOT NULL AND cm.id <> m.id
    AND (cm.role = 'admin' OR public.has_club_permission(cm.user_id, m.club_id, 'members.approve'));
  RETURN p;
END $$;
REVOKE ALL ON FUNCTION public.temporary_request_period(uuid, text, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.temporary_request_period(uuid, text, date) TO authenticated, service_role;

-- ===== Reads =====
CREATE OR REPLACE FUNCTION public.club_temporary_membership_options(p_club_id uuid)
 RETURNS TABLE(kind text, name text, amount numeric) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT c.temporary_period_kind, c.name, COALESCE(c.annual_fee, 0)
  FROM public.member_fee_categories c
  WHERE c.club_id = p_club_id AND c.active AND c.temporary_period_kind IS NOT NULL
    AND public.club_accepts_membership_applications(p_club_id)
  ORDER BY CASE c.temporary_period_kind WHEN 'day' THEN 1 WHEN 'three_day' THEN 2 ELSE 3 END;
$$;
REVOKE ALL ON FUNCTION public.club_temporary_membership_options(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.club_temporary_membership_options(uuid) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.club_temporary_requests(p_club_id uuid)
 RETURNS TABLE(pass_id uuid, club_member_id uuid, member_name text, member_email text, member_phone text, first_application boolean,
               pass_kind text, category_name text, amount numeric, requested_start_date date, status text,
               valid_from timestamptz, valid_until timestamptz, created_at timestamptz)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r record;
BEGIN
  IF auth.uid() IS NULL OR NOT (public.is_club_admin_or_permitted(auth.uid(), p_club_id, 'members.approve') OR public.is_platform_admin(auth.uid())) THEN
    RETURN;
  END IF;
  FOR r IN SELECT vp.id FROM public.club_visitor_passes vp
            WHERE vp.club_id = p_club_id AND vp.audience = 'temporary'
              AND vp.status IN ('pending_payment','pending_approval','active') LOOP
    PERFORM public.visitor_pass_sync(r.id);
  END LOOP;
  RETURN QUERY
  SELECT vp.id, vp.club_member_id, cm.name, cm.email, cm.phone, COALESCE(cm.is_pending_approval, false),
         vp.pass_kind, c.name, vp.amount, vp.requested_start_date, vp.status,
         vp.valid_from, vp.valid_until, vp.created_at
  FROM public.club_visitor_passes vp
  JOIN public.club_members cm ON cm.id = vp.club_member_id
  LEFT JOIN public.member_fee_categories c ON c.id = vp.fee_category_id
  WHERE vp.club_id = p_club_id AND vp.audience = 'temporary'
  ORDER BY (vp.status = 'pending_approval') DESC, vp.created_at DESC
  LIMIT 100;
END $$;
REVOKE ALL ON FUNCTION public.club_temporary_requests(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.club_temporary_requests(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.my_pass_refresh(p_club_member_id uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r record;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
       SELECT 1 FROM public.club_members cm WHERE cm.id = p_club_member_id
         AND (cm.user_id = auth.uid() OR public.is_club_admin(auth.uid(), cm.club_id))) THEN
    RETURN;
  END IF;
  FOR r IN SELECT id FROM public.club_visitor_passes
            WHERE club_member_id = p_club_member_id AND status IN ('pending_payment','pending_approval','active') LOOP
    PERFORM public.visitor_pass_sync(r.id);
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.my_pass_refresh(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_pass_refresh(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public._pass_reverse_unpaid_fee(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._safe_date(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.member_period_covers(uuid, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.member_has_current_period(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.member_period_covers(uuid, date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.member_has_current_period(uuid) TO authenticated, service_role;

-- ===== Patches to existing functions (each anchor must be found exactly once) =====
DO $patch$
DECLARE d text; a text; b text;
BEGIN
  -- Sign-up: a temporary applicant becomes a pending temporary member with his requested period.
  d := pg_get_functiondef('public.handle_new_user()'::regprocedure);
  a := '    IF NOT public.club_accepts_membership_applications(v_club_id) THEN';
  IF (length(d) - length(replace(d, a, ''))) / length(a) <> 1 THEN RAISE EXCEPTION 'handle_new_user anchor not unique'; END IF;
  b := $blk$    IF v_reg_type = 'temporary' THEN
      IF public.club_accepts_membership_applications(v_club_id)
         AND NOT EXISTS (SELECT 1 FROM public.clubs WHERE id = v_club_id AND COALESCE(tenant_type,'club') = 'association') THEN
        WITH cat AS (
          SELECT c.id, c.annual_fee, c.temporary_period_kind
          FROM public.member_fee_categories c
          WHERE c.club_id = v_club_id AND c.active
            AND c.temporary_period_kind = NEW.raw_user_meta_data->>'temporary_period_kind'
          LIMIT 1
        ), m AS (
          INSERT INTO public.club_members (club_id, user_id, name, email, phone, role, status, is_pending_approval, applied_at, billing_exempt, fee_category_id, join_source, join_kind)
          SELECT v_club_id, NEW.id, NULLIF(v_lookup, ''), NEW.email, v_phone, 'temporary'::public.club_member_role,
                 'active'::public.member_status, true, now(), true, cat.id, 'club_signup', 'temporary'
          FROM cat
          RETURNING id
        )
        INSERT INTO public.club_visitor_passes (club_id, club_member_id, fee_category_id, pass_kind, amount, status, audience, requested_start_date)
        SELECT v_club_id, m.id, cat.id, cat.temporary_period_kind, COALESCE(cat.annual_fee, 0), 'pending_approval', 'temporary',
               GREATEST(COALESCE(public._safe_date(NEW.raw_user_meta_data->>'temporary_start_date'), (now() AT TIME ZONE 'Africa/Johannesburg')::date),
                        (now() AT TIME ZONE 'Africa/Johannesburg')::date)
        FROM m, cat;
      END IF;
      RETURN NEW;
    END IF;
$blk$;
  EXECUTE replace(d, a, b || a);

  -- The ordinary approval action also works for a temporary applicant.
  d := pg_get_functiondef('public.review_membership_application(uuid,boolean)'::regprocedure);
  a := $a$  IF EXISTS (SELECT 1 FROM public.club_family_members WHERE club_member_id=_member_id AND is_new_member AND approval_status='pending' AND status='invited') THEN$a$;
  IF (length(d) - length(replace(d, a, ''))) / length(a) <> 1 THEN RAISE EXCEPTION 'review_membership_application anchor not unique'; END IF;
  b := $blk$  IF EXISTS (SELECT 1 FROM public.club_members WHERE id = _member_id AND role = 'temporary') THEN
    PERFORM public.admin_decide_temporary_period(vp.id, _approve, NULL, NULL)
    FROM public.club_visitor_passes vp
    WHERE vp.club_member_id = _member_id AND vp.audience = 'temporary' AND vp.status = 'pending_approval';
    RETURN;
  END IF;
$blk$;
  EXECUTE replace(d, a, b || a);

  -- No auto-seeded club fee for temporary members.
  d := pg_get_functiondef('public.seed_member_default_fees(uuid)'::regprocedure);
  a := $a$IF COALESCE(v_member.role::text, '') = 'visitor' THEN RETURN; END IF;$a$;
  IF (length(d) - length(replace(d, a, ''))) / length(a) <> 1 THEN RAISE EXCEPTION 'seed_member_default_fees anchor not unique'; END IF;
  EXECUTE replace(d, a, $b$IF COALESCE(v_member.role::text, '') IN ('visitor','temporary') THEN RETURN; END IF;$b$);

  -- Renewal age moves treat temporary types like visitor passes (never a source or a target).
  d := pg_get_functiondef((SELECT oid FROM pg_proc WHERE proname = '_club_fee_age_moves' AND pronamespace = 'public'::regnamespace));
  a := 'c.family_role, c.visitor_pass_kind,';
  IF (length(d) - length(replace(d, a, ''))) / length(a) <> 1 THEN RAISE EXCEPTION '_club_fee_age_moves anchor not unique'; END IF;
  EXECUTE replace(d, a, 'c.family_role, COALESCE(c.visitor_pass_kind, c.temporary_period_kind) AS visitor_pass_kind,');

  d := pg_get_functiondef((SELECT oid FROM pg_proc WHERE proname = 'club_fee_age_moves_approve_targets' AND pronamespace = 'public'::regnamespace));
  a := 'c.active AND c.visitor_pass_kind IS NULL;';
  IF (length(d) - length(replace(d, a, ''))) / length(a) <> 1 THEN RAISE EXCEPTION 'club_fee_age_moves_approve_targets anchor not unique'; END IF;
  EXECUTE replace(d, a, 'c.active AND c.visitor_pass_kind IS NULL AND c.temporary_period_kind IS NULL;');
END $patch$;