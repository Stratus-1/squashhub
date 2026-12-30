-- Every way of entering a tournament now puts the player on the list the draw is made from
-- (club_champs_entries) straight away: the organiser's "Confirm all", "Invite player" in Registrations,
-- a member entering himself (alone or with a partner) and an entry that is paid online. Before this only
-- the invitation link and the organiser's auto-enter wrote that list, so the logs showed players the draw
-- list did not have until "Generate draw". Same meaning of "entered" as the logs and Generate draw use.
-- Nothing happens once a tournament has games (the draw owns the list from then on), for a tournament made
-- in the previous builder, or for a Diamond League. A problem while listing never stops the entry or payment.
CREATE OR REPLACE FUNCTION public._champ_registration_is_entered(r public.club_champs_registrations)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  SELECT coalesce(r.club_member_id IS NOT NULL
     AND lower(coalesce(r.status,'')) NOT IN ('cancelled','declined','withdrawn')
     AND (r.confirmed_at IS NOT NULL
          OR r.registration_status = 'registered'
          OR r.registration_source = 'organiser'
          OR lower(coalesce(r.status,'')) IN ('paid','waived')
          OR r.fee_status = 'on_account'), false)
$function$;

CREATE OR REPLACE FUNCTION public._champ_sync_entered_registration(p_registration_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  r public.club_champs_registrations;
  gn int;
  v_partner uuid;
BEGIN
  SELECT * INTO r FROM public.club_champs_registrations WHERE id = p_registration_id;
  IF NOT FOUND OR NOT public._champ_registration_is_entered(r)
     OR coalesce(cardinality(r.division_choices), 0) = 0 THEN RETURN; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tournaments t WHERE t.id = r.champ_id AND t.beta_lifecycle IS NOT NULL) THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM public.team_league_events WHERE tournament_id = r.champ_id) THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM public.club_champs_matches WHERE champ_id = r.champ_id) THEN RETURN; END IF;

  FOREACH gn IN ARRAY r.division_choices LOOP
    v_partner := public.registration_partner_for(r, gn);
    IF v_partner IS NULL THEN
      -- Never a second row for a player who is already listed as somebody's partner.
      IF NOT EXISTS (SELECT 1 FROM public.club_champs_entries e
                      WHERE e.champ_id = r.champ_id AND e.group_number = gn AND e.partner_member_id = r.club_member_id) THEN
        INSERT INTO public.club_champs_entries (champ_id, club_member_id, group_number)
        VALUES (r.champ_id, r.club_member_id, gn)
        ON CONFLICT (champ_id, club_member_id, group_number) DO NOTHING;
      END IF;
    ELSIF EXISTS (SELECT 1 FROM public.club_champs_registrations p
                   WHERE p.champ_id = r.champ_id AND p.club_member_id = v_partner
                     AND public._champ_registration_is_entered(p)
                     AND public.registration_partner_for(p, gn) = r.club_member_id) THEN
      -- A pair is listed once, and only when both players are entered and name each other.
      PERFORM public.champ_sync_pair_entries(r.champ_id, gn, r.club_member_id, v_partner);
    END IF;
  END LOOP;

  -- A category the player is no longer entered in.
  DELETE FROM public.club_champs_entries e
   WHERE e.champ_id = r.champ_id AND e.club_member_id = r.club_member_id
     AND NOT (e.group_number = ANY (r.division_choices));
END;
$function$;

CREATE OR REPLACE FUNCTION public.tg_registration_sync_draw_list()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public._champ_registration_is_entered(NEW) THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND public._champ_registration_is_entered(OLD)
     AND NEW.division_choices IS NOT DISTINCT FROM OLD.division_choices
     AND NEW.division_partners IS NOT DISTINCT FROM OLD.division_partners
     AND NEW.partner_member_id IS NOT DISTINCT FROM OLD.partner_member_id THEN
    RETURN NEW;
  END IF;
  BEGIN
    PERFORM public._champ_sync_entered_registration(NEW.id);
  EXCEPTION WHEN OTHERS THEN
    -- The entry (or its payment) must always be saved; Generate draw rebuilds the list anyway.
    RAISE WARNING 'draw list not updated for registration %: %', NEW.id, SQLERRM;
  END;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public._champ_registration_is_entered(public.club_champs_registrations) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._champ_sync_entered_registration(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tg_registration_sync_draw_list() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._champ_registration_is_entered(public.club_champs_registrations) TO service_role;
GRANT EXECUTE ON FUNCTION public._champ_sync_entered_registration(uuid) TO service_role;

DROP TRIGGER IF EXISTS trg_registration_sync_draw_list ON public.club_champs_registrations;
CREATE TRIGGER trg_registration_sync_draw_list
  AFTER INSERT OR UPDATE ON public.club_champs_registrations
  FOR EACH ROW EXECUTE FUNCTION public.tg_registration_sync_draw_list();

-- Players already entered at tournaments that have no games yet.
DO $do$
DECLARE x record;
BEGIN
  FOR x IN
    SELECT r.id FROM public.club_champs_registrations r
      JOIN public.tournaments t ON t.id = r.champ_id
     WHERE t.beta_lifecycle IS NOT NULL
       AND public._champ_registration_is_entered(r)
       AND coalesce(cardinality(r.division_choices), 0) > 0
       AND NOT EXISTS (SELECT 1 FROM public.club_champs_matches m WHERE m.champ_id = r.champ_id)
     ORDER BY r.created_at, r.id
  LOOP
    BEGIN
      PERFORM public._champ_sync_entered_registration(x.id);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'draw list not updated for registration %: %', x.id, SQLERRM;
    END;
  END LOOP;
END
$do$;
