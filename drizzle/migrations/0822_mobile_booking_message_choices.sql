-- Player app bookings: the member's own choice of booking messages (source only).
--
-- Authority stays with migrations 0786-0789:
--   * public._booking_message_options(club)   - what the club offers, who pays, the rates;
--   * trigger zz_booking_message_choices      - cleans the chosen channels against the club's
--     switches and stamps payer + rate on bookings.message_choices from the club settings;
--   * booking_message_wake_selected / wake_booking_confirmation / booking-confirmation /
--     booking reminders / booking_message_charge_on_sent - the only send and charge path.
--
-- This migration adds two internal-secret Player bridges and nothing else:
--   1. mobile_booking_message_options      - read-only, the same projection the web gets
--      from booking_message_options.
--   2. mobile_booking_create_with_messages - sets app.booking_message_choices for this
--      transaction only (exactly as the QR overload of court_qr_booking_book does) and then
--      calls the existing mobile_booking_create writer once.
--
-- A separate name is used on purpose: a 14-argument overload of mobile_booking_create with
-- defaults would make every old 12-argument Player call ambiguous. mobile_booking_create,
-- its signature and its grants are not touched.
--
-- No table, column, trigger, web function, message send or account entry is added here.
-- Payer and rates are never an input: the 0786 trigger reads them from the club.

CREATE FUNCTION public.mobile_booking_message_options(p_sync_secret text, p_club_id uuid, p_member_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.mobile_internal_secret_ok(p_sync_secret) THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;
  -- The verified selected member is a row of exactly the selected club (same test as the
  -- other mobile booking routes; no extra status rule).
  IF p_club_id IS NULL OR p_member_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.club_members m
    WHERE m.id = p_member_id
      AND m.club_id = p_club_id) THEN
    RAISE EXCEPTION 'Member does not belong to selected club' USING ERRCODE = '42501';
  END IF;
  -- Exactly what booking_message_options(_club) returns to a signed-in club member.
  RETURN public._booking_message_options(p_club_id);
END;
$function$;

REVOKE ALL ON FUNCTION public.mobile_booking_message_options(text, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mobile_booking_message_options(text, uuid, uuid) TO anon, service_role;

CREATE FUNCTION public.mobile_booking_create_with_messages(
  p_sync_secret text, p_club_id uuid, p_member_id uuid, p_court_id integer, p_date date,
  p_start_time time without time zone, p_duration_minutes integer,
  p_opponent_member_id uuid DEFAULT NULL::uuid, p_is_friendly boolean DEFAULT true,
  p_lights_requested boolean DEFAULT false, p_light_fee_split text DEFAULT 'booker'::text,
  p_guest_name text DEFAULT NULL::text,
  p_confirmation_channels text[] DEFAULT NULL::text[],
  p_reminder_channels text[] DEFAULT NULL::text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_choices jsonb;
  v_previous text;
  v_result jsonb;
  v_saved jsonb;
BEGIN
  IF NOT public.mobile_internal_secret_ok(p_sync_secret) THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;
  IF p_club_id IS NULL OR p_member_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.club_members m
    WHERE m.id = p_member_id
      AND m.club_id = p_club_id) THEN
    RAISE EXCEPTION 'Member does not belong to selected club' USING ERRCODE = '42501';
  END IF;

  -- Both arrays omitted = no member choice: the setting is left alone and the booking is
  -- saved exactly as mobile_booking_create saves it today (message_choices stays NULL and
  -- the club's own channels apply).
  -- An empty array is a real choice ("none of these") and is passed on as [].
  -- One array without the other is passed on as it is; the 0786 trigger refuses it with
  -- its own message ("Choose confirmation and reminder channels separately").
  IF p_confirmation_channels IS NOT NULL OR p_reminder_channels IS NOT NULL THEN
    v_choices := jsonb_strip_nulls(jsonb_build_object(
      'confirmation', to_jsonb(p_confirmation_channels),
      'reminder', to_jsonb(p_reminder_channels)));
    v_previous := current_setting('app.booking_message_choices', true);
    PERFORM set_config('app.booking_message_choices', v_choices::text, true);
  END IF;

  -- The one writer. Every booking rule, the GoBook handling and the confirmation wake stay there.
  v_result := public.mobile_booking_create(
    p_sync_secret, p_club_id, p_member_id, p_court_id, p_date, p_start_time, p_duration_minutes,
    p_opponent_member_id, p_is_friendly, p_lights_requested, p_light_fee_split, p_guest_name);

  IF v_choices IS NOT NULL THEN
    PERFORM set_config('app.booking_message_choices', COALESCE(v_previous, ''), true);
  END IF;

  -- Read back what the 0786 trigger saved (cleaned channels, payer and rate snapshot); NULL
  -- when no choice was sent.
  SELECT b.message_choices INTO v_saved
  FROM public.bookings b
  WHERE b.id = NULLIF(v_result->>'bookingId', '')::uuid
    AND b.club_id = p_club_id;

  RETURN v_result || jsonb_build_object('messageChoices', v_saved);
END;
$function$;

REVOKE ALL ON FUNCTION public.mobile_booking_create_with_messages(text, uuid, uuid, integer, date, time without time zone, integer, uuid, boolean, boolean, text, text, text[], text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mobile_booking_create_with_messages(text, uuid, uuid, integer, date, time without time zone, integer, uuid, boolean, boolean, text, text, text[], text[]) TO anon, service_role;
