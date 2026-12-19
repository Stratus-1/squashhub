CREATE OR REPLACE FUNCTION public.provision_international_club(_user_id uuid,_name text,_subdomain text,_country text,_currency text,_owner_name text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c public.clubs%ROWTYPE; p public.subscription_plans%ROWTYPE; mid uuid; em text; deadline timestamptz;
BEGIN
 IF _user_id IS NULL OR length(btrim(coalesce(_name,''))) NOT BETWEEN 3 AND 120 OR length(btrim(coalesce(_owner_name,''))) NOT BETWEEN 2 AND 100 THEN RAISE EXCEPTION 'Enter the club and administrator names'; END IF;
 IF _subdomain IS NULL OR _subdomain !~ '^[a-z][a-z0-9-]{2,38}[a-z0-9]$' OR _subdomain IN ('www','auth','admin','api','app','mail','support','squashhub','staging','preview') THEN RAISE EXCEPTION 'Choose a valid club address'; END IF;
 IF _country IS NULL OR _country !~ '^[A-Z]{2}$' OR _country='ZA' THEN RAISE EXCEPTION 'South African clubs must find their existing club'; END IF;
 IF _currency IS NULL OR _currency NOT IN ('AED','AFN','ALL','AMD','ANG','AOA','ARS','AUD','AWG','AZN','BAM','BBD','BDT','BGN','BHD','BIF','BMD','BND','BOB','BRL','BSD','BTN','BWP','BYN','BZD','CAD','CDF','CHF','CLP','CNY','COP','CRC','CUC','CUP','CVE','CZK','DJF','DKK','DOP','DZD','EGP','ERN','ETB','EUR','FJD','FKP','GBP','GEL','GHS','GIP','GMD','GNF','GTQ','GYD','HKD','HNL','HRK','HTG','HUF','IDR','ILS','INR','IQD','IRR','ISK','JMD','JOD','JPY','KES','KGS','KHR','KMF','KPW','KRW','KWD','KYD','KZT','LAK','LBP','LKR','LRD','LSL','LYD','MAD','MDL','MGA','MKD','MMK','MNT','MOP','MRU','MUR','MVR','MWK','MXN','MYR','MZN','NAD','NGN','NIO','NOK','NPR','NZD','OMR','PAB','PEN','PGK','PHP','PKR','PLN','PYG','QAR','RON','RSD','RUB','RWF','SAR','SBD','SCR','SDG','SEK','SGD','SHP','SLE','SLL','SOS','SRD','SSP','STN','SVC','SYP','SZL','THB','TJS','TMT','TND','TOP','TRY','TTD','TWD','TZS','UAH','UGX','USD','UYU','UZS','VES','VND','VUV','WST','XAF','XCD','XCG','XDR','XOF','XPF','XSU','YER','ZAR','ZMW','ZWG','ZWL') THEN RAISE EXCEPTION 'Choose a supported club currency'; END IF;
 SELECT email INTO em FROM auth.users WHERE id=_user_id AND email_confirmed_at IS NOT NULL;
 IF em IS NULL THEN RAISE EXCEPTION 'Confirm your email before creating your club'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(_user_id::text,0));
 SELECT * INTO c FROM public.clubs WHERE subdomain=_subdomain;
 IF FOUND THEN
  IF c.created_by=_user_id AND c.country_code=_country AND EXISTS(SELECT 1 FROM public.club_members WHERE club_id=c.id AND user_id=_user_id AND role='admin') AND EXISTS(SELECT 1 FROM public.club_subscriptions WHERE club_id=c.id) THEN RETURN jsonb_build_object('id',c.id,'subdomain',c.subdomain); END IF;
  RAISE EXCEPTION 'That club address is already in use';
 END IF;
 IF EXISTS(SELECT 1 FROM public.clubs WHERE created_by=_user_id) THEN RAISE EXCEPTION 'You already created a club; open its administration instead'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(lower(btrim(_name)),1));
 IF EXISTS(SELECT 1 FROM public.clubs WHERE lower(btrim(name))=lower(btrim(_name))) THEN RAISE EXCEPTION 'A club with that name already exists; find it instead'; END IF;
 SELECT * INTO p FROM public.subscription_plans WHERE active AND is_default ORDER BY id LIMIT 1;
 IF NOT FOUND OR p.trial_days <= 0 THEN RAISE EXCEPTION 'Free trial setup is unavailable; please try again later'; END IF;
 INSERT INTO public.clubs(name,subdomain,created_by,tenant_type,country_code,currency_code,currency_symbol)
 VALUES(btrim(_name),_subdomain,_user_id,'club',_country,_currency,CASE _currency WHEN 'EUR' THEN '€' WHEN 'GBP' THEN '£' WHEN 'ZAR' THEN 'R' WHEN 'USD' THEN '$' ELSE _currency END) RETURNING * INTO c;
 INSERT INTO public.club_members(club_id,user_id,role,name,email,status,is_pending_approval)
 VALUES(c.id,_user_id,'admin',btrim(_owner_name),em,'active',false) RETURNING id INTO mid;
 UPDATE public.clubs SET club_captain_member_id=mid WHERE id=c.id;
 deadline:=now()+make_interval(days=>p.trial_days);
 INSERT INTO public.club_subscriptions(club_id,plan_id,status,trial_ends_at,current_period_start,current_period_end,member_count,amount_due)
 VALUES(c.id,p.id,'trial',deadline,now(),deadline,1,0);
 UPDATE public.national_body_fees SET active=false WHERE club_id=c.id AND lower(abbreviation)='ssa';
 RETURN jsonb_build_object('id',c.id,'subdomain',c.subdomain);
END; $$;
REVOKE ALL ON FUNCTION public.provision_international_club(uuid,text,text,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.provision_international_club(uuid,text,text,text,text,text) TO service_role;