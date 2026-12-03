ALTER TABLE public.club_champs_registrations
  ADD COLUMN IF NOT EXISTS unavailable_date date,
  ADD COLUMN IF NOT EXISTS unavailable_from time,
  ADD COLUMN IF NOT EXISTS unavailable_to time,
  ADD COLUMN IF NOT EXISTS unavailable_set_at timestamptz;

CREATE OR REPLACE FUNCTION public._champ_unavailability_allowed(p_champ_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT coalesce((SELECT t.beta_lifecycle->'invite'->>'allowUnavailability' = 'true' FROM public.tournaments t WHERE t.id = p_champ_id), false);
$$;
REVOKE EXECUTE ON FUNCTION public._champ_unavailability_allowed(uuid) FROM public, anon, authenticated;

-- What the player's entry screen needs: is it switched on, the tournament days, and the player's own saved choice.
CREATE OR REPLACE FUNCTION public.champ_unavailability_get(p_champ_id uuid, p_token text DEFAULT NULL, p_verify text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_member uuid; v_reg record; v_c record; v_out jsonb;
BEGIN
  IF NOT public._champ_unavailability_allowed(p_champ_id) THEN RETURN jsonb_build_object('allowed', false); END IF;
  SELECT start_date, end_date, registration_closes_at INTO v_c FROM public.club_champs WHERE id = p_champ_id;
  v_out := jsonb_build_object('allowed', true, 'min_date', v_c.start_date, 'max_date', coalesce(v_c.end_date, v_c.start_date),
    'closed', v_c.registration_closes_at IS NOT NULL AND v_c.registration_closes_at < now());
  BEGIN
    v_member := public.champ_actor_member(p_champ_id, p_token, p_verify);
  EXCEPTION WHEN OTHERS THEN v_member := NULL; END;
  IF v_member IS NULL THEN RETURN v_out; END IF;
  SELECT unavailable_date, unavailable_from, unavailable_to INTO v_reg FROM public.club_champs_registrations
   WHERE champ_id = p_champ_id AND club_member_id = v_member LIMIT 1;
  RETURN v_out || jsonb_build_object('date', v_reg.unavailable_date,
    'from', to_char(v_reg.unavailable_from, 'HH24:MI'), 'to', to_char(v_reg.unavailable_to, 'HH24:MI'));
END $$;

-- The player saves (or clears, with a null date) their one unavailable day and time.
CREATE OR REPLACE FUNCTION public.champ_unavailability_set(p_champ_id uuid, p_date date, p_from time, p_to time,
  p_token text DEFAULT NULL, p_verify text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_member uuid; v_reg record; v_c record;
BEGIN
  IF NOT public._champ_unavailability_allowed(p_champ_id) THEN
    RAISE EXCEPTION 'This tournament does not take unavailable times';
  END IF;
  v_member := public.champ_actor_member(p_champ_id, p_token, p_verify);
  IF v_member IS NULL THEN RAISE EXCEPTION 'Please open your own invitation to do this'; END IF;
  SELECT id, status INTO v_reg FROM public.club_champs_registrations
   WHERE champ_id = p_champ_id AND club_member_id = v_member LIMIT 1;
  IF v_reg.id IS NULL OR lower(coalesce(v_reg.status, '')) IN ('cancelled', 'declined', 'withdrawn') THEN
    RAISE EXCEPTION 'Please enter the tournament first';
  END IF;
  SELECT club_id, start_date, end_date, registration_closes_at INTO v_c FROM public.club_champs WHERE id = p_champ_id;
  IF v_c.registration_closes_at IS NOT NULL AND v_c.registration_closes_at < now() THEN
    RAISE EXCEPTION 'Entries have closed. Please contact the organiser.';
  END IF;
  IF p_date IS NOT NULL THEN
    IF p_from IS NULL OR p_to IS NULL OR p_from >= p_to THEN RAISE EXCEPTION 'Choose a start time and a later end time'; END IF;
    IF v_c.start_date IS NOT NULL AND (p_date < v_c.start_date OR p_date > coalesce(v_c.end_date, v_c.start_date)) THEN
      RAISE EXCEPTION 'Choose a day during the tournament';
    END IF;
  END IF;
  UPDATE public.club_champs_registrations
     SET unavailable_date = p_date,
         unavailable_from = CASE WHEN p_date IS NULL THEN NULL ELSE p_from END,
         unavailable_to = CASE WHEN p_date IS NULL THEN NULL ELSE p_to END,
         unavailable_set_at = now()
   WHERE id = v_reg.id;
  INSERT INTO public.audit_events (club_id, actor_user_id, entity_type, entity_id, action, after_data)
  VALUES (v_c.club_id, auth.uid(), 'club_champs_registration', v_reg.id, 'tournament_unavailability_set',
          jsonb_build_object('champ_id', p_champ_id, 'date', p_date, 'from', p_from, 'to', p_to));
  RETURN jsonb_build_object('ok', true);
END $$;

-- The organiser's list of players who gave an unavailable time.
CREATE OR REPLACE FUNCTION public.champ_unavailability_list(p_champ_id uuid)
RETURNS TABLE(club_member_id uuid, name text, unavailable_date date, time_from text, time_to text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.can_manage_tournament(auth.uid(), p_champ_id) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  RETURN QUERY
  SELECT r.club_member_id, m.name::text, r.unavailable_date, to_char(r.unavailable_from, 'HH24:MI'), to_char(r.unavailable_to, 'HH24:MI')
    FROM public.club_champs_registrations r JOIN public.club_members m ON m.id = r.club_member_id
   WHERE r.champ_id = p_champ_id AND r.unavailable_date IS NOT NULL
     AND lower(coalesce(r.status, '')) NOT IN ('cancelled', 'declined', 'withdrawn')
   ORDER BY r.unavailable_date, r.unavailable_from, m.name;
END $$;

REVOKE EXECUTE ON FUNCTION public.champ_unavailability_get(uuid, text, text) FROM public;
REVOKE EXECUTE ON FUNCTION public.champ_unavailability_set(uuid, date, time, time, text, text) FROM public;
REVOKE EXECUTE ON FUNCTION public.champ_unavailability_list(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.champ_unavailability_get(uuid, text, text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.champ_unavailability_set(uuid, date, time, time, text, text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.champ_unavailability_list(uuid) TO authenticated, service_role;