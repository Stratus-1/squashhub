ALTER TABLE public.clubs ADD COLUMN booking_sms_payer text NOT NULL DEFAULT 'club' CHECK (booking_sms_payer IN ('club','member')), ADD COLUMN booking_whatsapp_payer text NOT NULL DEFAULT 'club' CHECK (booking_whatsapp_payer IN ('club','member'));
ALTER TABLE public.bookings ADD COLUMN message_choices jsonb;
ALTER TABLE public.sms_send_log ADD COLUMN booking_id uuid REFERENCES public.bookings(id), ADD COLUMN booking_message_kind text CHECK (booking_message_kind IN ('confirmation','reminder'));
ALTER TABLE public.whatsapp_send_log ADD COLUMN booking_id uuid REFERENCES public.bookings(id), ADD COLUMN booking_message_kind text CHECK (booking_message_kind IN ('confirmation','reminder'));
CREATE INDEX sms_booking_message_idx ON public.sms_send_log(booking_id);
CREATE INDEX whatsapp_booking_message_idx ON public.whatsapp_send_log(booking_id);
CREATE TABLE public.booking_message_charges (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid NOT NULL REFERENCES public.clubs(id), booking_id uuid NOT NULL REFERENCES public.bookings(id), payer_member_id uuid NOT NULL REFERENCES public.club_members(id), recipient_member_id uuid NOT NULL REFERENCES public.club_members(id), channel text NOT NULL CHECK(channel IN ('sms','whatsapp')), message_kind text NOT NULL CHECK(message_kind IN ('confirmation','reminder')), amount numeric NOT NULL CHECK(amount>=0), journal_ref uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(booking_id,recipient_member_id,channel,message_kind));
GRANT ALL ON public.booking_message_charges TO service_role;
ALTER TABLE public.booking_message_charges ENABLE ROW LEVEL SECURITY;
CREATE INDEX booking_message_charges_club_idx ON public.booking_message_charges(club_id);
CREATE INDEX booking_message_charges_payer_idx ON public.booking_message_charges(payer_member_id);
CREATE INDEX booking_message_charges_recipient_idx ON public.booking_message_charges(recipient_member_id);
CREATE FUNCTION public._booking_message_options(_club uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT jsonb_build_object('confirmationEnabled',COALESCE(c.booking_confirm_enabled,false),'reminderEnabled',COALESCE(c.booking_reminder_enabled,false),'confirmation',COALESCE(c.booking_confirm_channels,ARRAY['inapp']::text[]),'reminder',COALESCE(c.booking_reminder_channels,ARRAY['inapp']::text[]),'hours',COALESCE(c.booking_reminder_hours,24),'smsEnabled',COALESCE(c.sms_enabled,false),'whatsappEnabled',COALESCE(c.whatsapp_enabled,false),'smsPayer',c.booking_sms_payer,'whatsappPayer',c.booking_whatsapp_payer,'smsRate',COALESCE((SELECT value::numeric FROM public.app_settings WHERE key='sms_unit_cost'),0),'whatsappRate',CASE WHEN c.whatsapp_sender_mode='own' THEN 0 ELSE public.whatsapp_rate(c.id,'utility') END,'currency',COALESCE(c.currency_code,'ZAR')) FROM public.clubs c WHERE c.id=_club;
$$;
REVOKE ALL ON FUNCTION public._booking_message_options(uuid) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.booking_message_options(_club uuid, _qr_token uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$ DECLARE ctx record; BEGIN
 IF _qr_token IS NOT NULL THEN SELECT * INTO ctx FROM public._court_qr_booking_ctx(_qr_token); RETURN public._booking_message_options(ctx.o_club); END IF;
 IF NOT EXISTS(SELECT 1 FROM public.club_members WHERE club_id=_club AND user_id=auth.uid()) AND NOT public.is_platform_admin(auth.uid()) THEN RAISE EXCEPTION 'Sign in to your club'; END IF;
 RETURN public._booking_message_options(_club); END $$;
REVOKE ALL ON FUNCTION public.booking_message_options(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.booking_message_options(uuid,uuid) TO authenticated,anon;
CREATE FUNCTION public.booking_message_choices_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE o jsonb; raw jsonb; chosen jsonb; k text; a jsonb; BEGIN
 IF TG_OP='UPDATE' THEN NEW.message_choices:=OLD.message_choices; RETURN NEW; END IF;
 raw:=COALESCE(NEW.message_choices,NULLIF(current_setting('app.booking_message_choices',true),'')::jsonb);
 IF raw IS NULL THEN RETURN NEW; END IF;
 IF jsonb_typeof(raw)<>'object' THEN RAISE EXCEPTION 'Invalid booking message choices'; END IF;
 o:=public._booking_message_options(NEW.club_id); chosen:='{}';
 FOREACH k IN ARRAY ARRAY['confirmation','reminder'] LOOP
 IF jsonb_typeof(raw->k)<>'array' OR raw->k IS NULL THEN RAISE EXCEPTION 'Choose confirmation and reminder channels separately'; END IF;
 SELECT COALESCE(jsonb_agg(DISTINCT v),'[]') INTO a FROM jsonb_array_elements_text(raw->k) t(v) WHERE v IN ('email','inapp','sms','whatsapp') AND (v<>'sms' OR (o->>'smsEnabled')::boolean) AND (v<>'whatsapp' OR (o->>'whatsappEnabled')::boolean) AND (o->>(k||'Enabled'))::boolean;
 chosen:=chosen||jsonb_build_object(k,a);
 END LOOP;
 NEW.message_choices:=chosen||jsonb_build_object('smsPayer',o->>'smsPayer','whatsappPayer',o->>'whatsappPayer','smsRate',o->'smsRate','whatsappRate',o->'whatsappRate'); RETURN NEW; END $$;
REVOKE ALL ON FUNCTION public.booking_message_choices_guard() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER zz_booking_message_choices BEFORE INSERT OR UPDATE ON public.bookings FOR EACH ROW EXECUTE FUNCTION public.booking_message_choices_guard();
CREATE FUNCTION public.booking_message_charge_on_sent() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE b public.bookings; ch text; amt numeric; ref uuid:=gen_random_uuid(); inserted uuid; note text; BEGIN
 IF NEW.booking_id IS NULL OR NEW.booking_message_kind IS NULL OR NEW.status<>'sent' THEN RETURN NEW; END IF;
 ch:=CASE WHEN TG_TABLE_NAME='sms_send_log' THEN 'sms' ELSE 'whatsapp' END;
 SELECT * INTO b FROM public.bookings WHERE id=NEW.booking_id;
 IF b.club_id IS DISTINCT FROM NEW.club_id OR b.club_member_id IS NULL OR NEW.member_id IS NULL OR NEW.member_id NOT IN (b.club_member_id,COALESCE(b.opponent_member_id,b.club_member_id)) OR NOT COALESCE((b.message_choices->NEW.booking_message_kind)?ch,false) OR b.message_choices->>(ch||'Payer') IS DISTINCT FROM 'member' THEN RETURN NEW; END IF;
 amt:=GREATEST(0,COALESCE(NEW.unit_cost,0)); IF amt=0 THEN RETURN NEW; END IF;
 INSERT INTO public.booking_message_charges(club_id,booking_id,payer_member_id,recipient_member_id,channel,message_kind,amount,journal_ref) VALUES(b.club_id,b.id,b.club_member_id,NEW.member_id,ch,NEW.booking_message_kind,amt,ref) ON CONFLICT DO NOTHING RETURNING id INTO inserted;
 IF inserted IS NULL THEN RETURN NEW; END IF;
 note:=upper(ch)||' booking '||NEW.booking_message_kind||' — '||(SELECT name FROM public.courts WHERE id=b.court_id)||' '||b.date::text||' '||left(b.start_time::text,5)||' — '||(SELECT name FROM public.club_members WHERE id=NEW.member_id);
 INSERT INTO public.club_journal_entries(club_id,club_member_id,account,debit,credit,description,journal_ref) VALUES(b.club_id,b.club_member_id,'debtors',amt,0,note,ref),(b.club_id,b.club_member_id,'general_expense',0,amt,note,ref);
 INSERT INTO public.ledger_audit_log(club_id,journal_ref,action,actor_user_id,after_json,note) VALUES(b.club_id,ref,'create',NULL,jsonb_build_object('booking_id',b.id,'recipient_member_id',NEW.member_id,'channel',ch,'amount',amt),note);
 RETURN NEW; END $$;
REVOKE ALL ON FUNCTION public.booking_message_charge_on_sent() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER booking_sms_charge AFTER INSERT ON public.sms_send_log FOR EACH ROW EXECUTE FUNCTION public.booking_message_charge_on_sent();
CREATE TRIGGER booking_whatsapp_charge AFTER INSERT ON public.whatsapp_send_log FOR EACH ROW EXECUTE FUNCTION public.booking_message_charge_on_sent();
CREATE FUNCTION public.booking_message_wake_selected() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN IF NEW.message_choices IS NOT NULL THEN PERFORM public.wake_booking_confirmation(NEW.id); END IF; RETURN NEW; END $$;
REVOKE ALL ON FUNCTION public.booking_message_wake_selected() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER booking_message_wake_selected AFTER INSERT ON public.bookings FOR EACH ROW EXECUTE FUNCTION public.booking_message_wake_selected();
DO $$ DECLARE d text; BEGIN
 SELECT pg_get_functiondef('public.wake_booking_confirmation(uuid)'::regprocedure) INTO d;
 d:=replace(d,'IF NOT COALESCE(c.booking_confirm_enabled, false) THEN RETURN; END IF;','IF NOT COALESCE(c.booking_confirm_enabled, false) THEN RETURN; END IF; IF b.message_choices IS NOT NULL THEN c.booking_confirm_channels := ARRAY(SELECT jsonb_array_elements_text(b.message_choices->''confirmation'')); END IF;'); EXECUTE d;
 SELECT pg_get_functiondef('public.booking_notice_data(public.bookings)'::regprocedure) INTO d;
 d:=replace(d,'v_channels := COALESCE(v_channels, ARRAY[''inapp'']::text[]);','v_channels := CASE WHEN p_booking.message_choices IS NOT NULL THEN ARRAY(SELECT jsonb_array_elements_text(p_booking.message_choices->''confirmation'')) ELSE COALESCE(v_channels, ARRAY[''inapp'']::text[]) END;');
 d:=replace(d,'RETURN jsonb_build_object(''booking_id'', p_booking.id)','RETURN jsonb_build_object(''booking_id'', p_booking.id) || CASE WHEN p_booking.message_choices IS NOT NULL AND NOT (''inapp'' = ANY(v_channels)) THEN jsonb_build_object(''email_only'',true,''suppress_push'',true) ELSE ''{}''::jsonb END'); EXECUTE d;
 SELECT pg_get_functiondef('public.gate_auto_notifications()'::regprocedure) INTO d;
 d:=replace(d,'IF v_on IS FALSE THEN','IF NEW.title <> ''Booking cancelled'' AND EXISTS (SELECT 1 FROM public.bookings b WHERE b.id::text=NEW.data->>''booking_id'' AND b.message_choices IS NOT NULL AND NOT (b.message_choices->''confirmation'' ?| ARRAY[''inapp'',''email''])) THEN RETURN NULL; END IF; IF v_on IS FALSE THEN'); EXECUTE d;
END $$;
CREATE FUNCTION public.court_qr_booking_book(_token uuid,_court_id integer,_date date,_start_time time,_opponent_member_id uuid,_share_light_fees boolean,_message_choices jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE ctx record; result jsonb; previous text; BEGIN SELECT * INTO ctx FROM public._court_qr_booking_ctx(_token); previous:=current_setting('app.booking_message_choices',true); PERFORM set_config('app.booking_message_choices',COALESCE(_message_choices::text,''),true); result:=public.court_qr_booking_book(_token,_court_id,_date,_start_time,_opponent_member_id,_share_light_fees); PERFORM set_config('app.booking_message_choices',COALESCE(previous,''),true); RETURN result; END $$;
REVOKE ALL ON FUNCTION public.court_qr_booking_book(uuid,integer,date,time,uuid,boolean,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.court_qr_booking_book(uuid,integer,date,time,uuid,boolean,jsonb) TO anon,authenticated;