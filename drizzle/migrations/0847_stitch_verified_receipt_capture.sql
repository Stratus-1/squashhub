CREATE UNIQUE INDEX IF NOT EXISTS stitch_collection_provider_receipt_unique ON public.stitch_collections(club_id, stitch_collection_id) WHERE stitch_collection_id IS NOT NULL;
CREATE OR REPLACE FUNCTION public.capture_stitch_receipt(_mandate_id uuid, _payment_id text, _amount_cents integer, _paid_at timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE m public.stitch_mandates%ROWTYPE; c public.stitch_collections%ROWTYPE; r jsonb; d date;
BEGIN
 IF _payment_id IS NULL OR length(trim(_payment_id))=0 OR _amount_cents<=0 OR _paid_at IS NULL OR _paid_at > now()+interval '5 minutes' THEN RAISE EXCEPTION 'Invalid provider receipt'; END IF;
 SELECT * INTO m FROM public.stitch_mandates WHERE id=_mandate_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unknown arrangement'; END IF;
 IF _paid_at < m.created_at-interval '5 minutes' THEN RAISE EXCEPTION 'Receipt predates arrangement'; END IF;
 d := (_paid_at AT TIME ZONE 'Africa/Johannesburg')::date;
 SELECT * INTO c FROM public.stitch_collections WHERE club_id=m.club_id AND stitch_collection_id=_payment_id FOR UPDATE;
 IF FOUND AND (c.mandate_id IS DISTINCT FROM m.id OR c.amount_cents<>_amount_cents) THEN RAISE EXCEPTION 'Receipt identity conflict'; END IF;
 IF c.id IS NULL THEN
  SELECT * INTO c FROM public.stitch_collections WHERE mandate_id=m.id AND due_date=d FOR UPDATE;
  IF FOUND AND (c.amount_cents<>_amount_cents OR (c.stitch_collection_id IS NOT NULL AND c.stitch_collection_id<>_payment_id)) THEN RAISE EXCEPTION 'Collection conflicts with provider receipt'; END IF;
 END IF;
 IF c.id IS NULL THEN
  INSERT INTO public.stitch_collections(club_id,mandate_id,club_member_id,amount_cents,due_date,status,approval_required,attempt_number,stitch_collection_id,settled_at,created_at)
  VALUES(m.club_id,m.id,m.club_member_id,_amount_cents,d,'paid',false,1,_payment_id,_paid_at,_paid_at) RETURNING * INTO c;
 ELSE
  UPDATE public.stitch_collections SET status='paid',stitch_collection_id=_payment_id,settled_at=COALESCE(settled_at,_paid_at) WHERE id=c.id RETURNING * INTO c;
 END IF;
 IF c.posted_at IS NOT NULL THEN RETURN jsonb_build_object('ok',true,'already',true,'collection_id',c.id); END IF;
 PERFORM set_config('app.ledger_note','Verified Stitch receipt '||_payment_id||'; capture/recovery only, no card charge',true);
 IF m.initial_payment_tx_id IS NOT NULL AND m.authorised_at IS NOT NULL
    AND abs(extract(epoch FROM (_paid_at-m.authorised_at)))<=7200
    AND _amount_cents=COALESCE(m.initial_amount_cents,m.max_amount_cents)
    AND COALESCE(m.mandate_type,'')='subscription' THEN
  UPDATE public.stitch_collections SET posted_at=now() WHERE id=c.id;
  r:=jsonb_build_object('ok',true,'already',true,'reason','initial_charge_recorded');
 ELSE
  r:=public.record_collection_payment(c.id);
  IF COALESCE((r->>'ok')::boolean,false) IS NOT TRUE THEN RAISE EXCEPTION 'Receipt posting did not complete'; END IF;
 END IF;
 UPDATE public.stitch_mandates SET last_collection_at=GREATEST(last_collection_at,_paid_at),consecutive_failures=0 WHERE id=m.id;
 RETURN r||jsonb_build_object('collection_id',c.id,'payment_id',_payment_id);
END $fn$;
REVOKE ALL ON FUNCTION public.capture_stitch_receipt(uuid,text,integer,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.capture_stitch_receipt(uuid,text,integer,timestamptz) TO service_role;