DO $migration$
DECLARE
  v_definition text;
  v_anchor text;
  v_replacement text;
BEGIN
  -- Add only the three championship labels already used by the web calendar
  -- to the two existing Player booking payloads. No table, function, grant or
  -- filter changes. The owned-booking and tournament-club joins prevent a
  -- supplied composite row from resolving an unrelated or cross-club match.
  v_definition := pg_get_functiondef('public.mobile_booking_row_payload(public.bookings)'::regprocedure);
  v_anchor := $a$'external_id', p_booking.external_id,$a$;
  v_replacement := v_anchor || $r$
    'champ_compact_title', championship_label.compact_title,
    'champ_title', championship_label.full_title,
    'champ_context', championship_label.context,$r$;
  IF strpos(v_definition, v_anchor) = 0 OR strpos(v_definition, $a$'champ_compact_title'$a$) > 0 THEN
    RAISE EXCEPTION 'Unexpected mobile_booking_row_payload definition; championship label fields not added';
  END IF;
  v_definition := replace(v_definition, v_anchor, v_replacement);

  v_anchor := $a$  LEFT JOIN public.club_members opponent ON opponent.id = p_booking.opponent_member_id
  WHERE court.id = p_booking.court_id;$a$;
  v_replacement := $lbl$
  LEFT JOIN public.club_members opponent ON opponent.id = p_booking.opponent_member_id
  LEFT JOIN LATERAL (
    -- Same rules as the web calendar (src/lib/tournaments/booking-label.ts):
    -- member name, else profile name, else the slot placeholder; partners;
    -- byes; tournament name and division label.
    WITH championship AS (
      SELECT
        COALESCE(m.is_bye, false) AS is_bye, m.group_number, t.name AS tournament_name, t.group_labels,
        COALESCE(NULLIF(regexp_replace(pa.name, '^\s+|\s+$', '', 'g'), ''), NULLIF(regexp_replace(fa.name, '^\s+|\s+$', '', 'g'), ''), NULLIF(regexp_replace(m.placeholder_a, '^\s+|\s+$', '', 'g'), '')) AS a_name,
        COALESCE(NULLIF(regexp_replace(pb.name, '^\s+|\s+$', '', 'g'), ''), NULLIF(regexp_replace(fb.name, '^\s+|\s+$', '', 'g'), ''), NULLIF(regexp_replace(m.placeholder_b, '^\s+|\s+$', '', 'g'), '')) AS b_name,
        COALESCE(NULLIF(regexp_replace(paa.name, '^\s+|\s+$', '', 'g'), ''), NULLIF(regexp_replace(faa.name, '^\s+|\s+$', '', 'g'), '')) AS a_partner,
        COALESCE(NULLIF(regexp_replace(pbb.name, '^\s+|\s+$', '', 'g'), ''), NULLIF(regexp_replace(fbb.name, '^\s+|\s+$', '', 'g'), '')) AS b_partner
      FROM public.bookings owned
      JOIN public.club_champs_matches m
        ON m.id = (CASE WHEN owned.external_id ~ '^champ:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}:match:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
          THEN split_part(owned.external_id, ':match:', 2)::uuid END)
       AND m.champ_id = (CASE WHEN owned.external_id ~ '^champ:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}:match:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
          THEN split_part(split_part(owned.external_id, ':match:', 1), ':', 2)::uuid END)
      JOIN public.tournaments t ON t.id = m.champ_id AND t.club_id = owned.club_id
      LEFT JOIN public.club_members pa ON pa.id = m.player_a_member_id
      LEFT JOIN public.profiles fa ON fa.id = pa.user_id
      LEFT JOIN public.club_members pb ON pb.id = m.player_b_member_id
      LEFT JOIN public.profiles fb ON fb.id = pb.user_id
      LEFT JOIN public.club_members paa ON paa.id = m.partner_a_member_id
      LEFT JOIN public.profiles faa ON faa.id = paa.user_id
      LEFT JOIN public.club_members pbb ON pbb.id = m.partner_b_member_id
      LEFT JOIN public.profiles fbb ON fbb.id = pbb.user_id
      WHERE owned.id = p_booking.id
        AND owned.club_id = p_booking.club_id
        AND owned.court_id = p_booking.court_id
        AND owned.external_id IS NOT DISTINCT FROM p_booking.external_id
    ), sides AS (
      SELECT championship.*,
        NULLIF(concat_ws(' / ', a_name, a_partner), '') AS a_full,
        NULLIF(concat_ws(' / ', b_name, b_partner), '') AS b_full,
        NULLIF(concat_ws(' / ', CASE WHEN a_name IS NULL THEN NULL WHEN cardinality(regexp_split_to_array(a_name, '\s+')) <= 1 THEN a_name ELSE upper(left((regexp_split_to_array(a_name, '\s+'))[1], 1)) || '. ' || (regexp_split_to_array(a_name, '\s+'))[cardinality(regexp_split_to_array(a_name, '\s+'))] END, CASE WHEN a_partner IS NULL THEN NULL WHEN cardinality(regexp_split_to_array(a_partner, '\s+')) <= 1 THEN a_partner ELSE upper(left((regexp_split_to_array(a_partner, '\s+'))[1], 1)) || '. ' || (regexp_split_to_array(a_partner, '\s+'))[cardinality(regexp_split_to_array(a_partner, '\s+'))] END), '') AS a_compact,
        NULLIF(concat_ws(' / ', CASE WHEN b_name IS NULL THEN NULL WHEN cardinality(regexp_split_to_array(b_name, '\s+')) <= 1 THEN b_name ELSE upper(left((regexp_split_to_array(b_name, '\s+'))[1], 1)) || '. ' || (regexp_split_to_array(b_name, '\s+'))[cardinality(regexp_split_to_array(b_name, '\s+'))] END, CASE WHEN b_partner IS NULL THEN NULL WHEN cardinality(regexp_split_to_array(b_partner, '\s+')) <= 1 THEN b_partner ELSE upper(left((regexp_split_to_array(b_partner, '\s+'))[1], 1)) || '. ' || (regexp_split_to_array(b_partner, '\s+'))[cardinality(regexp_split_to_array(b_partner, '\s+'))] END), '') AS b_compact,
        CASE
          WHEN group_number IS NULL THEN NULL
          WHEN regexp_replace(COALESCE(group_labels ->> group_number::text, ''), '^\s+|\s+$', '', 'g') = '' THEN 'League ' || group_number
          WHEN regexp_replace(group_labels ->> group_number::text, '^\s+|\s+$', '', 'g') ~ '^\d+$' THEN 'League ' || regexp_replace(group_labels ->> group_number::text, '^\s+|\s+$', '', 'g')
          ELSE regexp_replace(group_labels ->> group_number::text, '^\s+|\s+$', '', 'g')
        END AS division_label
      FROM championship
    ), labels AS (
      SELECT sides.*,
        concat_ws(' · ',
          NULLIF(regexp_replace(COALESCE(NULLIF(tournament_name, ''), 'Tournament'), '^\s+|\s+$', '', 'g'), ''),
          division_label) AS context
      FROM sides
    )
    SELECT
      CASE
        WHEN a_full IS NOT NULL AND b_full IS NOT NULL THEN a_full || ' vs ' || b_full
        WHEN a_full IS NOT NULL AND is_bye THEN a_full || ' (bye)'
        WHEN b_full IS NOT NULL AND is_bye THEN b_full || ' (bye)'
        WHEN a_full IS NOT NULL THEN a_full || ' vs TBD'
        WHEN b_full IS NOT NULL THEN 'TBD vs ' || b_full
        ELSE COALESCE(NULLIF(context, ''), 'Tournament')
      END AS full_title,
      CASE
        WHEN a_compact IS NOT NULL AND b_compact IS NOT NULL THEN a_compact || ' v ' || b_compact
        WHEN a_compact IS NOT NULL AND is_bye THEN a_compact || ' (bye)'
        WHEN b_compact IS NOT NULL AND is_bye THEN b_compact || ' (bye)'
        WHEN a_compact IS NOT NULL THEN a_compact || ' v TBD'
        WHEN b_compact IS NOT NULL THEN 'TBD v ' || b_compact
        ELSE COALESCE(NULLIF(context, ''), 'Tournament')
      END AS compact_title,
      context
    FROM labels
  ) championship_label ON TRUE
  WHERE court.id = p_booking.court_id;$lbl$;
  v_replacement := substr(v_replacement, 2);
  IF strpos(v_definition, v_anchor) = 0 THEN
    RAISE EXCEPTION 'Unexpected mobile_booking_row_payload joins; championship label lookup not added';
  END IF;
  EXECUTE replace(v_definition, v_anchor, v_replacement);

  -- The existing Player home builder has its own booking JSON object. Reuse the
  -- row payload for only these three values; retain every legacy home value,
  -- including its opponent_id fallback, filters, grants and internal-secret gate.
  v_definition := pg_get_functiondef('public.mobile_player_home_payload_base(text,uuid,uuid,date,date)'::regprocedure);
  v_anchor := $a$'external_id',b.external_id,$a$;
  v_replacement := v_anchor || $r$'champ_compact_title',mobile_booking.payload->'champ_compact_title','champ_title',mobile_booking.payload->'champ_title','champ_context',mobile_booking.payload->'champ_context',$r$;
  IF strpos(v_definition, v_anchor) = 0 OR strpos(v_definition, $a$'champ_compact_title'$a$) > 0 THEN
    RAISE EXCEPTION 'Unexpected mobile_player_home_payload_base definition; championship label fields not added';
  END IF;
  v_definition := replace(v_definition, v_anchor, v_replacement);

  v_anchor := 'LEFT JOIN public.club_members opponent ON opponent.id=COALESCE(b.opponent_member_id,b.opponent_id) WHERE b.club_id=p_club_id';
  v_replacement := 'LEFT JOIN public.club_members opponent ON opponent.id=COALESCE(b.opponent_member_id,b.opponent_id) LEFT JOIN LATERAL (SELECT public.mobile_booking_row_payload(b) AS payload) mobile_booking ON TRUE WHERE b.club_id=p_club_id';
  IF strpos(v_definition, v_anchor) = 0 THEN
    RAISE EXCEPTION 'Unexpected mobile_player_home_payload_base booking joins; championship labels not relayed';
  END IF;
  EXECUTE replace(v_definition, v_anchor, v_replacement);
END;
$migration$;
