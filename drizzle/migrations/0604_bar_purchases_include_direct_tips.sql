CREATE OR REPLACE FUNCTION public.my_bar_purchases(_club_id uuid, _club_member_id uuid, p_sync_secret text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE m public.club_members%ROWTYPE;
BEGIN
  IF p_sync_secret IS NOT NULL THEN
    IF public.mobile_internal_secret_ok(p_sync_secret) IS NOT TRUE THEN
      RAISE EXCEPTION 'Not allowed' USING ERRCODE='42501';
    END IF;
    SELECT * INTO m FROM public.club_members WHERE id = _club_member_id AND club_id = _club_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Membership not found at this club' USING ERRCODE='42501'; END IF;
  ELSE
    IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in to view your purchases' USING ERRCODE='42501'; END IF;
    SELECT * INTO m FROM public.club_members WHERE id = _club_member_id AND club_id = _club_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Membership not found at this club' USING ERRCODE='42501'; END IF;
    -- Own purchases, club admins, or anyone with this club's Finance permission
    -- (treasurers read the same lines on the admin Member Statement).
    IF m.user_id IS DISTINCT FROM auth.uid()
       AND NOT public.is_club_admin(auth.uid(), _club_id)
       AND NOT public.is_club_admin_or_permitted(auth.uid(), _club_id, 'finance.view') THEN
      RAISE EXCEPTION 'This membership is not yours' USING ERRCODE='42501';
    END IF;
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(row ORDER BY row->>'created_at' DESC) FROM (
      SELECT jsonb_build_object('id', e.id, 'created_at', e.created_at,
               'item_name', COALESCE(b.name, 'Item'), 'quantity', e.quantity, 'total', e.total,
               'method', 'account', 'payment_group', NULL) AS row
        FROM public.bar_tab_entries e LEFT JOIN public.bar_items b ON b.id = e.bar_item_id
       WHERE e.club_id = _club_id AND e.club_member_id = _club_member_id
      UNION ALL
      SELECT jsonb_build_object('id', s.id, 'created_at', s.created_at,
               'item_name', COALESCE(b.name, 'Item'), 'quantity', s.quantity, 'total', s.total,
               'method', CASE WHEN s.payment_status IN ('on_tab','pending') THEN 'unpaid'
                              WHEN g.settled_method = 'member_account' AND s.payment_status = 'paid' THEN 'account'
                              WHEN s.payment_method IN ('cash','card','online','account') THEN s.payment_method
                              WHEN s.payment_method = 'terminal' THEN 'card'
                              ELSE COALESCE(s.payment_method, 'other') END,
               'payment_group', COALESCE(s.payment_reference, s.guest_tab_id::text, s.id::text)) AS row
        FROM public.bar_visitor_sales s
        LEFT JOIN public.bar_items b ON b.id = s.bar_item_id
        LEFT JOIN public.bar_guest_tabs g ON g.id = s.guest_tab_id
       WHERE s.club_id = _club_id
         AND (s.payment_status IN ('paid','awaiting_cash','awaiting_terminal')
              OR (s.payment_status IN ('on_tab','pending') AND g.status IN ('open','closing')))
         AND (g.club_member_id = _club_member_id OR s.operator_member_id = _club_member_id OR s.logged_by = _club_member_id)
      UNION ALL
      -- Tips paid at the time (card / cash / online) travel with their payment: one line for the tip,
      -- in the same payment group as the items, so the statement shows the full amount paid.
      -- Tips charged to the member account are already ledger lines and are skipped.
      SELECT jsonb_build_object('id', tp.id, 'created_at', COALESCE(tp.earned_at, tp.created_at),
               'item_name', 'Tip — ' || tp.staff_name, 'quantity', 1, 'total', tp.amount, 'kind', 'tip',
               'method', CASE WHEN tp.method = 'terminal' THEN 'card' ELSE tp.method END,
               'payment_group', COALESCE(ts.payment_reference,
                 (SELECT x.payment_reference FROM public.bar_visitor_sales x WHERE x.guest_tab_id = tp.tab_id AND x.payment_reference IS NOT NULL ORDER BY x.created_at DESC LIMIT 1),
                 tp.tab_id::text, ts.guest_tab_id::text, ts.id::text, tp.id::text)) AS row
        FROM public.bar_tips tp
        LEFT JOIN public.bar_visitor_sales ts ON ts.id = tp.sale_id
        LEFT JOIN public.bar_guest_tabs tg ON tg.id = COALESCE(tp.tab_id, ts.guest_tab_id)
       WHERE tp.club_id = _club_id AND tp.status = 'earned'
         AND tp.method IN ('terminal','card','cash','online')
         AND (tg.club_member_id = _club_member_id OR ts.operator_member_id = _club_member_id OR ts.logged_by = _club_member_id)
    ) u
  ), '[]'::jsonb);
END;
$function$;