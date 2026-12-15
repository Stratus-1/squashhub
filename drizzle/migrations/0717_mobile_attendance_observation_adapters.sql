-- Server-only adapters so the Firebase Player API (publishable key + internal secret, no end-user JWT)
-- can reach the existing attendance-only RPCs. Eligibility, the 10-minute cutoff, accuracy, geofence and
-- insert rules stay in my_observation_bookings() / record_booking_observation(); nothing is copied here.

CREATE FUNCTION public.mobile_my_observation_bookings(
  p_sync_secret text, p_account_user_id uuid, p_club_id uuid, p_member_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_prev_sub text := current_setting('request.jwt.claim.sub', true);
  v_prev_claims text := current_setting('request.jwt.claims', true);
  v_rows jsonb;
BEGIN
  IF NOT public.mobile_internal_secret_ok(p_sync_secret) THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;
  IF p_account_user_id IS NULL OR p_club_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.club_members m
    WHERE m.id = p_member_id AND m.club_id = p_club_id AND m.status = 'active'
  ) THEN
    RAISE EXCEPTION 'Active club membership required' USING ERRCODE = '42501';
  END IF;

  PERFORM set_config('request.jwt.claim.sub', p_account_user_id::text, true);
  PERFORM set_config('request.jwt.claims',
    jsonb_build_object('sub', p_account_user_id, 'role', 'authenticated')::text, true);

  v_rows := public.my_observation_bookings();

  PERFORM set_config('request.jwt.claim.sub', COALESCE(v_prev_sub, ''), true);
  PERFORM set_config('request.jwt.claims', COALESCE(v_prev_claims, ''), true);

  RETURN COALESCE((
    SELECT jsonb_agg(x.r ORDER BY x.ord)
    FROM jsonb_array_elements(v_rows) WITH ORDINALITY AS x(r, ord)
    WHERE x.r ->> 'club_id' = p_club_id::text
  ), '[]'::jsonb);
END;
$function$;

CREATE FUNCTION public.mobile_record_booking_observation(
  p_sync_secret text, p_account_user_id uuid, p_club_id uuid, p_member_id uuid, p_booking_id uuid,
  p_latitude double precision, p_longitude double precision, p_accuracy_m double precision,
  p_manual boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_prev_sub text := current_setting('request.jwt.claim.sub', true);
  v_prev_claims text := current_setting('request.jwt.claims', true);
  v_result jsonb;
BEGIN
  IF NOT public.mobile_internal_secret_ok(p_sync_secret) THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;
  IF p_account_user_id IS NULL OR p_club_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.club_members m
    WHERE m.id = p_member_id AND m.club_id = p_club_id AND m.status = 'active'
  ) THEN
    RAISE EXCEPTION 'Active club membership required' USING ERRCODE = '42501';
  END IF;
  IF p_booking_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.bookings b WHERE b.id = p_booking_id AND b.club_id = p_club_id
  ) THEN
    RAISE EXCEPTION 'Booking not found at this club' USING ERRCODE = '42501';
  END IF;

  PERFORM set_config('request.jwt.claim.sub', p_account_user_id::text, true);
  PERFORM set_config('request.jwt.claims',
    jsonb_build_object('sub', p_account_user_id, 'role', 'authenticated')::text, true);

  v_result := public.record_booking_observation(
    p_booking_id, p_latitude, p_longitude, p_accuracy_m, COALESCE(p_manual, false));

  PERFORM set_config('request.jwt.claim.sub', COALESCE(v_prev_sub, ''), true);
  PERFORM set_config('request.jwt.claims', COALESCE(v_prev_claims, ''), true);

  RETURN v_result;
END;
$function$;

REVOKE ALL ON FUNCTION public.mobile_my_observation_bookings(text, uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mobile_my_observation_bookings(text, uuid, uuid, uuid) TO anon, service_role;
REVOKE ALL ON FUNCTION public.mobile_record_booking_observation(text, uuid, uuid, uuid, uuid, double precision, double precision, double precision, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mobile_record_booking_observation(text, uuid, uuid, uuid, uuid, double precision, double precision, double precision, boolean) TO anon, service_role;