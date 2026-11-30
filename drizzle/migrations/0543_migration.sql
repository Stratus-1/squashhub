-- Stock purchase invoices: one money (bank/cash/creditors) line per invoice, expense lines stay per item.
CREATE OR REPLACE FUNCTION public.journal_division_stock_purchase()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_div text; v_exp public.gl_account; v_offset public.gl_account; v_total numeric; v_desc text;
  v_ref uuid; v_at timestamptz;
BEGIN
 SELECT division INTO v_div FROM public.bar_items WHERE id=NEW.bar_item_id AND club_id=NEW.club_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Item does not belong to this club'; END IF;
 v_total:=COALESCE(NULLIF(NEW.total_cost,0),NEW.unit_cost*NEW.quantity);
 IF v_total IS NULL OR v_total<=0 THEN RETURN NEW; END IF;
 IF EXISTS(SELECT 1 FROM public.club_journal_entries WHERE club_id=NEW.club_id AND journal_ref=NEW.id) THEN RETURN NEW; END IF;
 IF EXISTS(SELECT 1 FROM public.club_journal_entries WHERE club_id=NEW.club_id AND description LIKE '%[purchase-line:'||NEW.id||']%') THEN RETURN NEW; END IF;
 v_exp:=CASE WHEN v_div='shop' THEN 'shop_expense'::public.gl_account ELSE 'bar_expense'::public.gl_account END;
 v_offset:=CASE WHEN NEW.payment_method='account' THEN 'creditors'::public.gl_account WHEN NEW.payment_method='cash' THEN 'cash'::public.gl_account ELSE 'bank_current'::public.gl_account END;
 v_desc:=CASE WHEN v_div='shop' THEN 'Shop purchases' ELSE 'Bar purchases' END || COALESCE(' — '||NULLIF(NEW.invoice_number,''),'');
 v_at:=COALESCE(NEW.invoice_date::timestamptz,NEW.created_at);

 -- Same invoice already posted? add this item to that invoice's journal and grow its single money line.
 IF NULLIF(btrim(NEW.invoice_number),'') IS NOT NULL THEN
   SELECT j.journal_ref INTO v_ref
   FROM public.bar_stock_purchases p
   JOIN public.club_journal_entries j ON j.club_id=p.club_id AND j.journal_ref=p.id AND j.account=v_offset
   WHERE p.club_id=NEW.club_id AND p.id<>NEW.id
     AND btrim(p.invoice_number)=btrim(NEW.invoice_number)
     AND p.invoice_date IS NOT DISTINCT FROM NEW.invoice_date
     AND p.payment_method IS NOT DISTINCT FROM NEW.payment_method
   ORDER BY j.created_at LIMIT 1;
 END IF;

 IF v_ref IS NOT NULL THEN
   INSERT INTO public.club_journal_entries(club_id,journal_ref,account,debit,credit,description,created_at)
   VALUES (NEW.club_id,v_ref,v_exp,v_total,0,v_desc,v_at);
   UPDATE public.club_journal_entries SET credit=credit+v_total
   WHERE club_id=NEW.club_id AND journal_ref=v_ref AND account=v_offset;
 ELSE
   INSERT INTO public.club_journal_entries(club_id,journal_ref,account,debit,credit,description,created_at) VALUES
   (NEW.club_id,NEW.id,v_exp,v_total,0,v_desc,v_at),
   (NEW.club_id,NEW.id,v_offset,0,v_total,v_desc,v_at);
 END IF;
 RETURN NEW;
END $function$;