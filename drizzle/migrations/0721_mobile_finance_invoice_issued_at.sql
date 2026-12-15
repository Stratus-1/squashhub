DO $migration$
DECLARE
  v_definition text;
  v_anchor text := '''invoiceNumber'', f.invoice_number,';
  v_replacement text := E'''invoiceNumber'', f.invoice_number,\n    ''invoiceIssuedAt'', f.invoice_issued_at,';
BEGIN
  v_definition := pg_get_functiondef('public.mobile_member_finance_payload(text,uuid,uuid)'::regprocedure);
  IF (length(v_definition) - length(replace(v_definition, v_anchor, ''))) / length(v_anchor) <> 2
     OR strpos(v_definition, '''invoiceIssuedAt''') > 0 THEN
    RAISE EXCEPTION 'Unexpected mobile_member_finance_payload definition; invoice issue date patch not applied';
  END IF;
  EXECUTE replace(v_definition, v_anchor, v_replacement);
END;
$migration$;