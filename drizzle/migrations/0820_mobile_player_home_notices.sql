-- Player app: add a read-only `homeNotices` projection to the EXISTING mobile_player_home_payload.
-- Source only until released. No table, no writer, no web change; every existing payload key is
-- returned exactly as before because the current function is kept whole as the base.
--
-- Source mapping (web member Home, src/pages/Dashboard.tsx `notices`):
--   clubNotice        <- ClubControlNotice notice + activeControlNotice (src/lib/club-control-notice.ts):
--                        the club's single club_control_notices row, only when its message is not blank
--                        and expires_at is still in the future; not shown to a pending applicant.
--   visitorPass       <- VisitorPassNotice + useMyVisitorPass + isPassLive (src/lib/visitor-pass.ts):
--                        only for role = visitor; the member's newest pass (created_at DESC), any state;
--                        live = status 'active' AND valid_from <= now < valid_until; the web shows the
--                        notice whenever the pass is not live (including no pass at all).
--   profileCompletion <- ProfileCompletionMeter: not for visitors; member record first, the login's
--                        profiles row as fallback for name and phone; missing = name blank or
--                        'New Player', phone blank, gender blank; face enrolment is asked only when
--                        nothing else is missing, the club requires it and no picture is saved.
-- Not included, on purpose: device-offline and account/suspension notices (other sources), the
-- monthly-payment prompt, tournament court-booking notices, anything from generic notifications,
-- and the push prompt, which stays client-local Android state. Hiding a notice is device-local on
-- the web (localStorage) and stays device-local on Android; nothing here records a dismissal.
--
-- Scope: the base function validates the internal secret and that p_member_id belongs to
-- p_club_id before anything is read; every read below is filtered by those same two arguments.
-- This RPC carries no account id, so it cannot tell view-as from the member's own login: the
-- phone number itself is therefore not returned (hasPhone only). The owner-checked
-- mobile_player_profile_completion remains the source of the values.

ALTER FUNCTION public.mobile_player_home_payload(text, uuid, uuid, date, date)
  RENAME TO mobile_player_home_payload_notices_base;

CREATE FUNCTION public.mobile_player_home_payload(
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
         COALESCE(c.face_enrolment_required, false)
    INTO v_role, v_pending, v_name, v_phone, v_gender, v_has_picture, v_face_required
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
      'pass', v_pass) END,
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

REVOKE ALL ON FUNCTION public.mobile_player_home_payload_notices_base(text, uuid, uuid, date, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mobile_player_home_payload_notices_base(text, uuid, uuid, date, date) TO service_role;
REVOKE ALL ON FUNCTION public.mobile_player_home_payload(text, uuid, uuid, date, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mobile_player_home_payload(text, uuid, uuid, date, date) TO anon, authenticated, service_role;
