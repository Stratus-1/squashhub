-- Owner rule (Willem, 24 Dec 2026): a member who joins in the final month before the club's
-- renewal date pays only the once-off registration fee at joining. His membership invoice for
-- the new fee year is the club's normal renewal invoice: issued at approval when the club has
-- already issued that year's invoices to the others, otherwise by the normal generation run.

CREATE OR REPLACE FUNCTION public._year_end_joiner_issue_invoice(_member_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  m        public.club_members%ROWTYPE;
  c        public.member_fee_categories%ROWTYPE;
  v_today  date := (now() AT TIME ZONE 'Africa/Johannesburg')::date;
  v_joined date;
  v_renew  date;
  v_season int;
  v_label  text;
  v_seq    int;
  v_batch  uuid;
  v_days   int;
  v_ctx    uuid;
  v_id     uuid;
BEGIN
  SELECT * INTO m FROM public.club_members WHERE id = _member_id;
  IF NOT FOUND
     OR COALESCE(m.is_pending_approval, false)
     OR m.status::text <> 'active'
     OR COALESCE(m.billing_exempt, false)
     OR COALESCE(m.role::text, '') IN ('visitor', 'temporary', 'staff')
     OR m.fee_category_id IS NULL
     OR m.joined_at IS NULL THEN
    RETURN NULL;
  END IF;
  -- Family additions are charged through the family package, not here.
  IF EXISTS (SELECT 1 FROM public.club_family_members
              WHERE club_member_id = m.id AND is_new_member AND status <> 'removed') THEN
    RETURN NULL;
  END IF;

  SELECT * INTO c FROM public.member_fee_categories
   WHERE id = m.fee_category_id AND club_id = m.club_id AND COALESCE(active, true);
  IF NOT FOUND OR COALESCE(c.annual_fee, 0) <= 0 THEN RETURN NULL; END IF;

  -- Only someone who joined in the final calendar month before the renewal date.
  v_joined := (m.joined_at AT TIME ZONE 'Africa/Johannesburg')::date;
  v_renew := make_date(EXTRACT(year FROM v_joined)::int, COALESCE(NULLIF(c.due_month, 0), 1), 1)
             + (COALESCE(NULLIF(c.due_day, 0), 1) - 1);
  IF v_renew <= v_joined THEN v_renew := (v_renew + interval '1 year')::date; END IF;
  IF (EXTRACT(year FROM v_renew) * 12 + EXTRACT(month FROM v_renew))
     - (EXTRACT(year FROM v_joined) * 12 + EXTRACT(month FROM v_joined)) > 1 THEN
    RETURN NULL;
  END IF;
  -- Only around that renewal, never for an old joiner whose record is edited much later.
  IF v_today > (v_renew + interval '3 months')::date THEN RETURN NULL; END IF;

  v_season := EXTRACT(year FROM v_renew)::int;
  v_label := 'Renewal Fees ' || v_season::text || ' — ' || c.name;

  -- Never a second membership fee for the same fee year.
  IF EXISTS (
    SELECT 1 FROM public.club_member_fee_payments f
     WHERE f.club_member_id = m.id
       AND f.season_year = v_season
       AND (f.fee_type IN ('club', 'membership')
            OR (f.fee_type = 'renewal'
                AND (f.fee_label = v_label
                     OR regexp_replace(f.fee_label, '^Renewal Fees [0-9]{4} — ', '') IN
                        (SELECT c2.name FROM public.member_fee_categories c2 WHERE c2.club_id = m.club_id))))
  ) THEN
    RETURN NULL;
  END IF;

  -- Has the club already issued this fee year's membership invoices to its other members?
  SELECT f.invoice_batch_id INTO v_batch
    FROM public.club_member_fee_payments f
    JOIN public.club_members cm ON cm.id = f.club_member_id
   WHERE cm.club_id = m.club_id
     AND cm.id <> m.id
     AND f.fee_type = 'renewal'
     AND f.season_year = v_season
     AND f.fee_label ~ '^Renewal Fees [0-9]{4} — '
     AND regexp_replace(f.fee_label, '^Renewal Fees [0-9]{4} — ', '') IN
         (SELECT c2.name FROM public.member_fee_categories c2 WHERE c2.club_id = m.club_id)
   ORDER BY f.created_at DESC
   LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;  -- not yet: he is invoiced with the others

  SELECT COALESCE(cl.fee_reminder_days_before, 14) INTO v_days FROM public.clubs cl WHERE cl.id = m.club_id;

  IF auth.uid() IS NOT NULL AND public.is_club_chairman(auth.uid(), m.club_id) THEN
    INSERT INTO public.chairman_action_context(club_id, member_id, action)
    VALUES (m.club_id, m.id, 'year_end_invoice') RETURNING id INTO v_ctx;
  END IF;

  UPDATE public.clubs
     SET next_invoice_seq = COALESCE(next_invoice_seq, 1) + 1
   WHERE id = m.club_id
   RETURNING COALESCE(next_invoice_seq, 1) - 1 INTO v_seq;

  INSERT INTO public.club_member_fee_payments
    (club_member_id, fee_type, fee_label, amount, paid, season_year,
     invoice_number, invoice_due_date, invoice_renewal_date, invoice_send_date, invoice_email_status,
     invoice_batch_id)
  VALUES
    (m.id, 'renewal', v_label, c.annual_fee, false, v_season,
     'INV-' || v_season || '-' || lpad(v_seq::text, 5, '0'),
     public._fee_payment_due_date(v_renew, c.payment_due_month, c.payment_due_day),
     v_renew, v_renew - COALESCE(v_days, 14), 'pending', v_batch)
  ON CONFLICT (club_member_id, fee_type, fee_label, season_year) DO NOTHING
  RETURNING id INTO v_id;

  IF v_ctx IS NOT NULL THEN DELETE FROM public.chairman_action_context WHERE id = v_ctx; END IF;
  RETURN v_id;
END;
$function$;

REVOKE ALL ON FUNCTION public._year_end_joiner_issue_invoice(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.tg_year_end_joiner_invoice()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF (COALESCE(OLD.is_pending_approval, false) AND NOT COALESCE(NEW.is_pending_approval, false))
     OR (OLD.fee_category_id IS NULL AND NEW.fee_category_id IS NOT NULL
         AND NEW.approved_at IS NOT NULL AND NOT COALESCE(NEW.is_pending_approval, false)) THEN
    BEGIN
      PERFORM public._year_end_joiner_issue_invoice(NEW.id);
    EXCEPTION WHEN OTHERS THEN
      -- Approving a member must never fail on the invoice; the club's normal
      -- "generate invoices" run still picks the member up.
      RAISE WARNING 'year-end joiner invoice not issued for member %: %', NEW.id, SQLERRM;
    END;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS zzz_year_end_joiner_invoice ON public.club_members;
CREATE TRIGGER zzz_year_end_joiner_invoice
  AFTER UPDATE OF is_pending_approval, fee_category_id ON public.club_members
  FOR EACH ROW EXECUTE FUNCTION public.tg_year_end_joiner_invoice();

-- A Chairman approving an application may let that one invoice be written; nothing else changes.
CREATE OR REPLACE FUNCTION public.chairman_automatic_write_allowed(_table text, _op text, j jsonb, o jsonb, cid uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE c record;
BEGIN
 FOR c IN SELECT * FROM public.chairman_action_context WHERE backend_pid=pg_backend_pid() AND transaction_id=txid_current() AND club_id=cid LOOP
  IF _table='club_member_fee_payments' AND j->>'club_member_id'=c.member_id::text AND NOT coalesce((j->>'paid')::boolean,false) AND j->>'paid_at' IS NULL THEN
   IF _op='INSERT' AND ((c.action='membership' AND j->>'fee_type' IN ('club','registration')) OR (c.action='family' AND j->>'fee_type'='club') OR (c.action='self_entry' AND j->>'fee_type'='tournament_entry') OR (c.action='year_end_invoice' AND j->>'fee_type'='renewal')) THEN RETURN true; END IF;
   IF _op='UPDATE' AND NOT coalesce((o->>'paid')::boolean,false) AND j->'club_member_id'=o->'club_member_id' AND j->'fee_type'=o->'fee_type' AND j->'season_year'=o->'season_year' AND NOT EXISTS(SELECT 1 FROM jsonb_each(j) e WHERE e.value IS DISTINCT FROM o->e.key AND NOT e.key=ANY(ARRAY['amount','updated_at','paid_by_member_id','family_group_id'])) AND c.action IN ('self_entry','family') THEN RETURN true; END IF;
  END IF;
  IF _table='club_journal_entries' AND _op='INSERT' AND j->>'club_member_id'=c.member_id::text AND EXISTS(SELECT 1 FROM public.club_member_fee_payments f WHERE f.id=nullif(j->>'fee_payment_id','')::uuid AND f.club_member_id=c.member_id AND NOT f.paid AND ((c.action IN ('membership','family') AND f.fee_type IN ('club','registration')) OR (c.action='self_entry' AND f.fee_type='tournament_entry') OR (c.action='year_end_invoice' AND f.fee_type='renewal'))) THEN RETURN true; END IF;
 END LOOP;
 RETURN false;
END $function$;

-- Chairman joining-fee writer: in the final month only the registration fee is raised.
CREATE OR REPLACE FUNCTION public.chairman_ensure_joining_fee(_member_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE m public.club_members%ROWTYPE; c public.member_fee_categories%ROWTYPE; ctx uuid; renew timestamp; joined timestamp; months numeric; n int; yr int; amount numeric; total numeric:=0; label text; f record;
BEGIN
 SELECT * INTO m FROM public.club_members WHERE id=_member_id FOR UPDATE;
 IF NOT FOUND OR auth.uid() IS NULL OR NOT public.is_club_admin_or_permitted(auth.uid(),m.club_id,'members.edit') THEN RAISE EXCEPTION 'Not authorised' USING ERRCODE='42501'; END IF;
 IF NOT public.is_club_chairman(auth.uid(),m.club_id) THEN RAISE EXCEPTION 'Chairman membership action required' USING ERRCODE='42501'; END IF;
 IF coalesce(m.billing_exempt,false) OR m.role::text='visitor' THEN RETURN jsonb_build_object('raised',false,'amount',0); END IF;
 IF EXISTS(SELECT 1 FROM public.club_family_members WHERE club_member_id=m.id AND is_new_member AND status<>'removed') THEN RETURN jsonb_build_object('raised',false,'amount',0); END IF;
 SELECT * INTO c FROM public.member_fee_categories WHERE id=m.fee_category_id AND club_id=m.club_id;
 IF NOT FOUND OR coalesce(c.annual_fee,0)<=0 OR EXISTS(SELECT 1 FROM public.club_member_fee_payments WHERE club_member_id=m.id AND fee_type IN ('club','membership')) THEN RETURN jsonb_build_object('raised',false,'amount',0); END IF;
 joined:=coalesce(m.joined_at,now()) AT TIME ZONE 'Africa/Johannesburg';
 renew:=make_date(extract(year FROM joined)::int,coalesce(nullif(c.due_month,0),1),coalesce(nullif(c.due_day,0),1))::timestamp;
 IF renew<=joined THEN renew:=renew+interval '1 year'; END IF;
 -- Calendar months from the join month (inclusive) up to the renewal month (exclusive).
 months:=(extract(year FROM renew)*12+extract(month FROM renew))-(extract(year FROM joined)*12+extract(month FROM joined));
 yr:=extract(year FROM renew)::int-1;
 -- Final month before renewal: no membership fee at joining, only the registration fee;
 -- the new year's membership invoice is the club's normal renewal invoice.
 IF months<=1 THEN n:=0; amount:=0; yr:=yr+1;
 ELSIF NOT coalesce(c.pro_rate,true) THEN n:=12; amount:=c.annual_fee;
 ELSE n:=least(12,greatest(1,ceil(months)::int)); amount:=round(c.annual_fee*n/12,2); END IF;
 label:='Club Membership ('||c.name||')'||CASE WHEN NOT coalesce(c.pro_rate,true) THEN '' ELSE ' — Pro-rated '||n||' month'||CASE WHEN n=1 THEN '' ELSE 's' END END;
 INSERT INTO public.chairman_action_context(club_id,member_id,action) VALUES(m.club_id,m.id,'membership') RETURNING id INTO ctx;
 IF amount>0 THEN
  INSERT INTO public.club_member_fee_payments(club_member_id,fee_type,fee_label,amount,paid,season_year) VALUES(m.id,'club',label,amount,false,yr);
  total:=amount;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.club_member_fee_payments WHERE club_member_id=m.id AND fee_type='registration') THEN
  FOR f IN SELECT * FROM public.national_body_fees WHERE club_id=m.club_id AND fee_type='registration' AND active IS DISTINCT FROM false AND fee_annual>0 LOOP
   INSERT INTO public.club_member_fee_payments(club_member_id,fee_type,fee_label,amount,paid,season_year) VALUES(m.id,'registration',f.body_name||CASE WHEN coalesce(f.abbreviation,'')<>'' THEN ' ('||f.abbreviation||')' ELSE '' END,f.fee_annual,false,yr);
   total:=total+f.fee_annual;
  END LOOP;
 END IF;
 DELETE FROM public.chairman_action_context WHERE id=ctx;
 RETURN jsonb_build_object('raised',total>0,'amount',total);
END $function$;