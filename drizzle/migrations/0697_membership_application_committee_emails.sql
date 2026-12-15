-- Committee emails for a new membership application (Willem, 15 Dec 2026).
-- Approvers are asked to approve; the rest of the committee is informed.
-- Held by app_settings.membership_application_emails_live until the owner
-- has approved the test copy. _test_email queues both versions to one address.
CREATE OR REPLACE FUNCTION public._membership_application_email_committee(_member_id uuid, _test_email text DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE m record; v_club text; v_cat text; v_intro text; n int;
BEGIN
  SELECT cm.id, cm.club_id, cm.name, cm.role::text AS role, cm.is_pending_approval, cm.fee_category_id
    INTO m FROM public.club_members cm WHERE cm.id = _member_id;
  IF NOT FOUND THEN RETURN 0; END IF;
  IF _test_email IS NULL THEN
    IF NOT COALESCE(m.is_pending_approval, false) THEN RETURN 0; END IF;
    IF COALESCE((SELECT value FROM public.app_settings WHERE key = 'membership_application_emails_live'), 'false') <> 'true' THEN
      RETURN 0;
    END IF;
  END IF;
  SELECT name INTO v_club FROM public.clubs WHERE id = m.club_id;
  SELECT name INTO v_cat FROM public.member_fee_categories WHERE id = m.fee_category_id;
  v_intro := COALESCE(NULLIF(trim(m.name), ''), 'A new applicant')
    || CASE WHEN m.role = 'staff' THEN ' has applied to be registered as staff / service provider at '
            ELSE ' has applied for membership at ' END
    || COALESCE(v_club, 'the club')
    || CASE WHEN v_cat IS NOT NULL AND m.role <> 'staff' THEN ' (' || v_cat || ')' ELSE '' END
    || '. ';

  WITH committee AS (
    SELECT cm.id, cm.name, trim(cm.email) AS email,
           (cm.role = 'admin'
            OR (cm.user_id IS NOT NULL AND public.has_club_permission(cm.user_id, m.club_id, 'members.approve'))) AS approver
    FROM public.club_members cm
    JOIN public.clubs c ON c.id = cm.club_id
    WHERE _test_email IS NULL
      AND cm.club_id = m.club_id AND cm.status = 'active'
      AND NOT COALESCE(cm.is_pending_approval, false)
      AND cm.id <> m.id
      AND trim(COALESCE(cm.email, '')) LIKE '%@%'
      AND (cm.role = 'admin'
        OR (cm.user_id IS NOT NULL AND public.has_club_permission(cm.user_id, m.club_id, 'members.approve'))
        OR cm.id IN (c.chairman_member_id, c.vice_chairman_member_id, c.secretary_member_id,
                     c.treasurer_member_id, c.club_captain_member_id, c.club_manager_member_id)
        OR EXISTS (SELECT 1 FROM public.club_offices o WHERE o.club_id = m.club_id
                   AND o.club_member_id = cm.id AND o.ended_at IS NULL))
  ), recipients AS (
    -- One email per address; a shared address gets the approver version.
    SELECT DISTINCT ON (lower(email)) id, name, email, approver
    FROM committee ORDER BY lower(email), approver DESC, id
  ), targets AS (
    SELECT id, name, email, approver FROM recipients
    UNION ALL
    SELECT NULL::uuid, NULL::text, trim(_test_email), t.approver
    FROM (VALUES (true), (false)) AS t(approver)
    WHERE _test_email IS NOT NULL AND trim(_test_email) LIKE '%@%'
  ), ins AS (
    INSERT INTO public.email_outbox (club_id, club_member_id, recipient_email, recipient_name,
                                     subject, body, url, cta_label, kind, ref_id)
    SELECT m.club_id, t.id, t.email, t.name,
      CASE WHEN t.approver THEN 'New membership application – please approve'
           ELSE 'New membership application' END,
      v_intro || CASE WHEN t.approver
        THEN 'Please approve membership: tap the button below, sign in, and approve or decline the application under Members → Membership applications.'
        ELSE 'This is for your information as a committee member – no action is needed from you. The application is waiting for approval by a club admin or a person with members access.' END,
      CASE WHEN t.approver THEN '/club-admin?tab=members&filter=pending' ELSE '/' END,
      CASE WHEN t.approver THEN 'Review application' ELSE 'Open in SquashHub' END,
      'membership_application', m.id
    FROM targets t
    WHERE _test_email IS NOT NULL
       OR NOT EXISTS (SELECT 1 FROM public.email_outbox x
                      WHERE x.kind = 'membership_application' AND x.ref_id = m.id
                        AND lower(x.recipient_email) = lower(t.email))
    RETURNING 1
  ) SELECT count(*) INTO n FROM ins;
  RETURN n;
END;
$function$;

REVOKE ALL ON FUNCTION public._membership_application_email_committee(uuid, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.notify_club_admins_of_application()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF COALESCE(current_setting('app.family_add', true), '') = '1'
     OR EXISTS (SELECT 1 FROM public.club_family_members f
                WHERE f.club_member_id = NEW.id AND f.status <> 'removed') THEN
    RETURN NEW;
  END IF;
  -- Alert admins only once the applicant has finished the signup steps
  -- (a fee category is saved) — never at bare account creation.
  IF NEW.is_pending_approval AND NEW.fee_category_id IS NOT NULL
     AND (TG_OP = 'INSERT' OR OLD.fee_category_id IS NULL) THEN
    INSERT INTO public.notifications (user_id, type, title, message, url, data)
    SELECT DISTINCT cm.user_id, 'membership_application',
           'New membership application',
           COALESCE(NEW.name, 'A new applicant') || ' has applied to join the club. Please approve the membership.',
           '/club-admin?tab=members&filter=pending',
           jsonb_build_object('club_member_id', NEW.id, 'club_id', NEW.club_id)
    FROM public.club_members cm
    WHERE cm.club_id = NEW.club_id
      AND cm.user_id IS NOT NULL
      AND cm.id <> NEW.id
      AND (cm.role = 'admin' OR public.has_club_permission(cm.user_id, NEW.club_id, 'members.approve'));
    -- The committee email must never stop an application from being saved.
    BEGIN
      PERFORM public._membership_application_email_committee(NEW.id);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'membership application committee email failed: %', SQLERRM;
    END;
  END IF;
  RETURN NEW;
END;
$function$;