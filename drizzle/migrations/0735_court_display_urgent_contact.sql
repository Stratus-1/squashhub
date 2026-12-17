ALTER TABLE public.clubs ADD COLUMN IF NOT EXISTS court_display_contact_member_id uuid REFERENCES public.club_members(id) ON DELETE SET NULL;
COMMENT ON COLUMN public.clubs.court_display_contact_member_id IS
  'Member whose name and telephone number the public court display page shows under "Urgent queries". NULL = no line.';
CREATE INDEX IF NOT EXISTS clubs_court_display_contact_member_idx ON public.clubs (court_display_contact_member_id) WHERE court_display_contact_member_id IS NOT NULL;

UPDATE public.clubs c SET court_display_contact_member_id = m.id
  FROM public.club_members m
 WHERE m.club_id = c.id AND c.court_display_contact_member_id IS NULL
   AND m.id IN ('815bf120-6261-4455-b9ad-837313233a88', '67f0d234-cf15-4ec7-81e6-891f5d614a26');

CREATE OR REPLACE FUNCTION public.court_display_board(_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _club uuid; _today date := (now() AT TIME ZONE 'Africa/Johannesburg')::date; _res jsonb;
BEGIN
  SELECT club_id INTO _club FROM court_display_tokens WHERE token = _token AND revoked_at IS NULL;
  IF _club IS NULL THEN RETURN NULL; END IF;
  SELECT jsonb_build_object(
    'club', (SELECT jsonb_build_object('name', c.name, 'logo_url', c.logo_url, 'slot_minutes', c.booking_slot_minutes, 'open_time', c.booking_open_time, 'last_slot_time', c.booking_last_slot_time,
      'peak_weekday_start', c.peak_weekday_start, 'peak_weekday_end', c.peak_weekday_end,
      'peak_weekend_start', c.peak_weekend_start, 'peak_weekend_end', c.peak_weekend_end,
      'peak_day_overrides', c.peak_day_overrides) FROM clubs c WHERE c.id = _club),
    -- The club's chosen urgent-queries contact: name and telephone number only.
    'contact', (SELECT jsonb_build_object('name', x.name, 'phone', btrim(x.phone))
                  FROM clubs c JOIN club_members x ON x.id = c.court_display_contact_member_id AND x.club_id = c.id
                 WHERE c.id = _club AND COALESCE(x.status::text, 'active') = 'active' AND NULLIF(btrim(x.phone), '') IS NOT NULL),
    'date', _today,
    'courts', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', id, 'name', name) ORDER BY name, id) FROM courts WHERE club_id = _club AND COALESCE(active,true) AND NOT COALESCE(is_external,false)), '[]'::jsonb),
    'bookings', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'court_id', b.court_id, 'start', b.start_time, 'end', b.end_time, 'type', b.booking_type,
        -- Full player names, as the club's members see them on the booking grid.
        'label', COALESCE(ev.title, NULLIF(b.ops_purpose,''),
          NULLIF(concat_ws(' vs ',
            NULLIF(regexp_replace(trim(COALESCE(m.name, b.external_booker_name, b.guest_name,'')), '\s+', ' ', 'g'),''),
            NULLIF(regexp_replace(trim(COALESCE(o.name,'')), '\s+', ' ', 'g'),'')),''), 'Booked')
      ) ORDER BY b.start_time)
      FROM bookings b
      LEFT JOIN club_members m ON m.id = b.club_member_id
      LEFT JOIN club_members o ON o.id = b.opponent_member_id
      LEFT JOIN club_events ev ON ev.id = b.event_id
      WHERE b.club_id = _club AND b.date = _today AND b.status <> 'cancelled'), '[]'::jsonb)
  ) INTO _res;
  RETURN _res;
END $function$;