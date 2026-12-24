CREATE OR REPLACE FUNCTION public.notify_club_admins_of_application()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF COALESCE(current_setting('app.family_add', true), '') = '1'
     OR EXISTS (SELECT 1 FROM public.club_family_members f WHERE f.club_member_id = NEW.id AND f.status <> 'removed') THEN
    RETURN NEW;
  END IF;
  IF NOT COALESCE(NEW.is_pending_approval, false) OR NEW.role::text = 'staff' THEN RETURN NEW; END IF;
  -- An unfinished application stays visible and actionable for an authorised approver.
  INSERT INTO public.notifications (user_id, type, title, message, url, data)
  SELECT DISTINCT cm.user_id, 'membership_application', 'New membership application',
    COALESCE(NEW.name, 'A new applicant') || CASE WHEN NEW.fee_category_id IS NULL
      THEN ' has a pending membership application. Choose a membership category to approve them. Full payment is not required for ordinary membership approval.'
      ELSE ' has applied to join the club. Please approve the membership.' END,
    '/club-admin?tab=members&filter=pending',
    jsonb_build_object('club_member_id', NEW.id, 'club_id', NEW.club_id, 'suppress_email', true, 'suppress_push', NEW.fee_category_id IS NULL)
  FROM public.club_members cm
  WHERE cm.club_id = NEW.club_id AND cm.user_id IS NOT NULL AND cm.id <> NEW.id
    AND cm.status::text = 'active' AND NOT COALESCE(cm.is_pending_approval, false)
    AND (cm.role = 'admin' OR public.has_club_permission(cm.user_id, NEW.club_id, 'members.approve'))
    AND NOT EXISTS (SELECT 1 FROM public.notifications n WHERE n.user_id = cm.user_id
      AND n.type = 'membership_application' AND n.data->>'club_member_id' = NEW.id::text);
  -- Completed signup retains the existing, separately approved committee email path.
  IF NEW.fee_category_id IS NOT NULL AND (TG_OP = 'INSERT' OR OLD.fee_category_id IS NULL) THEN
    UPDATE public.notifications SET read = false,
      message = COALESCE(NEW.name, 'A new applicant') || ' has applied to join the club. Please approve the membership.'
    WHERE type = 'membership_application' AND data->>'club_member_id' = NEW.id::text
      AND EXISTS (SELECT 1 FROM public.club_members cm WHERE cm.club_id = NEW.club_id AND cm.user_id = notifications.user_id
        AND cm.status::text = 'active' AND NOT COALESCE(cm.is_pending_approval, false)
        AND (cm.role = 'admin' OR public.has_club_permission(cm.user_id, NEW.club_id, 'members.approve')));
    BEGIN
      PERFORM public._membership_application_email_committee(NEW.id);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'membership application committee email failed: %', SQLERRM;
    END;
  END IF;
  RETURN NEW;
END;
$function$;