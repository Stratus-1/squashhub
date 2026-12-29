-- Android Player: the member questions and profile completion the website already asks,
-- reached by the Firebase Player API (publishable key + internal secret, no end-user JWT).
--
-- No tables. No new rules. Every answer is saved by the existing web function, called as the
-- member's own login (same adapter pattern as 0717 mobile_record_booking_observation and
-- mobile_slot_watch_set), so its own checks keep deciding:
--   event reply        -> my_event_invitation_reply   (only the invited player, open occurrence)
--   league week answer -> respond_league_week_availability
--   league interest    -> set_league_interest
--   date of birth      -> member_birth_date_set       (fill only: p_replace = false, as the web gate)
--   reads              -> my_event_invitations, member_league_status, member_birth_date_get
-- The wrappers only NARROW those functions:
--   * the internal secret must pass mobile_internal_secret_ok;
--   * the selected member must be an active member of the selected club;
--   * a write needs the session's login to be that member's own login. An administrator who is
--     looking at another member (view-as) reads an empty question list and can save nothing;
--   * a family answer is taken only for a member of the SAME club on the SAME login. A person
--     with a login of their own is answered by nobody else. The captain / admin / league-manager
--     branches of the web functions are therefore not reachable from the Player app;
--   * a league week answer is taken only for the club's current or next league week.
-- "Answer later" is not a server call on the website and has none here: nothing is saved.
--
-- Name / phone / gender: the website saves these with the member's own row update (RLS policy
-- "Club admins can update members" + club_members_guard_self_fields). There is no web function
-- for it, so mobile_player_profile_completion_save runs that same single-row update as the
-- member's own login, repeats the policy's test, and touches those three columns only.
-- Member number, address, ID number, fee category and league numbers are not in this contract.

-- Internal: validates the Player API scope. Returns whether the login owns the selected member
-- and the member the call is about.
CREATE FUNCTION public.mobile_player_question_scope(
  p_sync_secret text, p_account_user_id uuid, p_club_id uuid, p_member_id uuid,
  p_target_member_id uuid, p_write boolean)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_user uuid;
  v_owner boolean;
  v_target uuid := COALESCE(p_target_member_id, p_member_id);
BEGIN
  IF NOT public.mobile_internal_secret_ok(p_sync_secret) THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;
  IF p_account_user_id IS NULL OR p_club_id IS NULL OR p_member_id IS NULL THEN
    RAISE EXCEPTION 'Active club membership required' USING ERRCODE = '42501';
  END IF;
  SELECT m.user_id INTO v_user FROM public.club_members m
   WHERE m.id = p_member_id AND m.club_id = p_club_id AND m.status = 'active';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active club membership required' USING ERRCODE = '42501';
  END IF;
  v_owner := COALESCE(v_user = p_account_user_id, false);
  IF COALESCE(p_write, true) AND NOT v_owner THEN
    RAISE EXCEPTION 'Read-only: only the member''s own login can answer' USING ERRCODE = '42501';
  END IF;
  IF v_target <> p_member_id AND (NOT v_owner OR NOT EXISTS (
    SELECT 1 FROM public.club_members t
    WHERE t.id = v_target AND t.club_id = p_club_id AND t.user_id = p_account_user_id
  )) THEN
    RAISE EXCEPTION 'That person is not on this login at this club' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object('owner', v_owner, 'target', v_target);
END;
$function$;

-- Internal: the club's current league week start (Johannesburg date), as the website's
-- useLeagueWeekAvailability and FillUpLeaguesTab work it out. Default start day: Wednesday.
CREATE FUNCTION public.mobile_player_league_week_start(p_club_id uuid)
RETURNS date
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN w.start > w.today THEN w.start - 7 ELSE w.start END
  FROM (
    SELECT t.today,
           t.today - ((extract(dow FROM t.today)::int + 6) % 7)
             + ((COALESCE(c.league_week_start_dow, 3) + 6) % 7) AS start
    FROM public.clubs c,
         LATERAL (SELECT (now() AT TIME ZONE 'Africa/Johannesburg')::date AS today) t
    WHERE c.id = p_club_id
  ) w;
$function$;

-- 1. What everyone on this login still has to answer at the selected club (read only).
CREATE FUNCTION public.mobile_player_questions_payload(
  p_sync_secret text, p_account_user_id uuid, p_club_id uuid, p_member_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_prev_sub text := current_setting('request.jwt.claim.sub', true);
  v_prev_claims text := current_setting('request.jwt.claims', true);
  v_scope jsonb;
  v_club public.clubs%ROWTYPE;
  v_today date := (now() AT TIME ZONE 'Africa/Johannesburg')::date;
  v_week date;
  v_next date;
  v_events_on boolean;
  v_leagues_on boolean;
  v_blocks jsonb;
  v_upcoming boolean := false;
  v_any boolean := false;
  v_people jsonb := '[]'::jsonb;
  v_person record;
  v_blocked boolean;
  v_status jsonb;
  v_events jsonb;
  v_weeks jsonb;
  v_player boolean;
  v_msg_week boolean;
  v_msg_next boolean;
BEGIN
  v_scope := public.mobile_player_question_scope(p_sync_secret, p_account_user_id, p_club_id, p_member_id, NULL, false);
  SELECT * INTO v_club FROM public.clubs c WHERE c.id = p_club_id;

  -- View-as, or an association tenant: the website asks nobody.
  IF NOT (v_scope->>'owner')::boolean OR v_club.tenant_type = 'association' THEN
    RETURN jsonb_build_object('readOnly', NOT (v_scope->>'owner')::boolean, 'clubId', p_club_id,
      'selectedMemberId', p_member_id, 'people', '[]'::jsonb);
  END IF;

  -- Module switches fail open, like the existing Player events payload.
  v_events_on := NOT EXISTS (SELECT 1 FROM public.club_capabilities cc WHERE cc.club_id = p_club_id)
    OR EXISTS (SELECT 1 FROM public.club_capabilities cc WHERE cc.club_id = p_club_id AND cc.capability = 'events' AND cc.enabled);
  v_leagues_on := NOT EXISTS (SELECT 1 FROM public.club_capabilities cc WHERE cc.club_id = p_club_id)
    OR EXISTS (SELECT 1 FROM public.club_capabilities cc WHERE cc.club_id = p_club_id AND cc.capability = 'leagues' AND cc.enabled);
  -- What a suspended membership loses; the club's own list, everything when it has none.
  v_blocks := COALESCE(to_jsonb(v_club)->'suspension_rules'->'blocks', '["league","events"]'::jsonb);

  v_week := public.mobile_player_league_week_start(p_club_id);
  v_next := v_week + 7;
  IF v_leagues_on THEN
    -- Does the club still have a league game coming up this week, or any game this week at all?
    SELECT COALESCE(bool_or(f.fixture_date >= v_today AND f.status IN ('scheduled','postponed','pending','confirmed')), false),
           COALESCE(bool_or(f.fixture_date >= v_week), false)
      INTO v_upcoming, v_any
      FROM public.platform_league_fixtures f
     WHERE f.fixture_date <= v_week + 6
       AND f.association_id IN (
         SELECT COALESCE(la.platform_association_id, la.id)
         FROM public.leagues l JOIN public.league_associations la ON la.id = l.association_id
         WHERE l.club_id = p_club_id);
  END IF;

  PERFORM set_config('request.jwt.claim.sub', p_account_user_id::text, true);
  PERFORM set_config('request.jwt.claims',
    jsonb_build_object('sub', p_account_user_id, 'role', 'authenticated')::text, true);

  -- Everyone on this login at this club, the selected person first; two profiles of one person once.
  FOR v_person IN
    SELECT x.* FROM (
      SELECT m.id, m.name, m.joined_at, m.is_pending_approval, m.status, m.suspension_manual, m.suspension_status,
             row_number() OVER (PARTITION BY COALESCE(m.person_id, m.id)
                                ORDER BY (m.id = p_member_id) DESC, m.joined_at, m.id) AS rn
      FROM public.club_members m
      WHERE m.club_id = p_club_id AND m.user_id = p_account_user_id
    ) x WHERE x.rn = 1
    ORDER BY (x.id = p_member_id) DESC, x.joined_at, x.id
  LOOP
    v_status := NULL; v_events := '[]'::jsonb; v_weeks := '[]'::jsonb;
    -- An unapproved application is asked nothing.
    IF NOT COALESCE(v_person.is_pending_approval, false) THEN
      v_blocked := v_person.status::text IN ('suspended','resigned')
        OR (COALESCE(v_person.suspension_manual, false) AND v_person.suspension_status::text IN ('suspended','manual_hold'));

      v_status := public.member_league_status(v_person.id);

      IF v_events_on AND NOT (v_blocked AND v_blocks ? 'events') THEN
        WITH inv AS MATERIALIZED (SELECT * FROM public.my_event_invitations(v_person.id))
        SELECT COALESCE(jsonb_agg(jsonb_build_object(
                 'eventId', i.event_id, 'instanceId', i.instance_id, 'clubId', i.club_id, 'clubName', i.club_name,
                 'title', i.title, 'description', i.description, 'eventDate', i.event_date,
                 'startTime', i.start_time, 'endTime', i.end_time, 'status', i.status,
                 'invitationMemberId', i.invitation_member_id, 'guest', i.guest_id IS NOT NULL,
                 'canReply', i.can_reply, 'repeats', COALESCE(ce.recurrence <> 'once', false),
                 -- Unanswered and open. One that repeats asks from four days before each date.
                 'ask', i.can_reply AND i.status NOT IN ('confirmed','declined','left')
                   AND (COALESCE(ce.recurrence, 'once') = 'once' OR (
                     now() >= (i.event_date::timestamp AT TIME ZONE 'Africa/Johannesburg') - interval '4 days'
                     AND now() < ((i.event_date + i.start_time) AT TIME ZONE 'Africa/Johannesburg')))
               ) ORDER BY i.event_date, i.start_time, i.event_id), '[]'::jsonb)
          INTO v_events
          FROM inv i
          LEFT JOIN public.club_events ce ON ce.id = i.event_id
         -- This person's own invitation wins over another profile of the same person.
         WHERE i.invitation_member_id = v_person.id OR NOT EXISTS (
           SELECT 1 FROM inv o WHERE o.invitation_member_id = v_person.id
             AND o.event_id = i.event_id AND o.instance_id IS NOT DISTINCT FROM i.instance_id);
      END IF;

      IF v_leagues_on AND NOT (v_blocked AND v_blocks ? 'league') THEN
        -- Only a team registration or an active affiliation makes a league player.
        v_player := EXISTS (SELECT 1 FROM public.member_league_registrations r WHERE r.club_member_id = v_person.id)
          OR EXISTS (SELECT 1 FROM public.member_association_affiliations a WHERE a.club_member_id = v_person.id AND a.active);
        -- The club's own message asks too, read or not.
        SELECT COALESCE(bool_or(n.data->>'week_start_date' = v_week::text), false),
               COALESCE(bool_or(n.data->>'week_start_date' = v_next::text), false)
          INTO v_msg_week, v_msg_next
          FROM public.notifications n
         WHERE n.type = 'league_availability' AND n.club_member_id = v_person.id
           AND n.data->>'week_start_date' IN (v_week::text, v_next::text);
        SELECT jsonb_agg(jsonb_build_object(
                 'weekStart', w.from_date, 'weekEnd', w.from_date + 6, 'current', w.is_current, 'asked', w.asked,
                 'answer', CASE
                   WHEN EXISTS (SELECT 1 FROM public.league_week_availability y WHERE y.club_id = p_club_id
                                AND y.club_member_id = v_person.id AND y.week_start_date = w.from_date) THEN 'available'
                   WHEN EXISTS (SELECT 1 FROM public.league_week_unavailability u WHERE u.club_id = p_club_id
                                AND u.club_member_id = v_person.id AND u.week_start_date = w.from_date) THEN 'unavailable'
                 END) ORDER BY w.from_date)
          INTO v_weeks
          FROM (VALUES
            (v_week, true, (v_player AND v_upcoming) OR (NOT v_any AND v_msg_week)),
            (v_next, false, v_msg_next)
          ) AS w(from_date, is_current, asked);
      END IF;
    END IF;

    v_people := v_people || jsonb_build_array(jsonb_build_object(
      'memberId', v_person.id, 'name', v_person.name, 'selected', v_person.id = p_member_id,
      'leagueInterest', CASE WHEN v_status IS NULL THEN NULL ELSE jsonb_build_object(
        'due', COALESCE((v_status->>'interest_confirmation_due')::boolean, false),
        'season', v_status->'interest_season',
        'interested', COALESCE((v_status->>'interested')::boolean, false),
        'answeredSeason', v_status->'interest_response_season',
        'inTeam', COALESCE((v_status->>'active')::boolean, false)) END,
      'leagueWeeks', COALESCE(v_weeks, '[]'::jsonb),
      'eventInvitations', v_events));
  END LOOP;

  PERFORM set_config('request.jwt.claim.sub', COALESCE(v_prev_sub, ''), true);
  PERFORM set_config('request.jwt.claims', COALESCE(v_prev_claims, ''), true);

  RETURN jsonb_build_object('readOnly', false, 'clubId', p_club_id, 'selectedMemberId', p_member_id,
    'leagueWeekStart', v_week, 'people', v_people);
END;
$function$;

-- 2. Reply to an event invitation (Confirm / Decline) through my_event_invitation_reply.
CREATE FUNCTION public.mobile_player_event_invitation_reply(
  p_sync_secret text, p_account_user_id uuid, p_club_id uuid, p_member_id uuid,
  p_target_member_id uuid, p_event_id uuid, p_instance_id uuid, p_status text)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_prev_sub text := current_setting('request.jwt.claim.sub', true);
  v_prev_claims text := current_setting('request.jwt.claims', true);
  v_target uuid;
  v_result jsonb;
BEGIN
  v_target := (public.mobile_player_question_scope(p_sync_secret, p_account_user_id, p_club_id, p_member_id, p_target_member_id, true)->>'target')::uuid;
  IF p_event_id IS NULL THEN RAISE EXCEPTION 'Invitation closed or unavailable'; END IF;

  PERFORM set_config('request.jwt.claim.sub', p_account_user_id::text, true);
  PERFORM set_config('request.jwt.claims',
    jsonb_build_object('sub', p_account_user_id, 'role', 'authenticated')::text, true);

  v_result := public.my_event_invitation_reply(v_target, p_event_id, p_instance_id, p_status);

  PERFORM set_config('request.jwt.claim.sub', COALESCE(v_prev_sub, ''), true);
  PERFORM set_config('request.jwt.claims', COALESCE(v_prev_claims, ''), true);

  RETURN jsonb_build_object('status', v_result->'status', 'eventId', v_result->'event_id',
    'instanceId', v_result->'instance_id', 'invitationMemberId', v_result->'invitation_member_id');
END;
$function$;

-- 3. Can / can't play league in the club's current or next league week.
CREATE FUNCTION public.mobile_player_league_week_respond(
  p_sync_secret text, p_account_user_id uuid, p_club_id uuid, p_member_id uuid,
  p_target_member_id uuid, p_week_start date, p_response text)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_prev_sub text := current_setting('request.jwt.claim.sub', true);
  v_prev_claims text := current_setting('request.jwt.claims', true);
  v_target uuid;
  v_week date;
BEGIN
  v_target := (public.mobile_player_question_scope(p_sync_secret, p_account_user_id, p_club_id, p_member_id, p_target_member_id, true)->>'target')::uuid;
  v_week := public.mobile_player_league_week_start(p_club_id);
  IF p_week_start IS NULL OR v_week IS NULL OR p_week_start NOT IN (v_week, v_week + 7) THEN
    RAISE EXCEPTION 'That league week is not open for answers' USING ERRCODE = '22023';
  END IF;

  PERFORM set_config('request.jwt.claim.sub', p_account_user_id::text, true);
  PERFORM set_config('request.jwt.claims',
    jsonb_build_object('sub', p_account_user_id, 'role', 'authenticated')::text, true);

  PERFORM public.respond_league_week_availability(v_target, p_week_start, p_response);

  PERFORM set_config('request.jwt.claim.sub', COALESCE(v_prev_sub, ''), true);
  PERFORM set_config('request.jwt.claims', COALESCE(v_prev_claims, ''), true);

  RETURN jsonb_build_object('memberId', v_target, 'weekStart', p_week_start, 'answer', p_response);
END;
$function$;

-- 4. The once-a-year "would you like to play league" answer through set_league_interest.
CREATE FUNCTION public.mobile_player_league_interest_set(
  p_sync_secret text, p_account_user_id uuid, p_club_id uuid, p_member_id uuid,
  p_target_member_id uuid, p_interested boolean)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_prev_sub text := current_setting('request.jwt.claim.sub', true);
  v_prev_claims text := current_setting('request.jwt.claims', true);
  v_target uuid;
  v_status jsonb;
BEGIN
  v_target := (public.mobile_player_question_scope(p_sync_secret, p_account_user_id, p_club_id, p_member_id, p_target_member_id, true)->>'target')::uuid;
  IF p_interested IS NULL THEN
    RAISE EXCEPTION 'Choose Yes or No' USING ERRCODE = '22023';
  END IF;

  PERFORM set_config('request.jwt.claim.sub', p_account_user_id::text, true);
  PERFORM set_config('request.jwt.claims',
    jsonb_build_object('sub', p_account_user_id, 'role', 'authenticated')::text, true);

  PERFORM public.set_league_interest(v_target, p_interested);
  v_status := public.member_league_status(v_target);

  PERFORM set_config('request.jwt.claim.sub', COALESCE(v_prev_sub, ''), true);
  PERFORM set_config('request.jwt.claims', COALESCE(v_prev_claims, ''), true);

  RETURN jsonb_build_object('memberId', v_target,
    'due', COALESCE((v_status->>'interest_confirmation_due')::boolean, false),
    'season', v_status->'interest_season',
    'interested', COALESCE((v_status->>'interested')::boolean, false),
    'answeredSeason', v_status->'interest_response_season');
END;
$function$;

-- 5. Profile completion: what the website's "Complete your profile" notice and date-of-birth gate read.
CREATE FUNCTION public.mobile_player_profile_completion(
  p_sync_secret text, p_account_user_id uuid, p_club_id uuid, p_member_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_prev_sub text := current_setting('request.jwt.claim.sub', true);
  v_prev_claims text := current_setting('request.jwt.claims', true);
  v_scope jsonb;
  v_name text;
  v_phone text;
  v_gender text;
  v_dob jsonb;
BEGIN
  v_scope := public.mobile_player_question_scope(p_sync_secret, p_account_user_id, p_club_id, p_member_id, NULL, false);
  -- View-as: nothing to complete for someone else, and no personal details returned.
  IF NOT (v_scope->>'owner')::boolean THEN
    RETURN jsonb_build_object('readOnly', true, 'memberId', p_member_id, 'missing', '[]'::jsonb);
  END IF;

  -- The member record first; the login's own profile row only as a fallback, as in the web form.
  SELECT btrim(COALESCE(NULLIF(btrim(m.name), ''), p.name, '')),
         btrim(COALESCE(NULLIF(btrim(m.phone), ''), p.phone, '')),
         NULLIF(btrim(m.gender), '')
    INTO v_name, v_phone, v_gender
    FROM public.club_members m LEFT JOIN public.profiles p ON p.id = m.user_id
   WHERE m.id = p_member_id;

  PERFORM set_config('request.jwt.claim.sub', p_account_user_id::text, true);
  PERFORM set_config('request.jwt.claims',
    jsonb_build_object('sub', p_account_user_id, 'role', 'authenticated')::text, true);

  v_dob := public.member_birth_date_get(p_member_id);

  PERFORM set_config('request.jwt.claim.sub', COALESCE(v_prev_sub, ''), true);
  PERFORM set_config('request.jwt.claims', COALESCE(v_prev_claims, ''), true);

  RETURN jsonb_build_object(
    'readOnly', false, 'memberId', p_member_id,
    'name', NULLIF(v_name, ''), 'phone', NULLIF(v_phone, ''), 'gender', v_gender,
    'genderOptions', jsonb_build_array('Men', 'Ladies'),
    'missing', to_jsonb(array_remove(ARRAY[
      CASE WHEN v_name = '' OR v_name = 'New Player' THEN 'name' END,
      CASE WHEN v_phone = '' THEN 'phone' END,
      CASE WHEN v_gender IS NULL THEN 'gender' END], NULL)),
    'birthDate', jsonb_build_object(
      'onRecord', COALESCE((v_dob->>'on_record')::boolean, false),
      'canStore', COALESCE((v_dob->>'can_store')::boolean, false),
      'age', v_dob->'age', 'dateOfBirth', v_dob->'date_of_birth',
      'due', NOT COALESCE((v_dob->>'on_record')::boolean, false) AND COALESCE((v_dob->>'can_store')::boolean, false)));
END;
$function$;

-- 6. Save name / phone / gender on the member's own record. NULL leaves a value as it is.
CREATE FUNCTION public.mobile_player_profile_completion_save(
  p_sync_secret text, p_account_user_id uuid, p_club_id uuid, p_member_id uuid,
  p_name text DEFAULT NULL, p_phone text DEFAULT NULL, p_gender text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_prev_sub text := current_setting('request.jwt.claim.sub', true);
  v_prev_claims text := current_setting('request.jwt.claims', true);
  v_name text := btrim(p_name);
  v_phone text := btrim(p_phone);
  v_role text;
BEGIN
  PERFORM public.mobile_player_question_scope(p_sync_secret, p_account_user_id, p_club_id, p_member_id, NULL, true);

  IF p_name IS NULL AND p_phone IS NULL AND p_gender IS NULL THEN
    RAISE EXCEPTION 'Nothing to save' USING ERRCODE = '22023';
  END IF;
  IF p_name IS NOT NULL AND (v_name = '' OR v_name = 'New Player' OR length(v_name) > 100) THEN
    RAISE EXCEPTION 'Enter your name (at most 100 characters)' USING ERRCODE = '22023';
  END IF;
  IF p_phone IS NOT NULL AND (v_phone = '' OR length(v_phone) > 40) THEN
    RAISE EXCEPTION 'Enter your mobile number' USING ERRCODE = '22023';
  END IF;
  IF p_gender IS NOT NULL AND p_gender NOT IN ('Men', 'Ladies') THEN
    RAISE EXCEPTION 'Choose Men or Ladies' USING ERRCODE = '22023';
  END IF;

  -- The website's own-row update policy: the member's own login, and a captain or admin role
  -- only when that login is a club admin.
  SELECT m.role::text INTO v_role FROM public.club_members m
   WHERE m.id = p_member_id AND m.club_id = p_club_id AND m.user_id = p_account_user_id FOR UPDATE;
  IF NOT FOUND OR NOT (public.is_club_admin(p_account_user_id, p_club_id) OR v_role NOT IN ('admin', 'captain')) THEN
    RAISE EXCEPTION 'These details cannot be changed here' USING ERRCODE = '42501';
  END IF;

  PERFORM set_config('request.jwt.claim.sub', p_account_user_id::text, true);
  PERFORM set_config('request.jwt.claims',
    jsonb_build_object('sub', p_account_user_id, 'role', 'authenticated')::text, true);

  -- Runs under every existing club_members guard trigger as the member himself.
  UPDATE public.club_members m
     SET name = COALESCE(v_name, m.name),
         phone = COALESCE(v_phone, m.phone),
         gender = COALESCE(p_gender, m.gender)
   WHERE m.id = p_member_id AND m.club_id = p_club_id AND m.user_id = p_account_user_id;

  PERFORM set_config('request.jwt.claim.sub', COALESCE(v_prev_sub, ''), true);
  PERFORM set_config('request.jwt.claims', COALESCE(v_prev_claims, ''), true);

  RETURN public.mobile_player_profile_completion(p_sync_secret, p_account_user_id, p_club_id, p_member_id);
END;
$function$;

-- 7. Date of birth through member_birth_date_set. Fills a missing date only (p_replace = false).
CREATE FUNCTION public.mobile_player_birth_date_set(
  p_sync_secret text, p_account_user_id uuid, p_club_id uuid, p_member_id uuid,
  p_target_member_id uuid, p_date_of_birth date)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_prev_sub text := current_setting('request.jwt.claim.sub', true);
  v_prev_claims text := current_setting('request.jwt.claims', true);
  v_target uuid;
  v_saved boolean;
  v_dob jsonb;
BEGIN
  v_target := (public.mobile_player_question_scope(p_sync_secret, p_account_user_id, p_club_id, p_member_id, p_target_member_id, true)->>'target')::uuid;

  PERFORM set_config('request.jwt.claim.sub', p_account_user_id::text, true);
  PERFORM set_config('request.jwt.claims',
    jsonb_build_object('sub', p_account_user_id, 'role', 'authenticated')::text, true);

  v_saved := public.member_birth_date_set(v_target, p_date_of_birth, false);
  v_dob := public.member_birth_date_get(v_target);

  PERFORM set_config('request.jwt.claim.sub', COALESCE(v_prev_sub, ''), true);
  PERFORM set_config('request.jwt.claims', COALESCE(v_prev_claims, ''), true);

  RETURN jsonb_build_object('memberId', v_target, 'saved', COALESCE(v_saved, false),
    'onRecord', COALESCE((v_dob->>'on_record')::boolean, false),
    'age', v_dob->'age', 'dateOfBirth', v_dob->'date_of_birth');
END;
$function$;

-- Internal helpers: definer-only. Wrappers: the Player API's publishable key, never a signed-in web user.
REVOKE ALL ON FUNCTION public.mobile_player_question_scope(text, uuid, uuid, uuid, uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mobile_player_question_scope(text, uuid, uuid, uuid, uuid, boolean) TO service_role;
REVOKE ALL ON FUNCTION public.mobile_player_league_week_start(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mobile_player_league_week_start(uuid) TO service_role;

REVOKE ALL ON FUNCTION public.mobile_player_questions_payload(text, uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mobile_player_questions_payload(text, uuid, uuid, uuid) TO anon, service_role;
REVOKE ALL ON FUNCTION public.mobile_player_event_invitation_reply(text, uuid, uuid, uuid, uuid, uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mobile_player_event_invitation_reply(text, uuid, uuid, uuid, uuid, uuid, uuid, text) TO anon, service_role;
REVOKE ALL ON FUNCTION public.mobile_player_league_week_respond(text, uuid, uuid, uuid, uuid, date, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mobile_player_league_week_respond(text, uuid, uuid, uuid, uuid, date, text) TO anon, service_role;
REVOKE ALL ON FUNCTION public.mobile_player_league_interest_set(text, uuid, uuid, uuid, uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mobile_player_league_interest_set(text, uuid, uuid, uuid, uuid, boolean) TO anon, service_role;
REVOKE ALL ON FUNCTION public.mobile_player_profile_completion(text, uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mobile_player_profile_completion(text, uuid, uuid, uuid) TO anon, service_role;
REVOKE ALL ON FUNCTION public.mobile_player_profile_completion_save(text, uuid, uuid, uuid, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mobile_player_profile_completion_save(text, uuid, uuid, uuid, text, text, text) TO anon, service_role;
REVOKE ALL ON FUNCTION public.mobile_player_birth_date_set(text, uuid, uuid, uuid, uuid, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mobile_player_birth_date_set(text, uuid, uuid, uuid, uuid, date) TO anon, service_role;

NOTIFY pgrst, 'reload schema';
