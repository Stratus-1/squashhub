-- Additive: every existing slot row of mobile_booking_availability gains the booking member's server-derived
-- lightFeePerHour and currency. Same source as the web's memberLightFeePerHour / booking_rules_for_member:
-- the member's membership-type rule for peak or normal hours, else the club standard, never below 0, and 0
-- where the club has no SquashHub lights. Availability decisions and authorization are not touched.
DO $migration$
DECLARE
  v_definition text;
  v_anchor text := '''startTime'', to_char(g.t,''HH24:MI''), ''available'', status.open, ''reason'', status.reason) ORDER BY g.t)';
BEGIN
  SELECT pg_catalog.pg_get_functiondef('public.mobile_booking_availability(text,uuid,uuid,date)'::regprocedure) INTO v_definition;
  IF position('lightFeePerHour' IN v_definition) > 0 THEN
    RAISE EXCEPTION 'mobile_booking_availability already returns lightFeePerHour';
  END IF;
  IF position(v_anchor IN v_definition) = 0
     OR position(v_anchor IN substr(v_definition, position(v_anchor IN v_definition) + 1)) > 0 THEN
    RAISE EXCEPTION 'Unexpected mobile_booking_availability slot payload';
  END IF;
  v_definition := replace(v_definition, v_anchor,
    '''startTime'', to_char(g.t,''HH24:MI''), ''available'', status.open, ''reason'', status.reason, '
    || '''lightFeePerHour'', CASE WHEN COALESCE(v_club.lights_integration_enabled, false) THEN GREATEST(0, COALESCE('
    || 'CASE WHEN g.peak_slot THEN (public._booking_category_rule(p_member_id)).peak_light_fee_per_hour '
    || 'ELSE (public._booking_category_rule(p_member_id)).normal_light_fee_per_hour END, v_club.light_fee_per_hour, 0)) ELSE 0 END, '
    || '''currency'', COALESCE(v_club.currency_symbol,''R'')) ORDER BY g.t)');
  EXECUTE v_definition;
END
$migration$;