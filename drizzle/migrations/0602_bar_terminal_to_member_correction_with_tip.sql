CREATE OR REPLACE FUNCTION public._bar_payment_correction_context(_club_id uuid,_tab_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t bar_guest_tabs; m club_members; amount numeric; fee numeric; refs uuid[]; lines jsonb; journals jsonb; cashups jsonb; gated boolean; g record;
 tp bar_tips; tip numeric:=0; tipfee numeric:=0; tiprow jsonb; tipj jsonb;
BEGIN
 IF public.bar_can_correct_payment(_club_id) IS NOT TRUE THEN RAISE EXCEPTION 'Bar cash-up or finance transaction permission required' USING ERRCODE='42501'; END IF;
 SELECT * INTO t FROM bar_guest_tabs WHERE id=_tab_id AND club_id=_club_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Tab not found at this club'; END IF;
 IF t.status<>'settled' OR t.settled_method IS DISTINCT FROM 'terminal' THEN RAISE EXCEPTION 'Only a closed card-machine tab can be corrected here'; END IF;
 SELECT * INTO m FROM club_members WHERE id=t.club_member_id AND club_id=_club_id;
 IF NOT FOUND OR m.status::text<>'active' OR m.role::text='visitor' THEN RAISE EXCEPTION 'This tab must belong to an active club member'; END IF;
 IF NOT EXISTS(SELECT 1 FROM clubs WHERE id=_club_id AND honesty_bar_enabled AND coalesce(bar_account_tab_enabled,true)) THEN RAISE EXCEPTION 'Member account charges are not enabled'; END IF;
 -- A completed card tip moves with the sale; the staff member keeps it and income is unchanged.
 SELECT * INTO tp FROM bar_tips WHERE tab_id=_tab_id AND status<>'cancelled';
 IF FOUND THEN
  IF tp.club_id<>_club_id OR tp.status<>'earned' OR tp.method IS DISTINCT FROM 'terminal' THEN RAISE EXCEPTION 'The tip on this tab is not a completed card tip; finance review required'; END IF;
  tip:=tp.amount; tiprow:=to_jsonb(tp);
  IF (SELECT coalesce(sum(debit),0) FROM club_journal_entries WHERE club_id=_club_id AND journal_ref=tp.id AND account='bank_current') IS DISTINCT FROM tip
  OR EXISTS(SELECT 1 FROM club_journal_entries WHERE club_id=_club_id AND journal_ref=tp.id AND account NOT IN ('bank_current','bar_income','gateway_fees')) THEN RAISE EXCEPTION 'Recorded tip accounting does not match this tab; finance review required'; END IF;
  SELECT coalesce(sum(debit-credit),0) INTO tipfee FROM club_journal_entries WHERE club_id=_club_id AND account='gateway_fees' AND journal_ref IN (tp.id,md5(tp.id::text||':actual-fee')::uuid);
  IF tipfee<0 THEN RAISE EXCEPTION 'Card fee accounting needs finance review'; END IF;
  SELECT jsonb_agg(to_jsonb(j) ORDER BY j.id) INTO tipj FROM club_journal_entries j WHERE j.club_id=_club_id AND j.journal_ref IN (tp.id,md5(tp.id::text||':actual-fee')::uuid);
 END IF;
 IF EXISTS(SELECT 1 FROM bar_visitor_sales WHERE guest_tab_id=_tab_id AND (club_id<>_club_id OR payment_status<>'paid' OR payment_method IS DISTINCT FROM 'terminal')) THEN RAISE EXCEPTION 'Tab contains other or unfinished payments'; END IF;
 SELECT sum(s.total), jsonb_agg(to_jsonb(s) ORDER BY s.id), array_agg(DISTINCT CASE WHEN s.payment_reference IS NOT NULL THEN md5(_club_id::text||':'||s.payment_reference)::uuid ELSE md5(_club_id::text||':tab:'||_tab_id::text||':terminal:'||s.created_at::text)::uuid END),
 bool_or(CASE WHEN coalesce(i.division,'bar')='shop' THEN NOT coalesce(bs.shop_allow_member_debit,true) ELSE NOT coalesce(bs.bar_allow_member_debit,true) END)
 INTO amount,lines,refs,gated FROM bar_visitor_sales s LEFT JOIN bar_items i ON i.id=s.bar_item_id LEFT JOIN club_bar_settings bs ON bs.club_id=s.club_id WHERE s.guest_tab_id=_tab_id AND s.club_id=_club_id;
 IF amount IS NULL OR amount<=0 OR EXISTS(SELECT 1 FROM bar_visitor_sales WHERE guest_tab_id=_tab_id AND total<=0) THEN RAISE EXCEPTION 'No positive sale amount to correct'; END IF;
 IF EXISTS(SELECT 1 FROM bar_visitor_sales x WHERE x.club_id=_club_id AND x.guest_tab_id IS DISTINCT FROM _tab_id AND x.payment_reference IN (SELECT payment_reference FROM bar_visitor_sales WHERE guest_tab_id=_tab_id AND payment_reference IS NOT NULL)) THEN RAISE EXCEPTION 'Payment reference is shared with another sale; finance review required'; END IF;
 IF (SELECT coalesce(sum(debit),0) FROM club_journal_entries WHERE club_id=_club_id AND journal_ref=ANY(refs) AND account='bank_current') IS DISTINCT FROM amount
 OR EXISTS(SELECT 1 FROM club_journal_entries WHERE club_id=_club_id AND journal_ref=ANY(refs) AND account NOT IN ('bank_current','bar_income','shop_income','gateway_fees')) THEN RAISE EXCEPTION 'Recorded card accounting does not match this tab; finance review required'; END IF;
 SELECT coalesce(sum(debit-credit),0) INTO fee FROM club_journal_entries WHERE club_id=_club_id AND account='gateway_fees' AND (journal_ref=ANY(refs) OR journal_ref IN (SELECT md5(r::text||':actual-fee')::uuid FROM unnest(refs) r));
 IF fee<0 THEN RAISE EXCEPTION 'Card fee accounting needs finance review'; END IF;
 SELECT jsonb_agg(to_jsonb(j) ORDER BY j.id) INTO journals FROM club_journal_entries j WHERE j.club_id=_club_id AND (j.journal_ref=ANY(refs) OR j.journal_ref IN (SELECT md5(r::text||':actual-fee')::uuid FROM unnest(refs) r));
 SELECT coalesce(jsonb_agg(to_jsonb(c) ORDER BY c.id),'[]'::jsonb) INTO cashups FROM bar_cash_ups c WHERE c.club_id=_club_id AND coalesce(t.payment_confirmed_at,t.closed_at,t.opened_at)>c.period_start AND coalesce(t.payment_confirmed_at,t.closed_at,t.opened_at)<=c.period_end;
 SELECT * INTO g FROM member_account_gate(m.id,amount+tip);
 IF gated AND g.shortfall>0 THEN RAISE EXCEPTION 'ACCOUNT_LIMIT|%|%|%',g.shortfall,g.projected_owing,g.allowance; END IF;
 RETURN jsonb_build_object('tab',to_jsonb(t),'lines',lines,'journals',journals,'cashups',cashups,'member_id',m.id,'member_name',m.name,'amount',amount,'fee',fee,'current_owing',g.current_owing,'projected_owing',g.projected_owing,
  'tip',tip,'tip_fee',tipfee,'tip_row',tiprow,'tip_journals',tipj);
END $$;
REVOKE ALL ON FUNCTION public._bar_payment_correction_context(uuid,uuid) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.bar_payment_correction_preview(_club_id uuid,_tab_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c jsonb;
BEGIN
 c:=_bar_payment_correction_context(_club_id,_tab_id);
 RETURN jsonb_build_object('member_name',c->'member_name','amount',c->'amount','tip_amount',c->'tip','tip_staff_name',c#>'{tip_row,staff_name}',
  'card_fee_reversed',(c->>'fee')::numeric+(c->>'tip_fee')::numeric,'current_owing',c->'current_owing','projected_owing',c->'projected_owing','cash_up_count',jsonb_array_length(c->'cashups'),'expected',md5(c::text));
END $$;
REVOKE ALL ON FUNCTION public.bar_payment_correction_preview(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.bar_payment_correction_preview(uuid,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.bar_correct_terminal_to_member(_club_id uuid,_tab_id uuid,_reason text,_expected text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c jsonb; amount numeric; fee numeric; tip numeric; tipfee numeric; member uuid; ref uuid:=md5('bar-terminal-to-member:'||_tab_id::text)::uuid; cu bar_cash_ups; prior jsonb; result jsonb;
BEGIN
 IF public.bar_can_correct_payment(_club_id) IS NOT TRUE THEN RAISE EXCEPTION 'Bar cash-up or finance transaction permission required' USING ERRCODE='42501'; END IF;
 IF nullif(btrim(_reason),'') IS NULL OR length(_reason)>500 OR _expected IS NULL OR _expected !~ '^[a-f0-9]{32}$' THEN RAISE EXCEPTION 'A correction reason (up to 500 characters) and reviewed preview are required'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('bar_cash_up:'||_club_id));
 PERFORM 1 FROM bar_guest_tabs WHERE id=_tab_id AND club_id=_club_id FOR UPDATE;
 SELECT after_data INTO result FROM audit_events WHERE club_id=_club_id AND entity_id=_tab_id AND action='terminal_to_member_correction';
 IF FOUND THEN RETURN result; END IF;
 PERFORM 1 FROM bar_visitor_sales WHERE guest_tab_id=_tab_id AND club_id=_club_id ORDER BY id FOR UPDATE;
 PERFORM 1 FROM bar_tips WHERE tab_id=_tab_id FOR UPDATE;
 PERFORM 1 FROM club_members WHERE id=(SELECT club_member_id FROM bar_guest_tabs WHERE id=_tab_id AND club_id=_club_id) FOR UPDATE;
 c:=_bar_payment_correction_context(_club_id,_tab_id);
 IF md5(c::text)<>_expected THEN RAISE EXCEPTION 'Sale, member account or cash-up changed; refresh the preview before saving'; END IF;
 amount:=(c->>'amount')::numeric; fee:=(c->>'fee')::numeric; tip:=(c->>'tip')::numeric; tipfee:=(c->>'tip_fee')::numeric; member:=(c->>'member_id')::uuid;
 PERFORM post_journal(_club_id,jsonb_build_array(jsonb_build_object('account','debtors','debit',amount,'credit',0,'member_id',member),jsonb_build_object('account','bank_current','debit',0,'credit',amount)),ref,'Bar card-machine payment corrected to member account: '||btrim(_reason));
 IF fee>0 THEN
  PERFORM post_journal(_club_id,jsonb_build_array(jsonb_build_object('account','bank_current','debit',fee,'credit',0),jsonb_build_object('account','gateway_fees','debit',0,'credit',fee)),ref,'Unpaid card-machine fee reversed: '||btrim(_reason));
 END IF;
 IF tip>0 THEN
  PERFORM post_journal(_club_id,jsonb_build_array(jsonb_build_object('account','debtors','debit',tip,'credit',0,'member_id',member),jsonb_build_object('account','bank_current','debit',0,'credit',tip)),ref,'Bar tip ('||coalesce(c#>>'{tip_row,staff_name}','staff')||') corrected from card to member account: '||btrim(_reason));
  IF tipfee>0 THEN
   PERFORM post_journal(_club_id,jsonb_build_array(jsonb_build_object('account','bank_current','debit',tipfee,'credit',0),jsonb_build_object('account','gateway_fees','debit',0,'credit',tipfee)),ref,'Unpaid card-machine tip fee reversed: '||btrim(_reason));
  END IF;
  -- Status stays 'earned': the staff member's tip balance and bar income are untouched.
  UPDATE bar_tips SET method='member_account',club_member_id=member WHERE tab_id=_tab_id AND status='earned';
 END IF;
 UPDATE bar_visitor_sales SET payment_method='tab' WHERE guest_tab_id=_tab_id AND club_id=_club_id;
 UPDATE bar_guest_tabs SET settled_method='member_account' WHERE id=_tab_id AND club_id=_club_id;
 FOR cu IN SELECT * FROM bar_cash_ups WHERE club_id=_club_id AND id IN (SELECT (x->>'id')::uuid FROM jsonb_array_elements(c->'cashups') x) ORDER BY id FOR UPDATE LOOP
  prior:=to_jsonb(cu);
  UPDATE bar_cash_ups SET totals=jsonb_set(jsonb_set(jsonb_set(jsonb_set(totals,'{methods,card_bar,sales}',to_jsonb(coalesce((totals#>>'{methods,card_bar,sales}')::numeric,0)-amount)),'{methods,card_bar,count}',to_jsonb(greatest(coalesce((totals#>>'{methods,card_bar,count}')::int,0)-1,0))),'{methods,member_account,sales}',to_jsonb(coalesce((totals#>>'{methods,member_account,sales}')::numeric,0)+amount)),'{methods,member_account,count}',to_jsonb(coalesce((totals#>>'{methods,member_account,count}')::int,0)+1)) WHERE id=cu.id;
  IF tip>0 THEN
   UPDATE bar_cash_ups SET totals=jsonb_set(jsonb_set(totals,'{methods,card_bar,tips}',to_jsonb(coalesce((totals#>>'{methods,card_bar,tips}')::numeric,0)-tip)),'{methods,member_account,tips}',to_jsonb(coalesce((totals#>>'{methods,member_account,tips}')::numeric,0)+tip)) WHERE id=cu.id;
  END IF;
  PERFORM _bar_cash_up_reconcile_saved(cu.id,cu.written_off);
  INSERT INTO audit_events(club_id,actor_user_id,entity_type,entity_id,action,reason,before_data,after_data) SELECT _club_id,auth.uid(),'bar_cash_up',cu.id,'sale_payment_correction',btrim(_reason),prior,to_jsonb(n) FROM bar_cash_ups n WHERE n.id=cu.id;
 END LOOP;
 result:=jsonb_build_object('amount',amount,'tip',tip,'member_name',c->'member_name','journal_ref',ref,'card_fee_reversed',fee+tipfee);
 INSERT INTO bar_tab_payment_events(club_id,tab_id,action,method,amount,reason,actor_user_id) VALUES(_club_id,_tab_id,'corrected','member_account',amount,btrim(_reason),auth.uid());
 INSERT INTO audit_events(club_id,actor_user_id,entity_type,entity_id,action,reason,before_data,after_data) VALUES(_club_id,auth.uid(),'bar_guest_tab',_tab_id,'terminal_to_member_correction',btrim(_reason),jsonb_build_object('tab',c->'tab','amount',amount,'tip',c->'tip_row','cashups',c->'cashups'),result);
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.bar_correct_terminal_to_member(uuid,uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.bar_correct_terminal_to_member(uuid,uuid,text,text) TO authenticated;