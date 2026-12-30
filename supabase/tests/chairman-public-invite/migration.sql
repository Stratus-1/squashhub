-- Public invitation replies must use the same private self-entry context as
-- accept_tournament_invite, only for a signed-in owner who is Chairman.
-- Verification, deadlines, fee writers, grants and finance guards stay intact.
DO $migration$
DECLARE d text; a text; b text;
BEGIN
 d := pg_get_functiondef('public.respond_tournament_invite_public(text,boolean,text,integer[])'::regprocedure);
 IF strpos(d, 'v_chairman_self_entry_ctx') > 0 THEN RETURN; END IF;
 a := E'  v_choices int[];\n';
 b := E'  v_choices int[];\n  v_chairman_self_entry_ctx uuid;\n';
 IF (length(d)-length(replace(d,a,'')))/length(a) <> 1 THEN RAISE EXCEPTION 'Expected invitation declaration'; END IF;
 d := replace(d,a,b);
 a := E'  IF NOT p_accept THEN\n';
 b := E'  -- Reuse the canonical own-entry authority; never authorise another member.\n  IF auth.uid() IS NOT NULL AND v_member.user_id = auth.uid()\n     AND public.is_club_chairman(auth.uid(), v_champ.club_id) THEN\n    v_chairman_self_entry_ctx := public.chairman_self_entry_context(v_reg.id);\n  END IF;\n\n  IF NOT p_accept THEN\n';
 IF (length(d)-length(replace(d,a,'')))/length(a) <> 1 THEN RAISE EXCEPTION 'Expected invitation write boundary'; END IF;
 d := replace(d,a,b);
 a := E'    RETURN jsonb_build_object(''status'', ''cancelled'', ''champ_id'', v_reg.champ_id, ''registration_id'', v_reg.id);';
 b := E'    DELETE FROM public.chairman_action_context WHERE id = v_chairman_self_entry_ctx;\n' || a;
 IF (length(d)-length(replace(d,a,'')))/length(a) <> 1 THEN RAISE EXCEPTION 'Expected invitation decline return'; END IF;
 d := replace(d,a,b);
 a := E'  RETURN jsonb_build_object(''status'', v_next_status, ''fee_payment_id'', v_fee_id,';
 b := E'  DELETE FROM public.chairman_action_context WHERE id = v_chairman_self_entry_ctx;\n\n' || a;
 IF (length(d)-length(replace(d,a,'')))/length(a) <> 1 THEN RAISE EXCEPTION 'Expected invitation accept return'; END IF;
 d := replace(d,a,b);
 EXECUTE d;
END $migration$;
