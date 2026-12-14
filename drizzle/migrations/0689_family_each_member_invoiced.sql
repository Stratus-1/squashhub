-- Family packages where each family member is invoiced and the main member may pay for all.
ALTER TABLE public.member_fee_categories
  ADD COLUMN IF NOT EXISTS family_spouse_category_id uuid REFERENCES public.member_fee_categories(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS family_child_category_id uuid REFERENCES public.member_fee_categories(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS family_next_child_category_id uuid REFERENCES public.member_fee_categories(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS family_other_category_id uuid REFERENCES public.member_fee_categories(id) ON DELETE SET NULL;
COMMENT ON COLUMN public.member_fee_categories.family_spouse_category_id IS 'Membership type given to a spouse added to this package; NULL = family_additional_category_id.';
COMMENT ON COLUMN public.member_fee_categories.family_child_category_id IS 'Membership type given to a child added to this package; NULL = family_additional_category_id.';
COMMENT ON COLUMN public.member_fee_categories.family_next_child_category_id IS 'Membership type from the second child onwards; NULL = the child type.';
COMMENT ON COLUMN public.member_fee_categories.family_other_category_id IS 'Membership type given to another family member; NULL = family_additional_category_id.';

ALTER TABLE public.clubs ADD COLUMN IF NOT EXISTS family_billing_mode text NOT NULL DEFAULT 'primary_pays';
ALTER TABLE public.clubs ADD CONSTRAINT clubs_family_billing_mode_chk CHECK (family_billing_mode IN ('primary_pays','each_invoiced'));
COMMENT ON COLUMN public.clubs.family_billing_mode IS 'primary_pays: family members'' fees are billed to the main member. each_invoiced: every member keeps his own invoice and the main member may pay it.';

ALTER TABLE public.member_account_delegations ADD COLUMN IF NOT EXISTS family_group_id uuid REFERENCES public.club_family_groups(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS member_account_delegations_family_group_idx ON public.member_account_delegations (family_group_id) WHERE family_group_id IS NOT NULL;
COMMENT ON COLUMN public.member_account_delegations.family_group_id IS 'Set when the pay access was created by a family link; only these rows are revoked when the family changes.';

-- Membership type for someone added to a package, by relationship and child order.
CREATE OR REPLACE FUNCTION public._family_member_category(p_primary_category uuid, p_relationship text, p_group uuid, p_member uuid)
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c public.member_fee_categories%ROWTYPE; rel text := lower(coalesce(trim(p_relationship), '')); v_children int;
BEGIN
  SELECT * INTO c FROM public.member_fee_categories WHERE id = p_primary_category;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF rel = 'spouse' THEN RETURN COALESCE(c.family_spouse_category_id, c.family_additional_category_id); END IF;
  IF rel = 'child' THEN
    SELECT count(*) INTO v_children FROM public.club_family_members fm
     WHERE fm.family_group_id = p_group AND fm.status = 'active' AND lower(coalesce(fm.relationship, '')) = 'child'
       AND fm.club_member_id IS DISTINCT FROM p_member;
    IF v_children > 0 AND c.family_next_child_category_id IS NOT NULL THEN RETURN c.family_next_child_category_id; END IF;
    RETURN COALESCE(c.family_child_category_id, c.family_additional_category_id);
  END IF;
  RETURN COALESCE(c.family_other_category_id, c.family_additional_category_id);
END $$;

-- Who a family member's fee is billed to: the main member, or nobody else (own invoice).
CREATE OR REPLACE FUNCTION public._family_payer(p_group uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE WHEN c.family_billing_mode = 'each_invoiced' THEN NULL ELSE g.primary_member_id END
    FROM public.club_family_groups g JOIN public.clubs c ON c.id = g.club_id WHERE g.id = p_group
$$;

-- Keeps the main member's fees-only pay access in step with the family and the club's choice.
CREATE OR REPLACE FUNCTION public._family_sync_pay_access(p_group uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE g public.club_family_groups%ROWTYPE; v_each boolean;
BEGIN
  SELECT * INTO g FROM public.club_family_groups WHERE id = p_group;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT (c.family_billing_mode = 'each_invoiced' AND g.status = 'active') INTO v_each FROM public.clubs c WHERE c.id = g.club_id;

  UPDATE public.member_account_delegations d
     SET status = 'revoked', revoked_at = now()
   WHERE d.family_group_id = p_group AND d.status = 'active'
     AND (NOT v_each OR d.delegate_member_id <> g.primary_member_id
          OR NOT EXISTS (SELECT 1 FROM public.club_family_members fm
                          WHERE fm.family_group_id = p_group AND fm.club_member_id = d.grantor_member_id AND fm.status = 'active'));

  IF v_each THEN
    INSERT INTO public.member_account_delegations (club_id, grantor_member_id, delegate_member_id, scope, status, responded_at, family_group_id)
    SELECT g.club_id, fm.club_member_id, g.primary_member_id, 'fees', 'active', now(), p_group
      FROM public.club_family_members fm
     WHERE fm.family_group_id = p_group AND fm.status = 'active' AND fm.club_member_id <> g.primary_member_id
       AND NOT EXISTS (SELECT 1 FROM public.member_account_delegations d
                        WHERE d.grantor_member_id = fm.club_member_id AND d.delegate_member_id = g.primary_member_id AND d.status = 'active');
  END IF;
END $$;
REVOKE ALL ON FUNCTION public._family_member_category(uuid, text, uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._family_payer(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._family_sync_pay_access(uuid) FROM PUBLIC, anon, authenticated;

-- Activation: membership type by relationship; fee billed per the club's choice; pay access for the main member.
DO $$
DECLARE v_def text; v_new text; r record;
BEGIN
  SELECT pg_get_functiondef('public._chairman_family_activate_approved(uuid)'::regprocedure) INTO v_def;
  v_new := v_def;
  FOR r IN SELECT * FROM (VALUES
     ('WHERE id = v_cat.family_additional_category_id;', 'WHERE id = public._family_member_category(v_cat.id, v_row.relationship, v_group.id, v_member.id);'),
     (E'            v_primary.id, v_group.id);', E'            public._family_payer(v_group.id), v_group.id);'),
     ('SET paid_by_member_id = v_primary.id, family_group_id = v_group.id', 'SET paid_by_member_id = public._family_payer(v_group.id), family_group_id = v_group.id'),
     (E'  INSERT INTO public.notifications (user_id, club_member_id, title, message, type, url)\n  VALUES (v_primary.user_id,', E'  PERFORM public._family_sync_pay_access(v_group.id);\n\n  INSERT INTO public.notifications (user_id, club_member_id, title, message, type, url)\n  VALUES (v_primary.user_id,')
   ) AS t(old, new)
  LOOP
    IF position(r.old in v_new) = 0 THEN RAISE EXCEPTION 'Anchor not found: %', r.old; END IF;
    v_new := replace(v_new, r.old, r.new);
  END LOOP;
  EXECUTE v_new;

  -- Removing someone from a family ends the main member's pay access to that account.
  SELECT pg_get_functiondef('public.family_remove_member(uuid, uuid)'::regprocedure) INTO v_def;
  v_new := replace(v_def, E'AND paid = false AND family_group_id = v_row.family_group_id;\nEND;',
                          E'AND paid = false AND family_group_id = v_row.family_group_id;\n  PERFORM public._family_sync_pay_access(v_row.family_group_id);\nEND;');
  IF v_new = v_def THEN RAISE EXCEPTION 'Anchor not found in family_remove_member'; END IF;
  EXECUTE v_new;
END $$;

-- Club's choice of who pays, applied to the families that already exist.
CREATE OR REPLACE FUNCTION public.family_set_billing_mode(_club_id uuid, _mode text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE g record; v_old text;
BEGIN
  IF auth.uid() IS NULL OR NOT (COALESCE(public.is_club_admin(auth.uid(), _club_id), false)
       OR COALESCE(public.is_club_admin_or_permitted(auth.uid(), _club_id, 'fees'), false)) THEN
    RAISE EXCEPTION 'Not allowed to change family settings' USING ERRCODE = '42501';
  END IF;
  IF _mode NOT IN ('primary_pays', 'each_invoiced') THEN RAISE EXCEPTION 'Unknown choice'; END IF;
  SELECT family_billing_mode INTO v_old FROM public.clubs WHERE id = _club_id FOR UPDATE;
  IF v_old = _mode THEN RETURN; END IF;
  UPDATE public.clubs SET family_billing_mode = _mode WHERE id = _club_id;
  FOR g IN SELECT id, primary_member_id FROM public.club_family_groups WHERE club_id = _club_id AND status = 'active' LOOP
    UPDATE public.club_member_fee_payments f
       SET paid_by_member_id = CASE WHEN _mode = 'each_invoiced' THEN NULL ELSE g.primary_member_id END
     WHERE f.family_group_id = g.id AND f.paid = false AND f.club_member_id <> g.primary_member_id
       AND EXISTS (SELECT 1 FROM public.club_family_members fm WHERE fm.family_group_id = g.id AND fm.club_member_id = f.club_member_id AND fm.status = 'active');
    PERFORM public._family_sync_pay_access(g.id);
  END LOOP;
  INSERT INTO public.audit_events (club_id, actor_user_id, action, entity_type, before_data, after_data)
  VALUES (_club_id, auth.uid(), 'family_billing_mode_set', 'clubs', jsonb_build_object('mode', v_old), jsonb_build_object('mode', _mode));
END $$;

-- A club administrator links an existing member into a family. Active at once; no fee is created.
CREATE OR REPLACE FUNCTION public.family_admin_link(_primary_member_id uuid, _member_id uuid, _relationship text, _category_id uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE p public.club_members%ROWTYPE; t public.club_members%ROWTYPE; c public.member_fee_categories%ROWTYPE;
        g public.club_family_groups%ROWTYPE; v_cat uuid; v_row uuid; ctx uuid; v_cat_name text;
        rel text := NULLIF(lower(trim(coalesce(_relationship, ''))), '');
BEGIN
  SELECT * INTO p FROM public.club_members WHERE id = _primary_member_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Main member not found'; END IF;
  IF auth.uid() IS NULL OR NOT (COALESCE(public.is_club_admin(auth.uid(), p.club_id), false)
       OR COALESCE(public.has_club_permission(auth.uid(), p.club_id, 'members.approve'), false)) THEN
    RAISE EXCEPTION 'Not allowed to link families' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO t FROM public.club_members WHERE id = _member_id AND club_id = p.club_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Member not found in this club'; END IF;
  IF t.id = p.id THEN RAISE EXCEPTION 'The main member cannot be added to his own family'; END IF;
  IF rel IS NULL OR rel NOT IN ('spouse', 'child', 'other') THEN RAISE EXCEPTION 'Choose how this person is related'; END IF;
  SELECT * INTO c FROM public.member_fee_categories WHERE id = p.fee_category_id AND club_id = p.club_id;
  IF NOT FOUND OR COALESCE(c.family_role, '') <> 'primary' THEN
    RAISE EXCEPTION 'The main member is not on a family package. Mark his membership type as a family package under Fees first.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.club_family_members WHERE club_member_id = t.id AND status <> 'removed') THEN
    RAISE EXCEPTION 'That person is already linked to a family';
  END IF;
  IF EXISTS (SELECT 1 FROM public.club_family_members fm JOIN public.club_family_groups og ON og.id = fm.family_group_id
              WHERE og.primary_member_id = t.id AND og.status = 'active' AND fm.status <> 'removed' AND fm.club_member_id <> t.id) THEN
    RAISE EXCEPTION 'That person is the main member of another family';
  END IF;
  IF EXISTS (SELECT 1 FROM public.club_family_members WHERE club_member_id = p.id AND status <> 'removed'
               AND lower(coalesce(relationship, '')) <> 'primary') THEN
    RAISE EXCEPTION 'The main member is already linked under another family';
  END IF;

  SELECT * INTO g FROM public.club_family_groups WHERE club_id = p.club_id AND primary_member_id = p.id AND status = 'active'
   ORDER BY season_year DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN
    INSERT INTO public.club_family_groups (club_id, primary_member_id, season_year)
    VALUES (p.club_id, p.id, EXTRACT(year FROM now())::int) RETURNING * INTO g;
  END IF;

  IF _category_id IS NOT NULL THEN
    SELECT id INTO v_cat FROM public.member_fee_categories WHERE id = _category_id AND club_id = p.club_id;
    IF v_cat IS NULL THEN RAISE EXCEPTION 'Membership type not found in this club'; END IF;
  ELSE
    v_cat := public._family_member_category(c.id, rel, g.id, t.id);
  END IF;

  INSERT INTO public.club_family_members (family_group_id, club_member_id, relationship, status, is_new_member, accepted_at)
  VALUES (g.id, t.id, rel, 'invited', false, now()) RETURNING id INTO v_row;
  UPDATE public.club_family_members
     SET approval_status = 'approved', approved_by = auth.uid(), approved_at = now(), status = 'active', confirmed_at = now()
   WHERE id = v_row;

  IF public.is_club_chairman(auth.uid(), p.club_id) THEN
    INSERT INTO public.chairman_action_context (club_id, member_id, action) VALUES (p.club_id, t.id, 'family') RETURNING id INTO ctx;
  END IF;
  IF v_cat IS NOT NULL AND t.fee_category_id IS DISTINCT FROM v_cat THEN
    UPDATE public.club_members SET fee_category_id = v_cat, updated_at = now() WHERE id = t.id;
  END IF;
  SELECT name INTO v_cat_name FROM public.member_fee_categories WHERE id = COALESCE(v_cat, t.fee_category_id);
  -- Unpaid membership fees already raised follow the club's choice of who pays.
  UPDATE public.club_member_fee_payments f
     SET family_group_id = g.id, paid_by_member_id = public._family_payer(g.id)
   WHERE f.club_member_id = t.id AND f.paid = false
     AND (f.fee_type = 'club' OR (f.fee_type = 'renewal' AND v_cat_name IS NOT NULL AND f.fee_label LIKE '% — ' || v_cat_name));
  IF ctx IS NOT NULL THEN DELETE FROM public.chairman_action_context WHERE id = ctx; END IF;

  PERFORM public._family_sync_pay_access(g.id);

  IF t.user_id IS NOT NULL AND rel <> 'child' THEN
    INSERT INTO public.notifications (user_id, club_member_id, title, message, type, url)
    VALUES (t.user_id, t.id, 'Family membership linked',
            'The club linked you to ' || COALESCE(p.name, 'a member') || '''s family. '
            || CASE WHEN public._family_payer(g.id) IS NULL
                 THEN COALESCE(p.name, 'The main member') || ' can see and pay your membership fees; you can also pay them yourself.'
                 ELSE 'Your membership fee is billed to ' || COALESCE(p.name, 'the main member') || '.' END,
            'general', '/my-account');
  END IF;
  INSERT INTO public.audit_events (club_id, actor_user_id, action, entity_type, entity_id, after_data)
  VALUES (p.club_id, auth.uid(), 'family_member_linked', 'club_family_members', v_row,
          jsonb_build_object('primary_member_id', p.id, 'member_id', t.id, 'relationship', rel,
                             'previous_category_id', t.fee_category_id, 'category_id', COALESCE(v_cat, t.fee_category_id)));
  RETURN v_row;
END $$;

-- A club administrator takes a member out of a family. The membership type is left for the admin to set.
CREATE OR REPLACE FUNCTION public.family_admin_unlink(_family_member_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r public.club_family_members%ROWTYPE; g public.club_family_groups%ROWTYPE; ctx uuid;
BEGIN
  SELECT * INTO r FROM public.club_family_members WHERE id = _family_member_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Family member not found'; END IF;
  SELECT * INTO g FROM public.club_family_groups WHERE id = r.family_group_id;
  IF auth.uid() IS NULL OR NOT (COALESCE(public.is_club_admin(auth.uid(), g.club_id), false)
       OR COALESCE(public.has_club_permission(auth.uid(), g.club_id, 'members.approve'), false)) THEN
    RAISE EXCEPTION 'Not allowed to change families' USING ERRCODE = '42501';
  END IF;
  IF r.status = 'removed' THEN RETURN; END IF;
  UPDATE public.club_family_members SET status = 'removed', removed_at = now() WHERE id = r.id;
  IF public.is_club_chairman(auth.uid(), g.club_id) THEN
    INSERT INTO public.chairman_action_context (club_id, member_id, action) VALUES (g.club_id, r.club_member_id, 'family') RETURNING id INTO ctx;
  END IF;
  UPDATE public.club_member_fee_payments SET paid_by_member_id = NULL
   WHERE club_member_id = r.club_member_id AND paid = false AND family_group_id = g.id;
  IF ctx IS NOT NULL THEN DELETE FROM public.chairman_action_context WHERE id = ctx; END IF;
  PERFORM public._family_sync_pay_access(g.id);
  INSERT INTO public.audit_events (club_id, actor_user_id, action, entity_type, entity_id, before_data)
  VALUES (g.club_id, auth.uid(), 'family_member_unlinked', 'club_family_members', r.id,
          jsonb_build_object('primary_member_id', g.primary_member_id, 'member_id', r.club_member_id, 'relationship', r.relationship));
END $$;

-- Unpaid fees of the family members a main member may pay (each member invoiced separately).
CREATE OR REPLACE FUNCTION public.my_family_fees(_club_member_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE m public.club_members%ROWTYPE; v_mode text;
BEGIN
  SELECT * INTO m FROM public.club_members WHERE id = _club_member_id;
  IF NOT FOUND OR auth.uid() IS NULL OR NOT (COALESCE(m.user_id = auth.uid(), false) OR COALESCE(public.is_club_admin(auth.uid(), m.club_id), false)) THEN
    RETURN '[]'::jsonb;
  END IF;
  SELECT family_billing_mode INTO v_mode FROM public.clubs WHERE id = m.club_id;
  IF v_mode <> 'each_invoiced' THEN RETURN '[]'::jsonb; END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
             'id', f.id, 'club_member_id', f.club_member_id, 'member_name', fmn.name, 'relationship', fm.relationship,
             'fee_label', f.fee_label, 'fee_type', f.fee_type, 'amount', f.amount, 'paid', f.paid,
             'invoice_number', f.invoice_number, 'invoice_issued_at', f.invoice_issued_at, 'invoice_due_date', f.invoice_due_date)
           ORDER BY fmn.name, f.created_at)
      FROM public.club_family_groups g
      JOIN public.club_family_members fm ON fm.family_group_id = g.id AND fm.status = 'active' AND fm.club_member_id <> g.primary_member_id
      JOIN public.club_members fmn ON fmn.id = fm.club_member_id AND fmn.club_id = m.club_id
      JOIN public.club_member_fee_payments f ON f.club_member_id = fm.club_member_id
     WHERE g.primary_member_id = m.id AND g.status = 'active'
       AND f.paid = false AND COALESCE(f.amount, 0) > 0 AND f.paid_by_member_id IS NULL
       AND COALESCE(f.fee_type, '') NOT IN ('club_payable_assoc', 'club_payable_national')
       AND (f.fee_type <> 'renewal' OR f.invoice_issued_at IS NOT NULL)
  ), '[]'::jsonb);
END $$;

REVOKE ALL ON FUNCTION public.family_set_billing_mode(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.family_admin_link(uuid, uuid, text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.family_admin_unlink(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.my_family_fees(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.family_set_billing_mode(uuid, text), public.family_admin_link(uuid, uuid, text, uuid),
  public.family_admin_unlink(uuid), public.my_family_fees(uuid) TO authenticated, service_role;
