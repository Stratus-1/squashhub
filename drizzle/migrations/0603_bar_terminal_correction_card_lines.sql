-- Card-machine tab lines are stored as payment_method 'card' with no payment reference (online card lines carry one);
-- accept those, and derive the settlement journal reference from the line's own method, as the settlement writer does.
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
 IF EXISTS(SELECT 1 FROM bar_visitor_sales WHERE guest_tab_id=_tab_id AND (club_id<>_club_id OR payment_status<>'paid' OR payment_method IS NULL OR payment_method NOT IN ('card','terminal') OR payment_reference IS NOT NULL)) THEN RAISE EXCEPTION 'Tab contains other or unfinished payments'; END IF;
 SELECT sum(s.total), jsonb_agg(to_jsonb(s) ORDER BY s.id), array_agg(DISTINCT CASE WHEN s.payment_reference IS NOT NULL THEN md5(_club_id::text||':'||s.payment_reference)::uuid ELSE md5(_club_id::text||':tab:'||_tab_id::text||':'||s.payment_method||':'||s.created_at::text)::uuid END),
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