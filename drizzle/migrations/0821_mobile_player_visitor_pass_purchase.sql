-- Player app: visitor-pass completion. Source only until released; apply AFTER
-- 20261229150000_mobile_player_home_notices.sql (this file replaces that file's wrapper in place).
-- No table, no column, no web change, no second charge writer.
--
-- 1. homeNotices.visitorPass on the EXISTING mobile_player_home_payload gains the read-only fields
--    the native notice/detail needs before a purchase (same signature, same grants, every other
--    key unchanged):
--      options            <- useVisitorPassOptions + VisitorPassCard `offered`: the club's ACTIVE
--                            member_fee_categories rows with visitor_pass_kind, price = annual_fee.
--      requiresApproval   <- clubs.visitor_pass_requires_approval (web "Needs club approval ...").
--      purchaseInProgress <- the same "already in progress" test visitor_purchase_pass applies.
--      canPurchase        <- options exist and nothing is in progress (display only; the purchase
--                            function decides again when called).
-- 2. mobile_player_visitor_pass_purchase only calls the existing visitor_purchase_pass as the
--    member's own login. It takes no amount, writes nothing itself and adds no approval, payment
--    or billing step: the pass row, its unpaid visitor_pass fee row, the club's approval switch,
--    free-pass activation and the committee email all stay with visitor_purchase_pass,
--    visitor_pass_sync and the existing trigger. Paying the fee stays the existing account step.

DO $guard$
BEGIN
  IF to_regprocedure('public.mobile_player_home_payload_notices_base(text, uuid, uuid, date, date)') IS NULL THEN
    RAISE EXCEPTION 'Apply 20261229150000_mobile_player_home_notices.sql first';
  END IF;
END
$guard$;

-- 1. Same wrapper as 20261229150000, with the visitor-pass purchase fields added.
CREATE OR REPLACE FUNCTION public.mobile_player_home_payload(
  p_sync_secret text,
  p_club_id uuid,
  p_member_id uuid,
  p_from date DEFAULT CURRENT_DATE,
  p_to date DEFAULT (CURRENT_DATE + 7)
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_payload jsonb;
  v_now timestamptz := now();
  v_role text;
  v_pending boolean;
  v_name text;
  v_phone text;
  v_gender text;
  v_has_picture boolean;
  v_face_required boolean;
  v_is_visitor boolean;
  v_missing text[];
  v_club_notice jsonb;
  v_pass jsonb;
  v_pass_live boolean := false;
  v_pass_options jsonb := '[]'::jsonb;
  v_pass_in_progress boolean := false;
  v_pass_approval boolean := false;
BEGIN
  -- The existing base RPC validates the internal secret and the club/member pair, and raises otherwise.
  v_payload := public.mobile_player_home_payload_notices_base(
    p_sync_secret, p_club_id, p_member_id, p_from, p_to
  );

  SELECT lower(COALESCE(m.role::text, '')),
         COALESCE(m.is_pending_approval, false),
         btrim(COALESCE(NULLIF(btrim(m.name), ''), p.name, '')),
         btrim(COALESCE(NULLIF(btrim(m.phone), ''), p.phone, '')),
         NULLIF(btrim(m.gender), ''),
         NULLIF(btrim(COALESCE(m.avatar_url, '')), '') IS NOT NULL,
         COALESCE(c.face_enrolment_required, false),
         COALESCE(c.visitor_pass_requires_approval, false)
    INTO v_role, v_pending, v_name, v_phone, v_gender, v_has_picture, v_face_required, v_pass_approval
    FROM public.club_members m
    JOIN public.clubs c ON c.id = m.club_id
    LEFT JOIN public.profiles p ON p.id = m.user_id
   WHERE m.id = p_member_id AND m.club_id = p_club_id;

  v_is_visitor := v_role = 'visitor';

  -- Club note: one row per club; blank or expired notes are never returned.
  IF NOT v_pending THEN
    SELECT jsonb_build_object(
             'message', n.message,
             'expiresAt', n.expires_at,
             'stopBookings', COALESCE(n.stop_bookings, false))
      INTO v_club_notice
      FROM public.club_control_notices n
     WHERE n.club_id = p_club_id
       AND btrim(COALESCE(n.message, '')) <> ''
       AND n.expires_at > v_now;
  END IF;

  -- Visitor pass: the selected visitor's newest pass at this club, in whatever state it is.
  IF v_is_visitor THEN
    SELECT jsonb_build_object(
             'id', vp.id, 'status', vp.status, 'passKind', vp.pass_kind, 'amount', vp.amount,
             'validFrom', vp.valid_from, 'validUntil', vp.valid_until),
           vp.status = 'active' AND vp.valid_from IS NOT NULL AND vp.valid_until IS NOT NULL
             AND vp.valid_from <= v_now AND vp.valid_until > v_now
      INTO v_pass, v_pass_live
      FROM public.club_visitor_passes vp
     WHERE vp.club_member_id = p_member_id AND vp.club_id = p_club_id
     ORDER BY vp.created_at DESC, vp.id DESC
     LIMIT 1;
    v_pass_live := COALESCE(v_pass_live, false);

    -- What the club sells, from its Fee Structure (useVisitorPassOptions + VisitorPassCard `offered`):
    -- only active rows carrying a visitor pass kind, in the web's day / 3-day / month order.
    -- One row per kind is guaranteed by member_fee_categories_visitor_pass_uniq.
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
             'feeCategoryId', fc.id,
             'kind', fc.visitor_pass_kind,
             'name', fc.name,
             'amount', COALESCE(fc.annual_fee, 0),
             'free', COALESCE(fc.annual_fee, 0) <= 0)
             ORDER BY array_position(ARRAY['day','three_day','month'], fc.visitor_pass_kind)), '[]'::jsonb)
      INTO v_pass_options
      FROM public.member_fee_categories fc
     WHERE fc.club_id = p_club_id
       AND fc.active IS TRUE
       AND fc.visitor_pass_kind IN ('day', 'three_day', 'month');

    -- The exact "already in progress" test visitor_purchase_pass applies before it sells a pass.
    v_pass_in_progress := EXISTS (
      SELECT 1 FROM public.club_visitor_passes vp
       WHERE vp.club_member_id = p_member_id
         AND vp.status IN ('pending_payment', 'pending_approval', 'active')
         AND (vp.status <> 'active' OR vp.valid_until IS NULL OR vp.valid_until > v_now));
  END IF;

  v_missing := array_remove(ARRAY[
    CASE WHEN v_name = '' OR v_name = 'New Player' THEN 'name' END,
    CASE WHEN v_phone = '' THEN 'phone' END,
    CASE WHEN v_gender IS NULL THEN 'gender' END], NULL);

  RETURN jsonb_set(v_payload, '{homeNotices}', jsonb_build_object(
    'asOf', v_now,
    'clubNotice', v_club_notice,
    'visitorPass', CASE WHEN v_is_visitor THEN jsonb_build_object(
      'noticeDue', NOT v_pass_live,
      'live', v_pass_live,
      'pass', v_pass,
      'options', v_pass_options,
      'requiresApproval', v_pass_approval,
      'purchaseInProgress', v_pass_in_progress,
      'canPurchase', jsonb_array_length(v_pass_options) > 0 AND NOT v_pass_in_progress) END,
    'profileCompletion', CASE WHEN NOT v_is_visitor THEN jsonb_build_object(
      'noticeDue', cardinality(v_missing) > 0 OR (v_face_required AND NOT v_has_picture),
      'name', NULLIF(v_name, ''),
      'hasPhone', v_phone <> '',
      'gender', v_gender,
      'genderOptions', jsonb_build_array('Men', 'Ladies'),
      'missing', to_jsonb(v_missing),
      'faceEnrolmentDue', cardinality(v_missing) = 0 AND v_face_required AND NOT v_has_picture) END
  ), true);
END;
$function$;

REVOKE ALL ON FUNCTION public.mobile_player_home_payload(text, uuid, uuid, date, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mobile_player_home_payload(text, uuid, uuid, date, date) TO anon, authenticated, service_role;

-- 2. Buy a visitor pass from the Player app: the visitor's own login, the existing function, nothing else.
CREATE OR REPLACE FUNCTION public.mobile_player_visitor_pass_purchase(
  p_sync_secret text, p_account_user_id uuid, p_club_id uuid, p_member_id uuid,
  p_pass_kind text, p_start_date date DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_prev_sub text := current_setting('request.jwt.claim.sub', true);
  v_prev_claims text := current_setting('request.jwt.claims', true);
  v_pass public.club_visitor_passes;
BEGIN
  IF NOT public.mobile_internal_secret_ok(p_sync_secret) THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;
  IF p_account_user_id IS NULL OR p_club_id IS NULL OR p_member_id IS NULL THEN
    RAISE EXCEPTION 'Active club membership required' USING ERRCODE = '42501';
  END IF;
  IF p_pass_kind IS NULL OR p_pass_kind NOT IN ('day', 'three_day', 'month') THEN
    RAISE EXCEPTION 'Unknown visitor pass' USING ERRCODE = '22023';
  END IF;

  -- Exact web own-member ownership: the selected member row belongs to the selected club
  -- and to the verified account. Deliberately no member-status filter.
  -- visitor_purchase_pass would also let a club admin buy for somebody else; that branch is
  -- deliberately not reachable from the Player app. It retains the visitor/category/in-progress/
  -- start-date/payment/approval rules.
  IF NOT EXISTS (
    SELECT 1 FROM public.club_members m
    WHERE m.id = p_member_id
      AND m.club_id = p_club_id
      AND m.user_id = p_account_user_id) THEN
    RAISE EXCEPTION 'Only the visitor''s own login can buy this pass' USING ERRCODE = '42501';
  END IF;

  -- Transaction-local: auth.uid() inside visitor_purchase_pass is the verified account.
  PERFORM set_config('request.jwt.claim.sub', p_account_user_id::text, true);
  PERFORM set_config('request.jwt.claims',
    jsonb_build_object('sub', p_account_user_id, 'role', 'authenticated')::text, true);

  -- Visitor-only rule, start-date window, offered/active category, price, the in-progress
  -- refusal, the fee row and the approval/activation decision are all inside this call.
  v_pass := public.visitor_purchase_pass(p_member_id, p_pass_kind, p_start_date);

  PERFORM set_config('request.jwt.claim.sub', COALESCE(v_prev_sub, ''), true);
  PERFORM set_config('request.jwt.claims', COALESCE(v_prev_claims, ''), true);

  RETURN jsonb_build_object(
    'pass', jsonb_build_object(
      'id', v_pass.id, 'status', v_pass.status, 'passKind', v_pass.pass_kind, 'amount', v_pass.amount,
      'validFrom', v_pass.valid_from, 'validUntil', v_pass.valid_until,
      'requestedStartDate', v_pass.requested_start_date),
    'live', v_pass.status = 'active' AND v_pass.valid_from IS NOT NULL AND v_pass.valid_until IS NOT NULL
      AND v_pass.valid_from <= now() AND v_pass.valid_until > now(),
    'paymentDue', v_pass.status = 'pending_payment',
    'awaitingApproval', v_pass.status = 'pending_approval');
END;
$function$;

REVOKE ALL ON FUNCTION public.mobile_player_visitor_pass_purchase(text, uuid, uuid, uuid, text, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mobile_player_visitor_pass_purchase(text, uuid, uuid, uuid, text, date) TO anon, service_role;
