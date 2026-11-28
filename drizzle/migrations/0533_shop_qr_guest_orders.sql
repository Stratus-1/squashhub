ALTER TABLE public.shop_orders ALTER COLUMN club_member_id DROP NOT NULL;
ALTER TABLE public.shop_orders ADD COLUMN IF NOT EXISTS guest_tab_id uuid REFERENCES public.bar_guest_tabs(id),
  ADD COLUMN IF NOT EXISTS guest_name text, ADD COLUMN IF NOT EXISTS guest_phone text,
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'member';
ALTER TABLE public.shop_orders ADD CONSTRAINT shop_orders_buyer_chk CHECK (club_member_id IS NOT NULL OR (guest_tab_id IS NOT NULL AND guest_name IS NOT NULL AND guest_phone IS NOT NULL));

CREATE OR REPLACE FUNCTION public.shop_qr_order_items(_code text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'price', b.price, 'image_url', b.image_url, 'order_options', b.order_options) ORDER BY b.name), '[]'::jsonb)
  FROM public.qr_short_codes q JOIN public.bar_items b ON b.club_id = q.club_id
  WHERE q.code = _code AND q.active AND b.active AND b.archived_at IS NULL AND b.order_options IS NOT NULL;
$$;
GRANT EXECUTE ON FUNCTION public.shop_qr_order_items(text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.shop_place_guest_order(_code text, _bar_item_id uuid, _lines jsonb, _request_id uuid, _guest_name text, _guest_phone text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_club uuid; v_item record; v_line jsonb; v_name text; v_need_name boolean; v_tab uuid; v_token uuid; v_price numeric; v_n int;
  v_gname text := btrim(coalesce(_guest_name,'')); v_phone text := btrim(coalesce(_guest_phone,''));
BEGIN
  SELECT club_id INTO v_club FROM qr_short_codes WHERE code = _code AND active;
  IF v_club IS NULL THEN RAISE EXCEPTION 'This QR code is no longer active'; END IF;
  IF char_length(v_gname) NOT BETWEEN 2 AND 80 THEN RAISE EXCEPTION 'Please give your name'; END IF;
  IF char_length(regexp_replace(v_phone, '\D', '', 'g')) NOT BETWEEN 9 AND 15 THEN RAISE EXCEPTION 'Please give a valid cell number'; END IF;
  SELECT guest_tab_id INTO v_tab FROM shop_orders WHERE request_id = _request_id LIMIT 1;
  IF v_tab IS NOT NULL THEN
    RETURN (SELECT jsonb_build_object('tab_id', id, 'token', token) FROM bar_guest_tabs WHERE id = v_tab);
  END IF;
  SELECT * INTO v_item FROM bar_items WHERE id = _bar_item_id AND club_id = v_club AND active AND archived_at IS NULL;
  IF v_item IS NULL OR v_item.order_options IS NULL THEN RAISE EXCEPTION 'This item cannot be ordered'; END IF;
  IF jsonb_typeof(_lines) <> 'array' OR jsonb_array_length(_lines) NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'Add between 1 and 20 items'; END IF;
  v_need_name := coalesce((v_item.order_options->>'back_name')::boolean, true);
  v_price := public.shop_effective_price(v_item.price, v_item.order_options);
  v_n := jsonb_array_length(_lines);
  INSERT INTO bar_guest_tabs (club_id, guest_name, guest_phone) VALUES (v_club, v_gname, v_phone) RETURNING id, token INTO v_tab, v_token;
  FOR v_line IN SELECT * FROM jsonb_array_elements(_lines) LOOP
    v_name := btrim(coalesce(v_line->>'back_name',''));
    IF v_need_name AND char_length(v_name) NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'Name on the back must be 1 to 20 characters'; END IF;
    IF NOT v_need_name THEN v_name := ''; END IF;
    IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_item.order_options->'fits') f
       WHERE f->>'key' = v_line->>'fit' AND (f->'sizes') @> jsonb_build_array(v_line->>'size')) THEN
      RAISE EXCEPTION 'Please choose a valid option and size';
    END IF;
    INSERT INTO shop_orders(club_id, club_member_id, bar_item_id, request_id, fit, size, back_name, unit_price, unit_cost, status, guest_tab_id, guest_name, guest_phone, source)
    VALUES (v_club, NULL, _bar_item_id, _request_id, v_line->>'fit', v_line->>'size', v_name, v_price, v_item.cost_price, 'awaiting_payment', v_tab, v_gname, v_phone, 'qr');
  END LOOP;
  INSERT INTO bar_visitor_sales (club_id, bar_item_id, quantity, unit_price, total, payment_method, visitor_name, note, payment_status, guest_tab_id)
  VALUES (v_club, _bar_item_id, v_n, v_price, v_price * v_n, 'tab', v_gname, 'QR shop order', 'on_tab', v_tab);
  RETURN jsonb_build_object('tab_id', v_tab, 'token', v_token);
END $$;
GRANT EXECUTE ON FUNCTION public.shop_place_guest_order(text, uuid, jsonb, uuid, text, text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.tg_shop_guest_order_paid()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NEW.status = 'settled' AND NEW.settled_method = 'online' AND (OLD.status IS DISTINCT FROM 'settled' OR OLD.settled_method IS DISTINCT FROM 'online') THEN
    UPDATE shop_orders SET status = 'ordered', updated_at = now() WHERE guest_tab_id = NEW.id AND status = 'awaiting_payment';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_shop_guest_order_paid AFTER UPDATE OF status, settled_method ON public.bar_guest_tabs
  FOR EACH ROW EXECUTE FUNCTION public.tg_shop_guest_order_paid();