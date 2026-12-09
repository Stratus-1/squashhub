CREATE TABLE public.club_fee_age_move_ignores (
  club_member_id uuid PRIMARY KEY REFERENCES public.club_members(id) ON DELETE CASCADE,
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  from_category_id uuid NOT NULL,
  ignored_by uuid,
  ignored_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.club_fee_age_move_ignores TO service_role;
ALTER TABLE public.club_fee_age_move_ignores ENABLE ROW LEVEL SECURITY;
CREATE INDEX club_fee_age_move_ignores_club_idx ON public.club_fee_age_move_ignores(club_id);

CREATE OR REPLACE FUNCTION public._club_fee_age_moves_can(p_club_id uuid, p_approve boolean)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT auth.uid() IS NOT NULL AND (
    COALESCE(public.is_club_admin_or_permitted(auth.uid(), p_club_id, CASE WHEN p_approve THEN 'members.edit' ELSE 'members.view' END), false)
    OR COALESCE(public.is_club_admin_or_permitted(auth.uid(), p_club_id, 'fees'), false))
$$;
REVOKE ALL ON FUNCTION public._club_fee_age_moves_can(uuid, boolean) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.club_fee_age_moves(p_club_id uuid)
 RETURNS TABLE(member_id uuid, member_name text, member_number text, from_category_id uuid, from_category text, to_category_id uuid, to_category text, trigger_age integer, age_at_renewal integer, renewal_date date)
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public._club_fee_age_moves_can(p_club_id, false) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY SELECT x.* FROM public._club_fee_age_moves(p_club_id, current_date) x
   WHERE NOT EXISTS (SELECT 1 FROM public.club_fee_age_move_ignores i
                      WHERE i.club_member_id = x.member_id AND i.from_category_id = x.from_category_id);
END $function$;

CREATE OR REPLACE FUNCTION public.club_fee_age_moves_ignored(p_club_id uuid)
 RETURNS TABLE(member_id uuid, member_name text, member_number text, from_category text, ignored_at timestamptz)
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public._club_fee_age_moves_can(p_club_id, false) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT m.id, m.name, m.club_member_number::text, f.name, i.ignored_at
    FROM public.club_fee_age_move_ignores i
    JOIN public.club_members m ON m.id = i.club_member_id AND m.club_id = p_club_id
         AND m.status = 'active' AND m.fee_category_id = i.from_category_id
    JOIN public.member_fee_categories f ON f.id = i.from_category_id
   WHERE i.club_id = p_club_id
   ORDER BY m.name;
END $function$;
REVOKE ALL ON FUNCTION public.club_fee_age_moves_ignored(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.club_fee_age_moves_ignored(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.club_fee_age_move_set_ignored(p_club_id uuid, p_member_id uuid, p_ignored boolean)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_cat uuid; v_cat_name text; v_label text; v_rows int;
BEGIN
  IF NOT public._club_fee_age_moves_can(p_club_id, true) THEN
    RAISE EXCEPTION 'You are not allowed to change members'' fee categories' USING ERRCODE = '42501';
  END IF;
  SELECT m.fee_category_id, f.name INTO v_cat, v_cat_name
    FROM public.club_members m LEFT JOIN public.member_fee_categories f ON f.id = m.fee_category_id
   WHERE m.id = p_member_id AND m.club_id = p_club_id;
  IF NOT FOUND OR v_cat IS NULL THEN
    RAISE EXCEPTION 'Member not found in this club';
  END IF;
  SELECT cm.name INTO v_label FROM public.club_members cm WHERE cm.club_id = p_club_id AND cm.user_id = auth.uid() LIMIT 1;
  IF p_ignored THEN
    INSERT INTO public.club_fee_age_move_ignores (club_member_id, club_id, from_category_id, ignored_by)
    VALUES (p_member_id, p_club_id, v_cat, auth.uid())
    ON CONFLICT (club_member_id) DO UPDATE
      SET from_category_id = EXCLUDED.from_category_id, ignored_by = EXCLUDED.ignored_by, ignored_at = now();
    v_rows := 1;
  ELSE
    DELETE FROM public.club_fee_age_move_ignores WHERE club_member_id = p_member_id AND club_id = p_club_id;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
  END IF;
  IF v_rows > 0 THEN
    INSERT INTO public.audit_events (club_id, actor_user_id, actor_label, entity_type, entity_id, action, reason, after_data)
    VALUES (p_club_id, auth.uid(), v_label, 'club_member', p_member_id,
            CASE WHEN p_ignored THEN 'fee_category_age_move_ignored' ELSE 'fee_category_age_move_ignore_removed' END,
            CASE WHEN p_ignored THEN 'Stays on ' || COALESCE(v_cat_name, 'current fee category') || '; no longer proposed for an age change'
                 ELSE 'Age changes proposed again' END,
            jsonb_build_object('fee_category_id', v_cat, 'fee_category', v_cat_name));
  END IF;
END $function$;
REVOKE ALL ON FUNCTION public.club_fee_age_move_set_ignored(uuid, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.club_fee_age_move_set_ignored(uuid, uuid, boolean) TO authenticated;

-- Approval: Fees permission (Treasurer) as well as members.edit.
DO $do$
DECLARE d text; n text;
BEGIN
  d := pg_get_functiondef('public.club_fee_age_moves_approve_targets(uuid, jsonb)'::regprocedure);
  n := replace(d,
    $a$IF auth.uid() IS NULL
     OR NOT COALESCE(public.is_club_admin_or_permitted(auth.uid(), p_club_id, 'members.edit'), false) THEN$a$,
    $b$IF NOT public._club_fee_age_moves_can(p_club_id, true) THEN$b$);
  IF n = d THEN RAISE EXCEPTION 'approve_targets permission check not found'; END IF;
  EXECUTE n;

  -- Renewal invoices: only the club's finance / fees people may generate them.
  d := pg_get_functiondef('public.generate_member_renewal_invoices(uuid, uuid[], uuid[], uuid[])'::regprocedure);
  n := replace(d,
    $a$USING ERRCODE='42501'; END IF;
  SELECT COALESCE(c.fee_reminder_days_before, 14)$a$,
    $b$USING ERRCODE='42501'; END IF;
  IF auth.uid() IS NOT NULL
     AND NOT COALESCE(public.is_club_admin_or_permitted(auth.uid(), p_club_id, 'finance'), false)
     AND NOT COALESCE(public.is_club_admin_or_permitted(auth.uid(), p_club_id, 'fees'), false) THEN
    RAISE EXCEPTION 'You are not allowed to generate invoices for this club' USING ERRCODE='42501';
  END IF;
  SELECT COALESCE(c.fee_reminder_days_before, 14)$b$);
  IF n = d THEN RAISE EXCEPTION 'generate_member_renewal_invoices anchor not found'; END IF;
  EXECUTE n;
END $do$;

-- The invoice number counter is operational, not a club setting: invoice runs by a Banking holder must not be refused.
CREATE OR REPLACE FUNCTION public.guard_banking_only_write()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE j jsonb; oldj jsonb; cid uuid;
BEGIN
  IF auth.uid() IS NULL OR public.has_role(auth.uid(),'admin'::public.app_role) THEN RETURN NEW; END IF;
  j := to_jsonb(NEW); oldj := CASE WHEN TG_OP='INSERT' THEN '{}'::jsonb ELSE to_jsonb(OLD) END;
  IF TG_TABLE_NAME='clubs' THEN
    cid := NEW.id;
    IF public.is_club_admin_or_permitted(auth.uid(),cid,'club') THEN RETURN NEW; END IF;
  ELSE
    cid := (j->>'club_id')::uuid;
    IF public.is_club_secrets_admin(auth.uid(),cid) THEN RETURN NEW; END IF;
  END IF;
  -- Without banking permission RLS gives no direct write path, so the change comes from a trusted server function.
  IF NOT public.is_club_admin_or_permitted(auth.uid(),cid,'banking') THEN RETURN NEW; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_each(j) e
             WHERE e.value IS DISTINCT FROM oldj->e.key
               AND e.key NOT IN ('id','club_id','created_at','updated_at','bar_card_provider',
                                 'bar_orders_open_until','bar_orders_opened_by','bar_order_process_enabled','member_number_prefix',
                                 'next_invoice_seq')
               AND e.key !~ '(bank|payment|gateway|accepted_payment)') THEN
    RAISE EXCEPTION 'Banking permission only allows bank and payment gateway changes' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END $$;