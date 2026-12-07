CREATE OR REPLACE FUNCTION public.enforce_bar_tab_pricing()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  item RECORD;
  is_admin boolean;
  v_price numeric;
BEGIN
  SELECT id, club_id, price, order_options INTO item FROM public.bar_items WHERE id = NEW.bar_item_id;
  IF item.id IS NULL THEN
    RAISE EXCEPTION 'Unknown bar item';
  END IF;
  IF item.club_id <> NEW.club_id THEN
    RAISE EXCEPTION 'Bar item does not belong to this club';
  END IF;

  IF NEW.quantity IS NULL OR NEW.quantity < 1 THEN
    RAISE EXCEPTION 'Quantity must be at least 1';
  END IF;

  -- A dated shop special applies on the day the charge was made, as it does on tabs and card sales.
  v_price := public.shop_effective_price(item.price, item.order_options, COALESCE(NEW.created_at, now()));

  is_admin := public.is_club_admin(auth.uid(), NEW.club_id);

  IF NOT is_admin THEN
    NEW.unit_price := v_price;
  ELSE
    NEW.unit_price := COALESCE(NEW.unit_price, v_price);
  END IF;

  NEW.total := ROUND(NEW.unit_price * NEW.quantity, 2);
  RETURN NEW;
END;
$function$;

DO $$
DECLARE r record; definition text;
BEGIN
 FOR r IN SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.prokind='f' AND p.proname='submit_my_bar_account_order'
 LOOP
  definition := pg_get_functiondef(r.oid);
  IF position('shop_effective_price' in definition) = 0 THEN
   definition := replace(definition, 'i.price', 'public.shop_effective_price(i.price,i.order_options)');
   EXECUTE definition;
  END IF;
 END LOOP;
END $$;