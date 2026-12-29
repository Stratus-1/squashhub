-- CSIR new-member forms: private link at application, two signed PDFs for the squash committee.
-- The delivery switch starts OFF. No existing member, application, fee or email is changed.
CREATE TABLE IF NOT EXISTS public.csir_membership_form_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  club_member_id uuid NOT NULL REFERENCES public.club_members(id) ON DELETE CASCADE,
  form_year integer NOT NULL DEFAULT 2027,
  token_hash text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','submitted')),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  signature_path text,
  guardian_signature_path text,
  membership_pdf_path text,
  access_pdf_path text,
  invitation_sent_at timestamptz,
  submitted_at timestamptz,
  committee_emailed_at timestamptz,
  committee_recipients text[] NOT NULL DEFAULT '{}',
  email_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT csir_membership_form_submissions_member_year_key UNIQUE (club_member_id, form_year),
  CONSTRAINT csir_membership_form_submissions_token_key UNIQUE (token_hash),
  CONSTRAINT csir_membership_form_submissions_token_format CHECK (token_hash ~ '^[0-9a-f]{64}$')
);
CREATE INDEX IF NOT EXISTS csir_membership_form_submissions_club_idx
  ON public.csir_membership_form_submissions (club_id, created_at DESC);
CREATE INDEX IF NOT EXISTS csir_membership_form_submissions_member_idx
  ON public.csir_membership_form_submissions (club_member_id);

REVOKE ALL ON TABLE public.csir_membership_form_submissions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.csir_membership_form_submissions TO authenticated;
GRANT ALL ON TABLE public.csir_membership_form_submissions TO service_role;
ALTER TABLE public.csir_membership_form_submissions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Membership approvers read CSIR form submissions" ON public.csir_membership_form_submissions;
CREATE POLICY "Membership approvers read CSIR form submissions"
  ON public.csir_membership_form_submissions FOR SELECT TO authenticated
  USING (public.is_club_admin(auth.uid(), club_id)
         OR public.has_club_permission(auth.uid(), club_id, 'members.approve'));

DROP TRIGGER IF EXISTS csir_membership_form_submissions_updated_at ON public.csir_membership_form_submissions;
CREATE TRIGGER csir_membership_form_submissions_updated_at
  BEFORE UPDATE ON public.csir_membership_form_submissions
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

INSERT INTO public.app_settings (key, value) VALUES ('csir_membership_forms_live', 'false')
ON CONFLICT (key) DO NOTHING;

-- Private bucket csir-application-forms is created with the Storage API, not SQL.

-- Same committee audience as the existing membership-application emails. The CSIR
-- Sports Club office address is deliberately not added here.
CREATE OR REPLACE FUNCTION public._csir_membership_form_committee_recipients(p_club_id uuid)
RETURNS TABLE (club_member_id uuid, name text, email text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH committee AS (
    SELECT cm.id, cm.name, trim(cm.email) AS email,
           (cm.role = 'admin'
            OR (cm.user_id IS NOT NULL AND public.has_club_permission(cm.user_id, p_club_id, 'members.approve'))) AS approver
    FROM public.club_members cm
    JOIN public.clubs c ON c.id = cm.club_id
    WHERE cm.club_id = p_club_id AND cm.status = 'active'
      AND NOT COALESCE(cm.is_pending_approval, false)
      AND trim(COALESCE(cm.email, '')) LIKE '%@%'
      AND (cm.role = 'admin'
        OR (cm.user_id IS NOT NULL AND public.has_club_permission(cm.user_id, p_club_id, 'members.approve'))
        OR cm.id IN (c.chairman_member_id, c.vice_chairman_member_id, c.secretary_member_id,
                     c.treasurer_member_id, c.club_captain_member_id, c.club_manager_member_id)
        OR EXISTS (SELECT 1 FROM public.club_offices o WHERE o.club_id = p_club_id
                   AND o.club_member_id = cm.id AND o.ended_at IS NULL))
  )
  SELECT DISTINCT ON (lower(email)) id, name, email
  FROM committee ORDER BY lower(email), approver DESC, id;
$$;
REVOKE ALL ON FUNCTION public._csir_membership_form_committee_recipients(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._csir_membership_form_committee_recipients(uuid) TO service_role;

-- Creates the private submission and queues the applicant's own link. A test
-- address can be supplied by the service role; it never enables live delivery.
CREATE OR REPLACE FUNCTION public._csir_membership_forms_invite(_member_id uuid, _test_email text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  m record;
  s public.csir_membership_form_submissions%ROWTYPE;
  v_token text;
  v_recipient text;
  v_live boolean;
BEGIN
  SELECT cm.id, cm.club_id, cm.name, cm.email, cm.role::text AS role,
         cm.is_pending_approval, cm.fee_category_id, cm.join_source, cm.join_kind,
         c.subdomain
    INTO m
    FROM public.club_members cm JOIN public.clubs c ON c.id = cm.club_id
   WHERE cm.id = _member_id AND c.subdomain = 'csi';
  IF NOT FOUND OR NOT COALESCE(m.is_pending_approval, false) OR m.fee_category_id IS NULL
     OR m.role IN ('staff','visitor','temporary')
     OR m.join_source IS NOT NULL OR m.join_kind IS NOT NULL THEN
    RETURN NULL;
  END IF;
  IF COALESCE(current_setting('app.family_add', true), '') = '1'
     OR EXISTS (SELECT 1 FROM public.club_family_members f
                WHERE f.club_member_id = m.id AND f.status <> 'removed') THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.csir_membership_form_submissions (club_id, club_member_id, token_hash)
  VALUES (m.club_id, m.id, encode(gen_random_bytes(32), 'hex'))
  ON CONFLICT (club_member_id, form_year) DO UPDATE SET updated_at = now()
  RETURNING * INTO s;
  IF s.invitation_sent_at IS NOT NULL OR s.status = 'submitted' THEN RETURN s.id; END IF;

  v_live := COALESCE((SELECT value FROM public.app_settings WHERE key = 'csir_membership_forms_live'), 'false') = 'true';
  v_recipient := trim(COALESCE(_test_email, m.email, ''));
  IF (_test_email IS NULL AND NOT v_live) OR v_recipient NOT LIKE '%@%' THEN RETURN s.id; END IF;

  v_token := encode(gen_random_bytes(24), 'hex');
  UPDATE public.csir_membership_form_submissions
     SET token_hash = encode(digest(v_token, 'sha256'), 'hex'), updated_at = now()
   WHERE id = s.id RETURNING * INTO s;

  IF NOT EXISTS (SELECT 1 FROM public.email_outbox x
                 WHERE x.kind = 'csir_membership_forms' AND x.ref_id = m.id
                   AND lower(x.recipient_email) = lower(v_recipient)) THEN
    INSERT INTO public.email_outbox
      (club_id, club_member_id, recipient_email, recipient_name, subject, body, url, cta_label, kind, ref_id)
    VALUES
      (m.club_id, m.id, v_recipient, m.name,
       CASE WHEN _test_email IS NULL THEN 'Complete your CSIR Squash membership forms'
            ELSE '[TEST] Complete your CSIR Squash membership forms' END,
       'Dear ' || COALESCE(NULLIF(trim(m.name), ''), 'Applicant') || E',\n\n'
       || 'Thank you for applying to CSIR Squash. Please complete and electronically sign both CSIR forms: '
       || 'the Sports Club Membership Application Form 2027 and the Application for Access ID Card. '
       || 'Use your private link below; no SquashHub login is needed. You can download both signed forms when you finish.' ||
       CASE WHEN _test_email IS NULL THEN '' ELSE E'\n\nTEST COPY — this was sent to the approved test address only.' END,
       'https://' || m.subdomain || '.squashhub.co.za/csir-application/' || v_token,
       'Complete & sign forms', 'csir_membership_forms', m.id);
  END IF;
  IF _test_email IS NULL THEN
    UPDATE public.csir_membership_form_submissions SET invitation_sent_at = now() WHERE id = s.id;
  END IF;
  RETURN s.id;
END;
$$;
REVOKE ALL ON FUNCTION public._csir_membership_forms_invite(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._csir_membership_forms_invite(uuid, text) TO service_role;

-- Preserve the existing committee notification and add the CSIR invitation only
-- after the applicant has completed the signup steps (fee category is saved).
CREATE OR REPLACE FUNCTION public.notify_club_admins_of_application()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
  IF COALESCE(current_setting('app.family_add', true), '') = '1'
     OR EXISTS (SELECT 1 FROM public.club_family_members f
                WHERE f.club_member_id = NEW.id AND f.status <> 'removed') THEN
    RETURN NEW;
  END IF;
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
    BEGIN
      PERFORM public._membership_application_email_committee(NEW.id);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'membership application committee email failed: %', SQLERRM;
    END;
    BEGIN
      PERFORM public._csir_membership_forms_invite(NEW.id);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'CSIR membership forms invitation failed: %', SQLERRM;
    END;
  END IF;
  RETURN NEW;
END;
$function$;
