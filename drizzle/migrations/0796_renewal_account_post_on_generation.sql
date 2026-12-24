CREATE OR REPLACE FUNCTION public.mark_renewal_invoice_generated()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
  IF lower(COALESCE(NEW.fee_type,'')) = 'renewal'
     AND NEW.invoice_issued_at IS NULL
     AND NEW.invoice_number IS NOT NULL
     AND COALESCE(NEW.amount,0) > 0 THEN
    NEW.invoice_issued_at := now();
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.mark_renewal_invoice_generated() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER zzzz_renewal_invoice_generated BEFORE INSERT ON public.club_member_fee_payments
FOR EACH ROW EXECUTE FUNCTION public.mark_renewal_invoice_generated();
COMMENT ON FUNCTION public.mark_renewal_invoice_generated() IS 'Renewal generation posts the account independently of email delivery; existing journal triggers retain renewal dates and avoid duplicates.';