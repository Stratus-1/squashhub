CREATE TABLE public.monthly_setup_reminders (
 mandate_id uuid PRIMARY KEY REFERENCES public.stitch_mandates(id) ON DELETE CASCADE,
 notification_id uuid REFERENCES public.notifications(id) ON DELETE SET NULL,
 prompt_shown_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX monthly_setup_reminders_notification_idx ON public.monthly_setup_reminders(notification_id);
GRANT ALL ON public.monthly_setup_reminders TO service_role;
ALTER TABLE public.monthly_setup_reminders ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION public.monthly_setup_reminder_sync(p_member_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m record; n uuid; campaign uuid; claimed uuid; result jsonb := '[]'::jsonb; club uuid;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Please log in again'; END IF;
 SELECT club_id INTO club FROM public.club_members WHERE id=p_member_id AND user_id=auth.uid() AND status='active';
 IF club IS NULL THEN RETURN result; END IF;
 FOR m IN SELECT sm.*, cm.name AS member_name FROM public.stitch_mandates sm JOIN public.club_members cm ON cm.id=sm.club_member_id AND cm.club_id=sm.club_id
 WHERE sm.user_id=auth.uid() AND sm.club_id=club AND cm.status='active' AND sm.status='pending' AND sm.frequency='monthly' ORDER BY sm.created_at,sm.id LOOP
  claimed := NULL;
  INSERT INTO public.monthly_setup_reminders(mandate_id) VALUES(m.id) ON CONFLICT DO NOTHING RETURNING mandate_id INTO claimed;
  IF claimed IS NOT NULL THEN
   INSERT INTO public.comms_campaigns(club_id,name,channels,audience_type,audience_member_ids,content,action,status,started_at,sent_at,total_recipients,sent_count,created_by)
   VALUES(club,'Complete monthly payments',ARRAY['in_app'],'selected',ARRAY[m.club_member_id],jsonb_build_object('in_app',jsonb_build_object('subject','Complete monthly payments','body','Your monthly payment setup is awaiting authorisation. Complete it now, or return to this reminder when you are ready.')),jsonb_build_object('key','my_account'),'sent',now(),now(),1,1,auth.uid()) RETURNING id INTO campaign;
   INSERT INTO public.notifications(user_id,club_member_id,title,message,type,url,data)
   VALUES(auth.uid(),m.club_member_id,'Complete monthly payments','For '||m.member_name||': your monthly payment setup is awaiting authorisation. Complete it now, or return to this reminder when you are ready.','monthly_setup','/my-account',jsonb_build_object('mandate_id',m.id,'campaign_id',campaign,'action',jsonb_build_object('key','my_account'),'in_app_only',true)) RETURNING id INTO n;
   UPDATE public.monthly_setup_reminders SET notification_id=n WHERE mandate_id=m.id;
   INSERT INTO public.comms_deliveries(campaign_id,club_id,club_member_id,channel,recipient_name,target,status,sent_at) VALUES(campaign,club,m.club_member_id,'in_app',m.member_name,auth.uid()::text,'sent',now());
  END IF;
  claimed := NULL;
  UPDATE public.monthly_setup_reminders SET prompt_shown_at=now() WHERE mandate_id=m.id AND prompt_shown_at IS NULL RETURNING notification_id INTO claimed;
  IF claimed IS NOT NULL THEN result := result || jsonb_build_array(jsonb_build_object('id',claimed,'mandate_id',m.id,'member_name',m.member_name)); END IF;
 END LOOP;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.monthly_setup_reminder_sync(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.monthly_setup_reminder_sync(uuid) TO authenticated;
CREATE FUNCTION public.monthly_setup_reminder_resolved() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.status <> 'pending' AND OLD.status='pending' THEN
 UPDATE public.notifications SET read=true,data=coalesce(data,'{}'::jsonb)||jsonb_build_object('app_silent',true,'monthly_setup_resolved',true) WHERE id IN (SELECT notification_id FROM public.monthly_setup_reminders WHERE mandate_id=NEW.id);
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.monthly_setup_reminder_resolved() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER monthly_setup_reminder_resolved AFTER UPDATE OF status ON public.stitch_mandates FOR EACH ROW EXECUTE FUNCTION public.monthly_setup_reminder_resolved();