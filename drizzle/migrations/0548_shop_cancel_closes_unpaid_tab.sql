CREATE OR REPLACE FUNCTION public.shop_set_order_status(_order_id uuid, _status text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE v_club uuid; v_cur text; v_tab uuid; v_item uuid;
BEGIN
  SELECT club_id, status, guest_tab_id, bar_item_id INTO v_club, v_cur, v_tab, v_item FROM shop_orders WHERE id = _order_id;
  IF v_club IS NULL OR NOT public.is_club_admin_or_permitted(auth.uid(), v_club, 'bar.stock') THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;
  IF _status NOT IN ('ordered','with_printer','ready','collected','cancelled') THEN RAISE EXCEPTION 'Invalid status'; END IF;
  IF v_cur = 'awaiting_payment' AND _status <> 'cancelled' THEN
    RAISE EXCEPTION 'This shirt has not been paid yet';
  END IF;
  UPDATE shop_orders SET status = _status, updated_at = now(), updated_by = auth.uid() WHERE id = _order_id;
  IF _status = 'cancelled' AND v_cur = 'awaiting_payment' AND v_tab IS NOT NULL THEN
    UPDATE bar_visitor_sales SET payment_status = 'failed'
     WHERE guest_tab_id = v_tab AND club_id = v_club AND bar_item_id = v_item AND payment_status = 'pending';
    UPDATE bar_guest_tabs SET status = 'closed', closed_at = now()
     WHERE id = v_tab AND club_id = v_club AND status IN ('open','closing')
       AND NOT EXISTS (SELECT 1 FROM bar_visitor_sales s WHERE s.guest_tab_id = v_tab AND s.payment_status IN ('pending','on_tab','awaiting_cash','awaiting_terminal'));
  END IF;
END $function$;

UPDATE public.bar_visitor_sales SET payment_status = 'failed'
 WHERE id = '3fc58b3e-48ab-4d42-aa1b-43469cc323b0' AND payment_status = 'pending';
UPDATE public.bar_guest_tabs SET status = 'closed', closed_at = now()
 WHERE id = '4cdc49e7-fc5e-4d45-af4e-2ea2ce4a9def' AND status = 'closing';