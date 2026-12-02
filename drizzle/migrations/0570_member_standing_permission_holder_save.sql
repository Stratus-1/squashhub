-- Suspensions saved by permission holders (not full admins) were silently reverted by the self-fields guard.
CREATE OR REPLACE FUNCTION public.club_members_guard_self_fields()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  actor uuid := auth.uid();
  is_admin boolean;
  v_open boolean;
  v_mode text;
  v_auto_number boolean;
  v_has_admin boolean;
  v_activation_claim boolean := coalesce(current_setting('app.activation_claim', true), '') = '1';
  v_self_application boolean := false;
  v_requested public.club_members%ROWTYPE;
BEGIN
  IF actor IS NULL THEN RETURN NEW; END IF;

  -- Family package additions are pending member rows created by
  -- family_add_member; they are not self sign-up applications and must keep
  -- the role, category and pending-approval state the RPC set.
  -- Tournament open-link profiles (tournament_join_register / external partner) likewise.
  IF TG_OP = 'INSERT' AND (coalesce(current_setting('app.family_add', true), '') = '1'
      OR coalesce(current_setting('app.tournament_join', true), '') = '1') THEN
    RETURN NEW;
  END IF;

  is_admin := public.is_club_admin(actor, COALESCE(NEW.club_id, OLD.club_id))
              OR public.has_role(actor, 'admin'::app_role)
              OR (TG_OP = 'UPDATE' AND public.is_club_member_manager(actor, OLD.club_id, OLD.user_id) AND OLD.role <> 'admin'::club_member_role);
  IF is_admin THEN RETURN NEW; END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.user_id IS DISTINCT FROM actor THEN RETURN NEW; END IF;
    SELECT c.public_applications_enabled, c.member_activation_mode, c.auto_number_existing_onboarding
      INTO v_open, v_mode, v_auto_number FROM public.clubs c WHERE c.id = NEW.club_id;
    IF v_open IS NULL THEN RAISE EXCEPTION 'Club not found'; END IF;
    IF v_open = false THEN
      RAISE EXCEPTION 'This club is not accepting membership applications. Please contact the club directly.' USING ERRCODE = '42501';
    END IF;

    SELECT EXISTS (SELECT 1 FROM public.club_members a
                   WHERE a.club_id = NEW.club_id AND a.role = 'admin' AND a.user_id IS NOT NULL)
      INTO v_has_admin;

    NEW.role := CASE WHEN v_has_admin THEN 'member'::club_member_role ELSE 'admin'::club_member_role END;
    NEW.billing_exempt := false;
    NEW.suspension_status := 'active'::member_suspension_status;
    NEW.suspension_outstanding := 0;
    NEW.suspension_manual := false;
    NEW.suspended_at := NULL;
    NEW.suspension_cleared_at := NULL;
    NEW.suspension_reason := NULL;
    NEW.access_suspended_at := NULL;
    NEW.ranking_points := 0;
    NEW.ladder_position := NULL;
    NEW.club_member_number := CASE WHEN COALESCE(v_auto_number, false) THEN public.allocate_next_member_number(NEW.club_id) ELSE NULL END;
    NEW.status := 'active'::member_status;
    NEW.pending_captain_claim := COALESCE(NEW.pending_captain_claim, false);
    NEW.applied_at := now();
    NEW.is_pending_approval := v_has_admin AND (COALESCE(v_mode, 'auto_on_payment') <> 'immediate');
    NEW.approved_at := CASE WHEN NEW.is_pending_approval THEN NULL ELSE now() END;
    NEW.approved_by := NULL;
    RETURN NEW;
  END IF;

  -- A person's own unfinished signup application may choose its FIRST fee
  -- category (the signup steps). Assigned categories stay locked, and imported
  -- / admin-created members can never pick one themselves.
  IF OLD.user_id = actor AND OLD.fee_category_id IS NULL AND NEW.fee_category_id IS NOT NULL THEN
    SELECT (OLD.is_pending_approval OR OLD.applied_at IS NOT NULL
            OR abs(extract(epoch FROM (OLD.joined_at - u.created_at))) < 600)
      INTO v_self_application
      FROM auth.users u WHERE u.id = actor;
    v_self_application := COALESCE(v_self_application, false)
      AND EXISTS (SELECT 1 FROM public.member_fee_categories f
                  WHERE f.id = NEW.fee_category_id AND f.club_id = OLD.club_id);
  END IF;

  v_requested := NEW;
  SELECT c.auto_number_existing_onboarding INTO v_auto_number FROM public.clubs c WHERE c.id = OLD.club_id;
  NEW.club_id := OLD.club_id;
  NEW.user_id := CASE
    WHEN v_activation_claim AND OLD.user_id IS NULL AND NEW.user_id = actor THEN NEW.user_id
    -- Organiser-approved tournament profile claim (tournament_join_review_claim).
    WHEN OLD.user_id IS NULL AND NEW.user_id IS NOT NULL
         AND NEW.user_id::text = coalesce(current_setting('app.tournament_join_link', true), '') THEN NEW.user_id
    ELSE OLD.user_id END;
  NEW.role := OLD.role;
  NEW.status := OLD.status;
  NEW.club_member_number := CASE
    WHEN OLD.club_member_number IS NULL AND COALESCE(v_auto_number, false) AND NEW.user_id = actor
    THEN public.allocate_next_member_number(OLD.club_id) ELSE OLD.club_member_number END;
  NEW.fee_category_id := CASE WHEN v_self_application THEN NEW.fee_category_id ELSE OLD.fee_category_id END;
  NEW.billing_exempt := OLD.billing_exempt;
  NEW.suspension_status := OLD.suspension_status;
  NEW.suspension_outstanding := OLD.suspension_outstanding;
  NEW.suspension_reason := OLD.suspension_reason;
  NEW.suspension_manual := OLD.suspension_manual;
  NEW.suspended_at := OLD.suspended_at;
  NEW.suspension_cleared_at := OLD.suspension_cleared_at;
  NEW.access_suspended_at := OLD.access_suspended_at;
  NEW.ranking_points := OLD.ranking_points;
  NEW.ladder_position := OLD.ladder_position;
  NEW.person_id := OLD.person_id;
  NEW.is_league_only_membership := OLD.is_league_only_membership;
  NEW.enable_league_association_id := OLD.enable_league_association_id;
  NEW.joined_at := OLD.joined_at;
  NEW.face_provisioned_at := OLD.face_provisioned_at;
  NEW.face_provider_person_id := OLD.face_provider_person_id;
  NEW.is_pending_approval := OLD.is_pending_approval;
  NEW.applied_at := OLD.applied_at;
  NEW.approved_at := OLD.approved_at;
  NEW.approved_by := OLD.approved_by;
  -- Standing changes by a holder of "Suspend or resign members" arrive only via
  -- admin_set_member_standing, which marks this transaction for this one member.
  IF coalesce(current_setting('app.member_standing', true), '') = OLD.id::text THEN
    NEW.status := v_requested.status;
    NEW.suspension_status := v_requested.suspension_status;
    NEW.suspension_manual := v_requested.suspension_manual;
    NEW.suspension_reason := v_requested.suspension_reason;
    NEW.suspended_at := v_requested.suspended_at;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_set_member_standing(_member_id uuid, _status text, _rule text DEFAULT NULL::text, _reason text DEFAULT NULL::text, _until date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE m record; txt text;
BEGIN
  IF _status NOT IN ('active','suspended','resigned') THEN RAISE EXCEPTION 'Invalid status'; END IF;
  SELECT * INTO m FROM public.club_members WHERE id = _member_id;
  IF m IS NULL THEN RAISE EXCEPTION 'Member not found'; END IF;
  IF NOT public.is_club_admin_or_permitted(auth.uid(), m.club_id, 'members.status') THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF _status = 'suspended' AND _until IS NOT NULL AND _until <= (now() AT TIME ZONE 'Africa/Johannesburg')::date THEN
    RAISE EXCEPTION 'Suspension end date must be in the future';
  END IF;
  PERFORM set_config('app.member_standing', _member_id::text, true);
  txt := NULLIF(trim(concat_ws(' — ', NULLIF(trim(coalesce(_rule,'')),''), NULLIF(trim(coalesce(_reason,'')),''))), '');

  IF _status = 'suspended' THEN
    UPDATE public.club_members SET status = 'suspended', suspension_manual = true,
      suspension_status = 'manual_hold', suspension_reason = coalesce(txt, 'Suspended by club committee'),
      suspended_at = now(), suspended_until = _until
    WHERE id = _member_id;
  ELSIF _status = 'resigned' THEN
    UPDATE public.club_members SET status = 'resigned', suspended_until = NULL WHERE id = _member_id;
  ELSE
    UPDATE public.club_members SET status = 'active', suspension_manual = false,
      suspension_status = 'active', suspension_reason = NULL, suspended_at = NULL, suspended_until = NULL
    WHERE id = _member_id;
  END IF;

  PERFORM set_config('app.member_standing', '', true);

  INSERT INTO public.member_suspension_log(club_id, club_member_id, previous_status, new_status, reason, changed_by, automatic)
  VALUES (m.club_id, _member_id, m.suspension_status,
          CASE WHEN _status='suspended' THEN 'manual_hold'::member_suspension_status
               WHEN _status='active' THEN 'active'::member_suspension_status
               ELSE m.suspension_status END,
          concat('[', _status, '] ', coalesce(txt,''), CASE WHEN _status='suspended' AND _until IS NOT NULL THEN ' (until ' || _until || ')' ELSE '' END),
          auth.uid(), false);
  RETURN jsonb_build_object('ok', true, 'club_id', m.club_id);
END $function$;

-- Re-apply the three Uitsig suspensions the Treasurer saved on 2 Dec 2026 that the guard silently reverted.
UPDATE public.club_members SET status = 'suspended', suspension_manual = true, suspension_status = 'manual_hold',
  suspension_reason = 'D/O Failed', suspended_at = now(), suspended_until = NULL
WHERE id IN ('b78f9dc0-ccea-4dfc-a820-3935f8929372','0e25d962-0602-4e9f-bd67-575b678cb652','ee7a8a95-dbea-4b5f-a228-a439a1607bbd')
  AND status = 'active';