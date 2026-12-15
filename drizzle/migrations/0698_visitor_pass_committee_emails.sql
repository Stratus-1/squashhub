-- Committee emails when a visitor takes a pass (Willem, 15 Dec 2026).
-- Sent once the pass is settled: "please approve" to club admins where the club
-- requires pass approval, information-only otherwise. Shares the hold switch
-- app_settings.membership_application_emails_live with the application emails.
CREATE OR REPLACE FUNCTION public._visitor_pass_email_committee(_pass_id uuid, _test_email text DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE p public.club_visitor_passes; v_name text; v_club text; v_label text; v_intro text; v_until text; n int;
BEGIN
  SELECT * INTO p FROM public.club_visitor_passes WHERE id = _pass_id;
  IF NOT FOUND THEN RETURN 0; END IF;
  IF _test_email IS NULL THEN
    IF p.status NOT IN ('pending_approval', 'active') THEN RETURN 0; END IF;
    IF COALESCE((SELECT value FROM public.app_settings WHERE key = 'membership_application_emails_live'), 'false') <> 'true' THEN
      RETURN 0;
    END IF;
  END IF;
  SELECT NULLIF(trim(name), '') INTO v_name FROM public.club_members WHERE id = p.club_member_id;
  SELECT name INTO v_club FROM public.clubs WHERE id = p.club_id;
  v_label := CASE p.pass_kind WHEN 'day' THEN 'Day pass' WHEN 'three_day' THEN '3-day pass'
                              WHEN 'month' THEN 'Monthly pass' ELSE 'visitor pass' END;
  v_intro := COALESCE(v_name, 'A visitor') || ' has registered as a visitor at ' || COALESCE(v_club, 'the club')
    || CASE WHEN COALESCE(p.amount, 0) > 0 THEN ' and paid for a ' ELSE ' and taken a free ' END
    || v_label || '. ';
  v_until := CASE WHEN p.valid_until IS NOT NULL
    THEN 'The pass is valid until ' || to_char(p.valid_until AT TIME ZONE 'Africa/Johannesburg', 'FMDD Mon YYYY HH24:MI') || '. '
    ELSE '' END;

  WITH committee AS (
    SELECT cm.id, cm.name, trim(cm.email) AS email,
           (cm.user_id IS NOT NULL AND public.is_club_admin(cm.user_id, p.club_id)) AS approver
    FROM public.club_members cm
    JOIN public.clubs c ON c.id = cm.club_id
    WHERE _test_email IS NULL
      AND cm.club_id = p.club_id AND cm.status = 'active'
      AND NOT COALESCE(cm.is_pending_approval, false)
      AND cm.id <> p.club_member_id
      AND trim(COALESCE(cm.email, '')) LIKE '%@%'
      AND (cm.role = 'admin'
        OR (cm.user_id IS NOT NULL AND public.is_club_admin(cm.user_id, p.club_id))
        OR (cm.user_id IS NOT NULL AND public.has_club_permission(cm.user_id, p.club_id, 'members.approve'))
        OR cm.id IN (c.chairman_member_id, c.vice_chairman_member_id, c.secretary_member_id,
                     c.treasurer_member_id, c.club_captain_member_id, c.club_manager_member_id)
        OR EXISTS (SELECT 1 FROM public.club_offices o WHERE o.club_id = p.club_id
                   AND o.club_member_id = cm.id AND o.ended_at IS NULL))
  ), recipients AS (
    -- One email per address; a shared address gets the approver version.
    SELECT DISTINCT ON (lower(email)) id, name, email, approver
    FROM committee ORDER BY lower(email), approver DESC, id
  ), targets AS (
    SELECT id, name, email, approver, (p.status = 'pending_approval') AS needs FROM recipients
    UNION ALL
    SELECT NULL::uuid, NULL::text, trim(_test_email), t.approver, t.needs
    FROM (VALUES (true, true), (false, true), (false, false)) AS t(approver, needs)
    WHERE _test_email IS NOT NULL AND trim(_test_email) LIKE '%@%'
  ), ins AS (
    INSERT INTO public.email_outbox (club_id, club_member_id, recipient_email, recipient_name,
                                     subject, body, url, cta_label, kind, ref_id)
    SELECT p.club_id, t.id, t.email, t.name,
      CASE WHEN t.needs AND t.approver THEN 'Visitor pass – please approve'
           WHEN t.needs THEN 'Visitor pass waiting for approval'
           ELSE 'New visitor pass' END,
      v_intro || CASE
        WHEN t.needs AND t.approver
          THEN 'Please approve the visitor pass: tap the button below, sign in, and approve or decline it under Visitors → Visitor passes. The visitor cannot book a court until it is approved.'
        WHEN t.needs
          THEN 'This is for your information as a committee member – no action is needed from you. The pass is waiting for approval by a club admin.'
        ELSE v_until || 'This is for your information as a committee member – your club does not ask for visitor passes to be approved, so no action is needed.' END,
      CASE WHEN t.needs AND t.approver THEN '/club-admin?tab=visitors' ELSE '/' END,
      CASE WHEN t.needs AND t.approver THEN 'Review visitor pass' ELSE 'Open in SquashHub' END,
      'visitor_pass', p.id
    FROM targets t
    WHERE _test_email IS NOT NULL
       OR NOT EXISTS (SELECT 1 FROM public.email_outbox x
                      WHERE x.kind = 'visitor_pass' AND x.ref_id = p.id
                        AND lower(x.recipient_email) = lower(t.email))
    RETURNING 1
  ) SELECT count(*) INTO n FROM ins;
  RETURN n;
END;
$function$;

REVOKE ALL ON FUNCTION public._visitor_pass_email_committee(uuid, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.notify_committee_of_visitor_pass()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.status IN ('pending_approval', 'active')
     AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
    -- The committee email must never stop a visitor pass from being saved.
    BEGIN
      PERFORM public._visitor_pass_email_committee(NEW.id);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'visitor pass committee email failed: %', SQLERRM;
    END;
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.notify_committee_of_visitor_pass() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_notify_committee_of_visitor_pass ON public.club_visitor_passes;
CREATE TRIGGER trg_notify_committee_of_visitor_pass
AFTER INSERT OR UPDATE OF status ON public.club_visitor_passes
FOR EACH ROW EXECUTE FUNCTION public.notify_committee_of_visitor_pass();