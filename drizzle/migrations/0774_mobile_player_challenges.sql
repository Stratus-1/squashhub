-- Player challenge support uses the existing ladder config and challenges table.
-- Eligibility is returned by the trusted Player API and checked again at insert.
-- These are existing configuration fields in the web contract; keep fresh local
-- migration chains compatible with projects where they were provisioned earlier.
ALTER TABLE public.ladder_configs
  ADD COLUMN IF NOT EXISTS pyramid_allow_same_row boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS active_only boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS unranked_entry_mode text NOT NULL DEFAULT 'manual';

-- Align the existing database guard with the existing web eligibility rules:
-- active flag, configured unranked entry, and optional same-row pyramid play.
-- The existing duplicate, cap and rematch guards remain in this trigger.
CREATE OR REPLACE FUNCTION public.validate_challenge_insert()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
  challenger_rank integer;
  opponent_rank integer;
  challenger_group text;
  opponent_group text;
  existing_id uuid;
  max_levels integer;
  v_club_id uuid;
  cfg public.ladder_configs%ROWTYPE;
  ch_row integer;
  op_row integer;
  open_out integer;
  open_in integer;
  last_meet timestamptz;
  group_size integer;
  mixed_ladder boolean := false;
BEGIN
  IF NEW.challenger_id = NEW.opponent_id AND NEW.opponent_id IS NOT NULL THEN RAISE EXCEPTION 'You cannot challenge yourself'; END IF;
  v_club_id := NEW.club_id;
  IF v_club_id IS NULL THEN
    IF NEW.challenger_member_id IS NOT NULL THEN
      SELECT cm.club_id INTO v_club_id FROM public.club_members cm WHERE cm.id = NEW.challenger_member_id LIMIT 1;
    ELSIF NEW.challenger_id IS NOT NULL THEN
      SELECT cm.club_id INTO v_club_id FROM public.club_members cm WHERE cm.user_id = NEW.challenger_id ORDER BY cm.joined_at DESC LIMIT 1;
    END IF;
  END IF;
  SELECT * INTO cfg FROM public.ladder_configs WHERE club_id = v_club_id;
  SELECT COALESCE(mixed_ladder_enabled, false) INTO mixed_ladder FROM public.clubs WHERE id = v_club_id;
  IF NOT FOUND THEN mixed_ladder := false; END IF;

  IF NEW.challenger_member_id IS NOT NULL THEN
    SELECT cm.ladder_position, CASE WHEN lower(COALESCE(cm.gender, '')) IN ('female','ladies','f') THEN 'ladies' ELSE 'men' END
      INTO challenger_rank, challenger_group FROM public.club_members cm
      WHERE cm.id = NEW.challenger_member_id AND (v_club_id IS NULL OR cm.club_id = v_club_id) LIMIT 1;
  ELSE
    SELECT cm.ladder_position, CASE WHEN lower(COALESCE(cm.gender, '')) IN ('female','ladies','f') THEN 'ladies' ELSE 'men' END
      INTO challenger_rank, challenger_group FROM public.club_members cm
      WHERE NEW.challenger_id IS NOT NULL AND cm.user_id = NEW.challenger_id AND (v_club_id IS NULL OR cm.club_id = v_club_id)
      ORDER BY cm.joined_at DESC LIMIT 1;
  END IF;
  IF NEW.opponent_member_id IS NOT NULL THEN
    SELECT cm.ladder_position, CASE WHEN lower(COALESCE(cm.gender, '')) IN ('female','ladies','f') THEN 'ladies' ELSE 'men' END
      INTO opponent_rank, opponent_group FROM public.club_members cm
      WHERE cm.id = NEW.opponent_member_id AND (v_club_id IS NULL OR cm.club_id = v_club_id) LIMIT 1;
  ELSE
    SELECT cm.ladder_position, CASE WHEN lower(COALESCE(cm.gender, '')) IN ('female','ladies','f') THEN 'ladies' ELSE 'men' END
      INTO opponent_rank, opponent_group FROM public.club_members cm
      WHERE NEW.opponent_id IS NOT NULL AND cm.user_id = NEW.opponent_id AND (v_club_id IS NULL OR cm.club_id = v_club_id)
      ORDER BY cm.joined_at DESC LIMIT 1;
  END IF;
  IF challenger_group IS NULL OR opponent_group IS NULL THEN RAISE EXCEPTION 'Both players must be members of this club'; END IF;
  IF NOT public.validate_challenge_gender_group(v_club_id, challenger_group, opponent_group) THEN
    RAISE EXCEPTION 'Challenges are only allowed within the same ladder group';
  END IF;
  IF NOT COALESCE(cfg.is_active, true) THEN RAISE EXCEPTION 'Challenges are currently paused for this club'; END IF;
  max_levels := GREATEST(1, COALESCE(cfg.challenge_levels_up,
    (SELECT COALESCE(c.challenge_levels_up, 2) FROM public.clubs c WHERE c.id = v_club_id), 2));

  IF challenger_rank IS NULL THEN
    IF NOT (COALESCE(cfg.active_only, false) AND COALESCE(cfg.unranked_entry_mode, 'manual') = 'challenge') OR opponent_rank IS NULL THEN
      RAISE EXCEPTION 'Both players must have a ladder rank';
    END IF;
    SELECT count(*) INTO group_size FROM public.club_members cm
      WHERE cm.club_id = v_club_id AND cm.ladder_position IS NOT NULL
        AND (mixed_ladder OR CASE WHEN lower(COALESCE(cm.gender, '')) IN ('female','ladies','f') THEN 'ladies' ELSE 'men' END = challenger_group);
    IF opponent_rank <= group_size - max_levels THEN
      RAISE EXCEPTION 'Unranked players may challenge the bottom % player(s) to join the ladder', max_levels;
    END IF;
  ELSE
    IF opponent_rank IS NULL THEN RAISE EXCEPTION 'Both players must have a ladder rank'; END IF;
    IF challenger_rank <= opponent_rank THEN RAISE EXCEPTION 'You may only challenge players above you'; END IF;
    IF COALESCE(cfg.format, 'standard') = 'pyramid' THEN
      ch_row := public.ladder_pyramid_row(challenger_rank, cfg.pyramid_row_sizes);
      op_row := public.ladder_pyramid_row(opponent_rank, cfg.pyramid_row_sizes);
      IF ch_row IS NULL OR op_row IS NULL OR (op_row <> ch_row - 1 AND NOT (COALESCE(cfg.pyramid_allow_same_row, false) AND op_row = ch_row)) THEN
        RAISE EXCEPTION 'You may only challenge players in your row or the row directly above you';
      END IF;
    ELSIF challenger_rank - opponent_rank > max_levels THEN
      RAISE EXCEPTION 'You may challenge up to % positions above you', max_levels;
    END IF;
  END IF;

  SELECT id INTO existing_id FROM public.challenges WHERE status IN ('pending','accepted') AND
    ((NEW.challenger_member_id IS NOT NULL AND NEW.opponent_member_id IS NOT NULL AND
      ((challenger_member_id = NEW.challenger_member_id AND opponent_member_id = NEW.opponent_member_id) OR
       (challenger_member_id = NEW.opponent_member_id AND opponent_member_id = NEW.challenger_member_id))) OR
     (NEW.opponent_id IS NOT NULL AND ((challenger_id = NEW.challenger_id AND opponent_id = NEW.opponent_id) OR
       (challenger_id = NEW.opponent_id AND opponent_id = NEW.challenger_id)))) LIMIT 1;
  IF existing_id IS NOT NULL THEN RAISE EXCEPTION 'An active challenge already exists between these players'; END IF;
  IF cfg.id IS NOT NULL AND cfg.max_active_outgoing > 0 AND NEW.challenger_member_id IS NOT NULL THEN
    SELECT count(*) INTO open_out FROM public.challenges WHERE challenger_member_id = NEW.challenger_member_id AND status IN ('pending','accepted');
    IF open_out >= cfg.max_active_outgoing THEN RAISE EXCEPTION 'You already have % open challenge(s); finish that first', open_out; END IF;
  END IF;
  IF cfg.id IS NOT NULL AND cfg.max_active_incoming > 0 AND NEW.opponent_member_id IS NOT NULL THEN
    SELECT count(*) INTO open_in FROM public.challenges WHERE opponent_member_id = NEW.opponent_member_id AND status IN ('pending','accepted');
    IF open_in >= cfg.max_active_incoming THEN RAISE EXCEPTION 'That player already has the maximum number of open challenges'; END IF;
  END IF;
  IF cfg.id IS NOT NULL AND cfg.rematch_cooldown_days > 0 AND NEW.challenger_member_id IS NOT NULL AND NEW.opponent_member_id IS NOT NULL THEN
    SELECT max(updated_at) INTO last_meet FROM public.challenges WHERE status = 'completed'
      AND ((challenger_member_id = NEW.challenger_member_id AND opponent_member_id = NEW.opponent_member_id)
        OR (challenger_member_id = NEW.opponent_member_id AND opponent_member_id = NEW.challenger_member_id));
    IF last_meet IS NOT NULL AND last_meet > now() - make_interval(days => cfg.rematch_cooldown_days) THEN
      RAISE EXCEPTION 'You must wait % days before challenging this player again', cfg.rematch_cooldown_days;
    END IF;
  END IF;
  NEW.status := COALESCE(NEW.status, 'pending');
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.mobile_ladder_challenge_eligibility(
  p_club_id uuid,
  p_challenger_member_id uuid,
  p_opponent_member_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  cfg public.ladder_configs%ROWTYPE;
  challenger public.club_members%ROWTYPE;
  opponent public.club_members%ROWTYPE;
  v_mixed boolean := false;
  v_group_size integer := 0;
  v_ch_row integer;
  v_op_row integer;
  v_max_levels integer;
  v_open_out integer := 0;
  v_open_in integer := 0;
  v_days_since numeric;
  v_reason text;
BEGIN
  SELECT * INTO challenger FROM public.club_members WHERE id = p_challenger_member_id AND club_id = p_club_id;
  SELECT * INTO opponent FROM public.club_members WHERE id = p_opponent_member_id AND club_id = p_club_id;
  IF challenger.id IS NULL OR opponent.id IS NULL THEN
    RETURN jsonb_build_object('eligible', false, 'reason', 'Both players must be members of this club.');
  END IF;
  IF challenger.id = opponent.id THEN
    RETURN jsonb_build_object('eligible', false, 'hidden', true, 'reason', null);
  END IF;
  IF COALESCE(challenger.status, 'active') <> 'active' OR COALESCE(opponent.status, 'active') <> 'active' THEN
    RETURN jsonb_build_object('eligible', false, 'reason', 'Both players need active club memberships to challenge.');
  END IF;

  SELECT * INTO cfg FROM public.ladder_configs WHERE club_id = p_club_id;
  SELECT COALESCE(mixed_ladder_enabled, false) INTO v_mixed FROM public.clubs WHERE id = p_club_id;
  IF NOT FOUND THEN v_mixed := false; END IF;
  v_max_levels := COALESCE(cfg.challenge_levels_up, (SELECT COALESCE(challenge_levels_up, 2) FROM public.clubs WHERE id = p_club_id), 2);
  IF NOT COALESCE(cfg.is_active, true) THEN
    RETURN jsonb_build_object('eligible', false, 'reason', 'Challenges are currently paused for this club.');
  END IF;

  IF NOT v_mixed AND NOT public.validate_challenge_gender_group(
    p_club_id,
    CASE WHEN lower(COALESCE(challenger.gender, '')) IN ('female','ladies','f') THEN 'ladies' ELSE 'men' END,
    CASE WHEN lower(COALESCE(opponent.gender, '')) IN ('female','ladies','f') THEN 'ladies' ELSE 'men' END
  ) THEN
    RETURN jsonb_build_object('eligible', false, 'hidden', true, 'reason', null);
  END IF;

  IF challenger.ladder_position IS NULL THEN
    IF NOT (COALESCE(cfg.is_active, true) AND COALESCE(cfg.active_only, false)
      AND COALESCE(cfg.unranked_entry_mode, 'manual') = 'challenge'
      AND opponent.ladder_position IS NOT NULL) THEN
      RETURN jsonb_build_object('eligible', false, 'reason', 'You are not ranked on the ladder yet.');
    END IF;
    SELECT count(*) INTO v_group_size FROM public.club_members cm
      WHERE cm.club_id = p_club_id AND cm.ladder_position IS NOT NULL
        AND (v_mixed OR (CASE WHEN lower(COALESCE(cm.gender, '')) IN ('female','ladies','f') THEN 'ladies' ELSE 'men' END =
          CASE WHEN lower(COALESCE(challenger.gender, '')) IN ('female','ladies','f') THEN 'ladies' ELSE 'men' END));
    IF opponent.ladder_position <= v_group_size - GREATEST(1, v_max_levels) THEN
      v_reason := format('Unranked players may challenge the bottom %s player%s to join the ladder.', GREATEST(1, v_max_levels), CASE WHEN GREATEST(1, v_max_levels) = 1 THEN '' ELSE 's' END);
    END IF;
  ELSIF opponent.ladder_position IS NULL THEN
    v_reason := 'This player is not ranked on the ladder.';
  ELSIF challenger.ladder_position = opponent.ladder_position THEN
    RETURN jsonb_build_object('eligible', false, 'hidden', true, 'reason', null);
  ELSIF challenger.ladder_position < opponent.ladder_position THEN
    v_reason := 'You may only challenge players above you.';
  ELSE
    IF NOT COALESCE(cfg.is_active, true) THEN
      v_reason := 'Challenges are currently paused for this club.';
    ELSIF COALESCE(cfg.format, 'standard') = 'pyramid' THEN
      v_ch_row := public.ladder_pyramid_row(challenger.ladder_position, cfg.pyramid_row_sizes);
      v_op_row := public.ladder_pyramid_row(opponent.ladder_position, cfg.pyramid_row_sizes);
      IF v_ch_row IS NULL OR v_op_row IS NULL THEN
        v_reason := 'Ladder rows could not be calculated.';
      ELSIF v_op_row <> v_ch_row - 1 AND NOT (COALESCE(cfg.pyramid_allow_same_row, false) AND v_op_row = v_ch_row) THEN
        v_reason := CASE WHEN COALESCE(cfg.pyramid_allow_same_row, false)
          THEN 'You may challenge players in your row or the row directly above you.'
          ELSE 'You may only challenge players in the row directly above you.' END;
      END IF;
    ELSIF challenger.ladder_position - opponent.ladder_position > v_max_levels THEN
      v_reason := format('You can only challenge up to %s position%s above you.', v_max_levels, CASE WHEN v_max_levels = 1 THEN '' ELSE 's' END);
    END IF;
  END IF;

  IF v_reason IS NULL THEN
    IF cfg.id IS NOT NULL AND cfg.max_active_outgoing > 0 THEN
      SELECT count(*) INTO v_open_out FROM public.challenges WHERE challenger_member_id = p_challenger_member_id AND status IN ('pending','accepted');
      IF v_open_out >= cfg.max_active_outgoing THEN
        v_reason := CASE WHEN cfg.max_active_outgoing = 1 THEN 'You already have an open challenge — finish that one first.'
          ELSE format('You already have %s open challenges.', cfg.max_active_outgoing) END;
      END IF;
    END IF;
  END IF;
  IF v_reason IS NULL AND cfg.id IS NOT NULL AND cfg.max_active_incoming > 0 THEN
    SELECT count(*) INTO v_open_in FROM public.challenges WHERE opponent_member_id = p_opponent_member_id AND status IN ('pending','accepted');
    IF v_open_in >= cfg.max_active_incoming THEN v_reason := 'This player already has the maximum number of open challenges.'; END IF;
  END IF;
  IF v_reason IS NULL AND EXISTS (
    SELECT 1 FROM public.challenges ch WHERE ch.status IN ('pending','accepted') AND
      ((ch.challenger_member_id = p_challenger_member_id AND ch.opponent_member_id = p_opponent_member_id)
       OR (ch.challenger_member_id = p_opponent_member_id AND ch.opponent_member_id = p_challenger_member_id))
  ) THEN
    v_reason := 'An active challenge already exists between these players.';
  END IF;
  IF v_reason IS NULL AND EXISTS (
    SELECT 1 FROM public.challenges ch WHERE ch.status IN ('pending','accepted')
      AND (ch.challenger_member_id = p_opponent_member_id OR ch.opponent_member_id = p_opponent_member_id)
  ) THEN
    v_reason := 'That player already has an active challenge. Try again later.';
  END IF;
  IF v_reason IS NULL AND COALESCE(cfg.rematch_cooldown_days, 0) > 0 THEN
    SELECT EXTRACT(epoch FROM (now() - max(ch.updated_at))) / 86400 INTO v_days_since
    FROM public.challenges ch WHERE ch.status = 'completed' AND
      ((ch.challenger_member_id = p_challenger_member_id AND ch.opponent_member_id = p_opponent_member_id)
       OR (ch.challenger_member_id = p_opponent_member_id AND ch.opponent_member_id = p_challenger_member_id));
    IF v_days_since IS NOT NULL AND v_days_since < cfg.rematch_cooldown_days THEN
      v_reason := format('You can challenge this player again in %s day%s.', CEIL(cfg.rematch_cooldown_days - v_days_since)::integer,
        CASE WHEN CEIL(cfg.rematch_cooldown_days - v_days_since) = 1 THEN '' ELSE 's' END);
    END IF;
  END IF;
  RETURN jsonb_build_object('eligible', v_reason IS NULL, 'reason', v_reason);
END;
$function$;

REVOKE ALL ON FUNCTION public.mobile_ladder_challenge_eligibility(uuid,uuid,uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.mobile_player_challenge_payload(p_sync_secret text, p_club_id uuid, p_member_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE cfg public.ladder_configs%ROWTYPE; v_levels integer; v_rules jsonb; v_players jsonb;
BEGIN
  IF NOT public.mobile_internal_secret_ok(p_sync_secret) THEN RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.club_members WHERE id = p_member_id AND club_id = p_club_id) THEN
    RAISE EXCEPTION 'Member does not belong to selected club' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO cfg FROM public.ladder_configs WHERE club_id = p_club_id;
  v_levels := COALESCE(cfg.challenge_levels_up, (SELECT COALESCE(challenge_levels_up, 2) FROM public.clubs WHERE id = p_club_id), 2);
  v_rules := jsonb_build_object('format', COALESCE(cfg.format, 'standard'), 'challengeLevelsUp', v_levels,
    'pyramidRowSizes', cfg.pyramid_row_sizes, 'pyramidAllowSameRow', COALESCE(cfg.pyramid_allow_same_row, false),
    'isActive', COALESCE(cfg.is_active, true), 'activeOnly', COALESCE(cfg.active_only, false),
    'unrankedEntryMode', COALESCE(cfg.unranked_entry_mode, 'manual'), 'maxActiveOutgoing', COALESCE(cfg.max_active_outgoing, 1),
    'maxActiveIncoming', COALESCE(cfg.max_active_incoming, 1), 'rematchCooldownDays', COALESCE(cfg.rematch_cooldown_days, 0));
  SELECT COALESCE(jsonb_agg(jsonb_build_object('memberId', cm.id, 'name', COALESCE(NULLIF(trim(cm.name), ''), 'Club member'),
      'rank', cm.ladder_position, 'eligible', COALESCE((eligibility.result->>'eligible')::boolean, false),
      'reason', eligibility.result->'reason', 'hidden', COALESCE((eligibility.result->>'hidden')::boolean, false)) ORDER BY cm.ladder_position NULLS LAST, cm.name), '[]'::jsonb)
    INTO v_players
    FROM public.club_members cm
    CROSS JOIN LATERAL (SELECT public.mobile_ladder_challenge_eligibility(p_club_id, p_member_id, cm.id) AS result) eligibility
    WHERE cm.club_id = p_club_id AND cm.id <> p_member_id AND COALESCE(cm.status, 'active') = 'active'
      AND COALESCE(cm.suspension_status::text, 'active') NOT IN ('suspended','manual_hold');
  RETURN jsonb_build_object('readOnly', true, 'clubId', p_club_id, 'memberId', p_member_id, 'rules', v_rules, 'players', v_players);
END;
$function$;

CREATE OR REPLACE FUNCTION public.mobile_player_challenge_create(
  p_sync_secret text, p_club_id uuid, p_challenger_member_id uuid, p_opponent_member_id uuid,
  p_proposed_date date DEFAULT NULL, p_proposed_time time DEFAULT NULL, p_court_id integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_eligibility jsonb; v_challenger_user uuid; v_opponent_user uuid; v_id uuid;
BEGIN
  IF NOT public.mobile_internal_secret_ok(p_sync_secret) THEN RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501'; END IF;
  IF p_challenger_member_id IS NULL OR p_opponent_member_id IS NULL OR p_challenger_member_id = p_opponent_member_id THEN
    RAISE EXCEPTION 'Choose another club member to challenge.';
  END IF;
  IF p_proposed_date IS NULL OR p_proposed_time IS NULL OR p_court_id IS NULL THEN
    RAISE EXCEPTION 'Choose a date, time and court for the challenge.';
  END IF;
  SELECT user_id INTO v_challenger_user FROM public.club_members WHERE id = p_challenger_member_id AND club_id = p_club_id;
  SELECT user_id INTO v_opponent_user FROM public.club_members WHERE id = p_opponent_member_id AND club_id = p_club_id;
  IF v_challenger_user IS NULL OR v_opponent_user IS NULL THEN RAISE EXCEPTION 'Both players must belong to this club.'; END IF;
  IF p_proposed_date IS NOT NULL AND p_proposed_date < (now() AT TIME ZONE 'Africa/Johannesburg')::date THEN
    RAISE EXCEPTION 'Choose a future date for the challenge.';
  END IF;
  IF p_court_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.courts WHERE id = p_court_id AND club_id = p_club_id) THEN
    RAISE EXCEPTION 'The selected court does not belong to this club.' USING ERRCODE = '42501';
  END IF;
  v_eligibility := public.mobile_ladder_challenge_eligibility(p_club_id, p_challenger_member_id, p_opponent_member_id);
  IF COALESCE((v_eligibility->>'eligible')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION '%', COALESCE(v_eligibility->>'reason', 'This challenge is not allowed by the club ladder rules.');
  END IF;
  INSERT INTO public.challenges (club_id, challenger_id, opponent_id, challenger_member_id, opponent_member_id, proposed_date, proposed_time, court_id, status)
  VALUES (p_club_id, v_challenger_user, v_opponent_user, p_challenger_member_id, p_opponent_member_id, p_proposed_date, p_proposed_time, p_court_id, 'pending')
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('challengeId', v_id, 'status', 'pending', 'clubId', p_club_id,
    'challengerMemberId', p_challenger_member_id, 'opponentMemberId', p_opponent_member_id);
END;
$function$;

REVOKE ALL ON FUNCTION public.mobile_player_challenge_payload(text,uuid,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.mobile_player_challenge_create(text,uuid,uuid,uuid,date,time,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mobile_player_challenge_payload(text,uuid,uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.mobile_player_challenge_create(text,uuid,uuid,uuid,date,time,integer) TO anon, authenticated, service_role;
NOTIFY pgrst, 'reload schema';
