CREATE OR REPLACE FUNCTION public.club_offline_devices(_club_id uuid)
RETURNS TABLE (label text, is_main_door boolean, offline_since timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT h.label,
         COALESCE(h.device_id = s.shelly_door_device_id, false),
         h.offline_since
  FROM public.club_iot_device_health h
  LEFT JOIN public.club_secrets s ON s.club_id = h.club_id
  WHERE h.club_id = _club_id
    AND h.online IS FALSE
    AND h.offline_since IS NOT NULL
    AND h.last_checked_at > now() - interval '15 minutes'
    AND auth.uid() IS NOT NULL
    AND (public.is_club_member(auth.uid(), _club_id)
         OR public.is_club_admin(auth.uid(), _club_id)
         OR public.is_platform_admin(auth.uid()))
  ORDER BY 2 DESC, h.label;
$$;
REVOKE ALL ON FUNCTION public.club_offline_devices(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.club_offline_devices(uuid) TO authenticated, service_role;