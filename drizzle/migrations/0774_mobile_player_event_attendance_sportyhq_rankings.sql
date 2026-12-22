-- Add player-safe event attendance summaries and existing SportyHQ standings
-- to the mobile RPCs. This reuses existing RSVP and SportyHQ tables only.
--
-- Event response addition:
--   attendance: {
--     scope: 'occurrence' | 'series', invitedCount, confirmedCount,
--     declinedCount, confirmedMembers: [{memberId,name}],
--     declinedMembers: [{memberId,name}]
--   }
-- Recurring events use only the next scheduled occurrence's RSVP overrides,
-- falling back to the event-level invitation rows. One-off events use series
-- RSVP rows. Only active members belonging to the requested club are exposed.
--
-- Competition response addition under rankings.sportyHq:
--   profileRankings: existing sportyhq_profiles.rankings rows with fetch time;
--   memberOrganisationRanks: existing matched club roster rank rows scoped to
--   the exact selected club member and club. The staged source has no
--   authoritative association/national scope marker for these ranks, so the
--   response preserves the source organisation instead of relabelling a rank.

ALTER FUNCTION public.mobile_player_home_payload(text, uuid, uuid, date, date)
  RENAME TO mobile_player_home_payload_attendance_base;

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
  v_events jsonb := '[]'::jsonb;
BEGIN
  -- The existing base RPC validates the internal secret and club/member pair.
  v_payload := public.mobile_player_home_payload_attendance_base(
    p_sync_secret, p_club_id, p_member_id, p_from, p_to
  );

  SELECT COALESCE(jsonb_agg(
    ev || jsonb_build_object(
      'attendance', jsonb_build_object(
        'scope', CASE WHEN NULLIF(ev #>> '{occurrence,id}', '') IS NULL THEN 'series' ELSE 'occurrence' END,
        'invitedCount', COALESCE(att.invited_count, 0),
        'confirmedCount', COALESCE(att.confirmed_count, 0),
        'declinedCount', COALESCE(att.declined_count, 0),
        'confirmedMembers', COALESCE(att.confirmed_members, '[]'::jsonb),
        'declinedMembers', COALESCE(att.declined_members, '[]'::jsonb)
      )
    ) ORDER BY ev->>'nextDate', ev->>'startTime', ev->>'title', ev->>'id'
  ), '[]'::jsonb)
  INTO v_events
  FROM jsonb_array_elements(COALESCE(v_payload->'events', '[]'::jsonb)) AS event_row(ev)
  LEFT JOIN LATERAL (
    SELECT
      count(*) FILTER (WHERE effective.status = 'invited') AS invited_count,
      count(*) FILTER (WHERE effective.status = 'confirmed') AS confirmed_count,
      count(*) FILTER (WHERE effective.status = 'declined') AS declined_count,
      COALESCE(jsonb_agg(jsonb_build_object('memberId', effective.member_id, 'name', effective.name)
        ORDER BY lower(effective.name), effective.member_id)
        FILTER (WHERE effective.status = 'confirmed'), '[]'::jsonb) AS confirmed_members,
      COALESCE(jsonb_agg(jsonb_build_object('memberId', effective.member_id, 'name', effective.name)
        ORDER BY lower(effective.name), effective.member_id)
        FILTER (WHERE effective.status = 'declined'), '[]'::jsonb) AS declined_members
    FROM (
      SELECT member.id AS member_id, member.name,
             COALESCE(instance_rsvp.status, series_rsvp.status) AS status
      FROM public.club_event_rsvps series_rsvp
      JOIN public.club_members member
        ON member.id = series_rsvp.club_member_id
       AND member.club_id = p_club_id
       AND NOT COALESCE(member.is_pending_approval, false)
       AND lower(COALESCE(member.status::text, '')) NOT IN ('resigned', 'cancelled', 'rejected', 'archived')
      LEFT JOIN public.club_event_instance_rsvps instance_rsvp
        ON instance_rsvp.instance_id = NULLIF(ev #>> '{occurrence,id}', '')::uuid
       AND instance_rsvp.club_member_id = series_rsvp.club_member_id
      WHERE series_rsvp.event_id = NULLIF(ev->>'id', '')::uuid
        AND series_rsvp.status <> 'left'
        AND COALESCE(instance_rsvp.status, series_rsvp.status) <> 'left'
    ) effective
  ) att ON true;

  RETURN jsonb_set(v_payload, '{events}', v_events, true);
END;
$function$;

REVOKE ALL ON FUNCTION public.mobile_player_home_payload_attendance_base(text, uuid, uuid, date, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mobile_player_home_payload_attendance_base(text, uuid, uuid, date, date) TO service_role;
REVOKE ALL ON FUNCTION public.mobile_player_home_payload(text, uuid, uuid, date, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mobile_player_home_payload(text, uuid, uuid, date, date) TO anon, authenticated, service_role;

ALTER FUNCTION public.mobile_player_competition_payload(text, uuid, uuid)
  RENAME TO mobile_player_competition_payload_sportyhq_base;

CREATE FUNCTION public.mobile_player_competition_payload(
  p_sync_secret text,
  p_club_id uuid,
  p_member_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_payload jsonb;
  v_sportyhq jsonb;
  v_person_id uuid;
BEGIN
  -- Base RPC verifies the internal secret and selected club membership first.
  v_payload := public.mobile_player_competition_payload_sportyhq_base(
    p_sync_secret, p_club_id, p_member_id
  );
  SELECT cm.person_id INTO v_person_id
    FROM public.club_members cm
   WHERE cm.id = p_member_id AND cm.club_id = p_club_id;

  SELECT jsonb_build_object(
    'profileRankings', COALESCE((
      SELECT jsonb_build_object(
        'fetchedAt', profile.fetched_at,
        'rows', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'label', ranking->>'label',
              'system', ranking->>'system',
              'rank', CASE WHEN ranking->>'position' ~ '^[0-9]+$' THEN (ranking->>'position')::integer END,
              'points', CASE WHEN ranking->>'points' ~ '^[0-9]+$' THEN (ranking->>'points')::integer END,
              'people', CASE WHEN ranking->>'people' ~ '^[0-9]+$' THEN (ranking->>'people')::integer END
            ) ORDER BY ranking->>'label'
          )
          FROM jsonb_array_elements(CASE WHEN jsonb_typeof(profile.rankings) = 'array' THEN profile.rankings ELSE '[]'::jsonb END) AS ranking_row(ranking)
        ), '[]'::jsonb)
      )
      FROM public.sportyhq_profiles profile
      WHERE profile.club_member_id = p_member_id
         OR (v_person_id IS NOT NULL AND profile.person_id = v_person_id)
      ORDER BY (profile.club_member_id = p_member_id) DESC NULLS LAST, profile.fetched_at DESC
      LIMIT 1
    ), jsonb_build_object('fetchedAt', NULL, 'rows', '[]'::jsonb)),
    'memberOrganisationRanks', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'organisationId', org.id, 'label', org.name,
        'organisationKind', org.kind, 'parentOrganisationId', org.parent_org_id,
        'rankingSlug', member.ranking_slug, 'rank', member.rank_position,
        'points', member.rank_points, 'confidence', member.rank_confidence,
        'updatedAt', member.last_seen_at
      ) ORDER BY member.rank_position NULLS LAST, lower(org.name), member.ranking_slug)
      FROM public.sportyhq_org_members member
      JOIN public.sportyhq_orgs org
        ON org.id = member.org_id
       AND org.kind = 'club'
       AND org.matched_club_id = p_club_id
      WHERE member.matched_club_member_id = p_member_id
    ), '[]'::jsonb)
  ) INTO v_sportyhq;

  RETURN jsonb_set(
    v_payload,
    '{rankings}',
    COALESCE(v_payload->'rankings', '{}'::jsonb) || jsonb_build_object('sportyHq', v_sportyhq),
    true
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.mobile_player_competition_payload_sportyhq_base(text, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mobile_player_competition_payload_sportyhq_base(text, uuid, uuid) TO service_role;
REVOKE ALL ON FUNCTION public.mobile_player_competition_payload(text, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mobile_player_competition_payload(text, uuid, uuid) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
