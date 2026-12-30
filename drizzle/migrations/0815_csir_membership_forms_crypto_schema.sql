-- Qualify pgcrypto helpers explicitly: this function runs with search_path = public.
-- No table, policy, grant, recipient or delivery-rule change.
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
  VALUES (m.club_id, m.id, encode(extensions.gen_random_bytes(32), 'hex'))
  ON CONFLICT (club_member_id, form_year) DO UPDATE SET updated_at = now()
  RETURNING * INTO s;
  IF s.invitation_sent_at IS NOT NULL OR s.status = 'submitted' THEN RETURN s.id; END IF;

  v_live := COALESCE((SELECT value FROM public.app_settings WHERE key = 'csir_membership_forms_live'), 'false') = 'true';
  v_recipient := trim(COALESCE(_test_email, m.email, ''));
  IF (_test_email IS NULL AND NOT v_live) OR v_recipient NOT LIKE '%@%' THEN RETURN s.id; END IF;

  v_token := encode(extensions.gen_random_bytes(24), 'hex');
  UPDATE public.csir_membership_form_submissions
     SET token_hash = encode(extensions.digest(v_token, 'sha256'), 'hex'), updated_at = now()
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
