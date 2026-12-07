CREATE OR REPLACE FUNCTION public.shop_order_payment_link(_order_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE v_club uuid; v_status text; v_source text; v_tab uuid; v_token uuid; v_tab_status text; v_code text;
BEGIN
  SELECT club_id, status, source, guest_tab_id INTO v_club, v_status, v_source, v_tab FROM shop_orders WHERE id = _order_id;
  IF v_club IS NULL OR auth.uid() IS NULL OR NOT public.is_club_admin_or_permitted(auth.uid(), v_club, 'bar.stock') THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;
  IF v_status <> 'awaiting_payment' OR v_source IS DISTINCT FROM 'qr' OR v_tab IS NULL THEN
    RAISE EXCEPTION 'This order is not waiting for a QR payment';
  END IF;
  SELECT token, status INTO v_token, v_tab_status FROM bar_guest_tabs WHERE id = v_tab AND club_id = v_club;
  IF v_token IS NULL OR v_tab_status NOT IN ('open','closing') THEN
    RAISE EXCEPTION 'This order can no longer be paid — ask the customer to order again';
  END IF;
  SELECT code INTO v_code FROM qr_short_codes WHERE club_id = v_club AND active
   ORDER BY (kind = 'venue') DESC, created_at LIMIT 1;
  IF v_code IS NULL THEN RAISE EXCEPTION 'The club has no active QR code'; END IF;
  RETURN jsonb_build_object('code', v_code, 'tab_id', v_tab, 'token', v_token);
END $function$;

REVOKE EXECUTE ON FUNCTION public.shop_order_payment_link(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.shop_order_payment_link(uuid) TO authenticated, service_role;