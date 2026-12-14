CREATE OR REPLACE FUNCTION public.club_offline_devices(_club_id uuid)
RETURNS TABLE (label text, is_main_door boolean, offline_since timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT h.label,
         COALESCE(h.device_id = s.shelly_door_device_id, false),
         h.offline_since
  FROM public.club_iot_device_health h
  LEFT JOIN public.club_secrets s ON s.club_id = h.club_id
  LEFT JOIN LATERAL (
    SELECT d.category
    FROM public.club_devices d
    WHERE d.club_id = h.club_id
      AND d.shelly_device_id = h.device_id
    ORDER BY d.id
    LIMIT 1
  ) d ON true
  WHERE h.club_id = _club_id
    AND h.online IS FALSE
    AND h.offline_since IS NOT NULL
    AND h.last_checked_at > now() - interval '15 minutes'
    AND auth.uid() IS NOT NULL
    AND (public.is_club_member(auth.uid(), _club_id)
         OR public.is_club_admin(auth.uid(), _club_id)
         OR public.is_platform_admin(auth.uid()))
    AND CASE
      WHEN COALESCE(h.device_id = s.shelly_door_device_id, false) OR d.category = 'access'
        THEN public.club_has_capability(_club_id, 'access_control')
      WHEN d.category = 'lights' OR h.label ILIKE '%lights%'
        THEN public.club_has_capability(_club_id, 'lights')
      ELSE true
    END
  ORDER BY 2 DESC, h.label;
$$;

REVOKE ALL ON FUNCTION public.club_offline_devices(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.club_offline_devices(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_club_member_config(_club_id uuid)
RETURNS TABLE(club_id uuid, access_control_type text, relay_device_type text, ble_fallback_enabled boolean, shelly_door_ble_mac text, shelly_ble_control_password text, shelly_door_channel integer, shelly_door_pulse_ms integer, bank_name text, bank_account_name text, bank_account_number text, bank_branch_code text, bank_reference text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  WITH blocked AS (
    SELECT (public.member_access_blocked(auth.uid(), _club_id, NULL)
            AND NOT public.is_club_admin(auth.uid(), _club_id)) AS b
  )
  SELECT s.club_id,
         CASE WHEN public.club_has_capability(_club_id, 'access_control')
           THEN s.access_control_type::text ELSE 'none' END,
         s.relay_device_type::text,
         CASE WHEN blocked.b THEN false ELSE s.ble_fallback_enabled END,
         CASE WHEN blocked.b OR NOT public.club_has_capability(_club_id, 'access_control')
           THEN NULL ELSE s.shelly_door_ble_mac END,
         CASE WHEN blocked.b OR NOT public.club_has_capability(_club_id, 'access_control')
           THEN NULL ELSE s.shelly_ble_control_password END,
         s.shelly_door_channel,
         s.shelly_door_pulse_ms,
         s.bank_name,
         s.bank_account_name,
         s.bank_account_number,
         s.bank_branch_code,
         s.bank_reference
  FROM public.club_secrets s, blocked
  WHERE s.club_id = _club_id
    AND EXISTS (
      SELECT 1 FROM public.club_members cm
      WHERE cm.club_id = s.club_id AND cm.user_id = auth.uid()
    );
$$;

REVOKE ALL ON FUNCTION public.get_club_member_config(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_club_member_config(uuid) TO authenticated, service_role;