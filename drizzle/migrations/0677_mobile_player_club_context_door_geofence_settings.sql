-- Extend only the existing club projection; preserve the live function body and ACL.
DO $migration$
DECLARE
  target regprocedure := 'public.mobile_player_club_context(text,uuid,uuid)'::regprocedure;
  before_definition text;
  after_definition text;
  before_acl aclitem[];
  before_owner oid;
  anchor text := '''currency_symbol'',COALESCE(v_club.currency_symbol,''R''))';
  replacement text := '''door_geofence_enabled'',v_club.door_geofence_enabled,
      ''door_latitude'',v_club.door_latitude,
      ''door_longitude'',v_club.door_longitude,
      ''door_geofence_radius_m'',v_club.door_geofence_radius_m,
      ''door_button_near_only'',v_club.door_button_near_only,
      ''currency_symbol'',COALESCE(v_club.currency_symbol,''R''))';
BEGIN
  SELECT pg_get_functiondef(oid), proacl, proowner
    INTO before_definition, before_acl, before_owner FROM pg_proc WHERE oid=target;
  IF (length(before_definition)-length(replace(before_definition,anchor,'')))/length(anchor) <> 1 THEN
    RAISE EXCEPTION 'Expected exactly one club projection anchor; refusing to overwrite changed mobile context';
  END IF;
  IF before_definition LIKE '%''door_geofence_enabled''%' OR before_definition LIKE '%''door_latitude''%'
    OR before_definition LIKE '%''door_longitude''%' OR before_definition LIKE '%''door_geofence_radius_m''%'
    OR before_definition LIKE '%''door_button_near_only''%' THEN
    RAISE EXCEPTION 'Door settings already present; review existing projection before applying';
  END IF;
  EXECUTE replace(before_definition,anchor,replacement);
  SELECT pg_get_functiondef(oid) INTO after_definition FROM pg_proc WHERE oid=target;
  IF replace(after_definition,replacement,anchor) IS DISTINCT FROM before_definition THEN
    RAISE EXCEPTION 'Unexpected mobile context definition change';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_proc WHERE oid=target AND
      (proacl IS DISTINCT FROM before_acl OR proowner IS DISTINCT FROM before_owner)) THEN
    RAISE EXCEPTION 'Mobile context permissions changed unexpectedly';
  END IF;
END;
$migration$;