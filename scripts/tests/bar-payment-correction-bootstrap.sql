-- Disposable PostgreSQL dependencies; production correction functions are loaded verbatim by the test.
CREATE SCHEMA auth;
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE TYPE gl_account AS ENUM ('bank_current','cash','debtors','member_credits','bar_income','shop_income','gateway_fees','bar_cost_of_sales');
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('test.user',true),'')::uuid $$;
CREATE TABLE clubs(id uuid PRIMARY KEY,honesty_bar_enabled boolean DEFAULT true,bar_account_tab_enabled boolean DEFAULT true);
CREATE TABLE club_members(id uuid PRIMARY KEY,club_id uuid,name text,status text DEFAULT 'active',role text DEFAULT 'member');
CREATE TABLE bar_items(id uuid PRIMARY KEY,division text DEFAULT 'bar',stock_units numeric DEFAULT 50);
CREATE TABLE club_bar_settings(club_id uuid,shop_allow_member_debit boolean DEFAULT true,bar_allow_member_debit boolean DEFAULT true);
CREATE TABLE bar_guest_tabs(id uuid PRIMARY KEY,club_id uuid,club_member_id uuid,status text,settled_method text,opened_at timestamptz,closed_at timestamptz,payment_confirmed_at timestamptz);
CREATE TABLE bar_visitor_sales(id uuid PRIMARY KEY,club_id uuid,guest_tab_id uuid,bar_item_id uuid,total numeric,payment_status text,payment_method text,payment_reference text,created_at timestamptz);
CREATE TABLE bar_tips(id uuid PRIMARY KEY,tab_id uuid,status text,club_id uuid,amount numeric,method text,club_member_id uuid,staff_name text);
CREATE TABLE club_journal_entries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),club_id uuid,journal_ref uuid,account gl_account,debit numeric,credit numeric,description text,club_member_id uuid,created_at timestamptz DEFAULT now());
CREATE TABLE bar_cash_ups(id uuid PRIMARY KEY,club_id uuid,period_start timestamptz,period_end timestamptz,totals jsonb,expected_cash numeric,counted_cash numeric,card_counted numeric,card_expected numeric,variance numeric,written_off boolean DEFAULT false);
CREATE TABLE audit_events(id uuid DEFAULT gen_random_uuid(),club_id uuid,actor_user_id uuid,entity_type text,entity_id uuid,action text,reason text,before_data jsonb,after_data jsonb);
CREATE TABLE bar_tab_payment_events(club_id uuid,tab_id uuid,action text,method text,amount numeric,reason text,actor_user_id uuid);
CREATE FUNCTION chairman_financial_write_allowed(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT current_setting('test.permission',true)<>'chairman' $$;
CREATE FUNCTION is_club_admin_or_permitted(uuid,uuid,text) RETURNS boolean LANGUAGE sql AS $$ SELECT $1 IS NOT NULL AND $2='11111111-1111-4111-8111-111111111111'::uuid AND current_setting('test.permission',true)=$3 $$;
CREATE FUNCTION has_role(uuid,text) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
CREATE FUNCTION member_account_gate(uuid,numeric) RETURNS TABLE(current_owing numeric,allowance numeric,projected_owing numeric,shortfall numeric) LANGUAGE sql AS $$
 SELECT coalesce(sum(debit-credit),0),300::numeric,coalesce(sum(debit-credit),0)+$2,greatest(coalesce(sum(debit-credit),0)+$2-300,0) FROM club_journal_entries WHERE club_member_id=$1 AND account IN ('debtors','member_credits')
$$;
CREATE FUNCTION post_journal(uuid,jsonb,uuid,text) RETURNS uuid LANGUAGE plpgsql AS $$
BEGIN
 IF (SELECT sum(coalesce((x->>'debit')::numeric,0)-coalesce((x->>'credit')::numeric,0)) FROM jsonb_array_elements($2) x)<>0 THEN RAISE EXCEPTION 'Unbalanced'; END IF;
 INSERT INTO club_journal_entries(club_id,journal_ref,account,debit,credit,description,club_member_id)
 SELECT $1,$3,(x->>'account')::gl_account,(x->>'debit')::numeric,(x->>'credit')::numeric,$4,(x->>'member_id')::uuid FROM jsonb_array_elements($2) x;
 RETURN $3;
END $$;
CREATE FUNCTION _bar_cash_up_reconcile_saved(uuid,boolean) RETURNS void LANGUAGE sql AS $$
 UPDATE bar_cash_ups SET card_expected=(totals#>>'{methods,card_bar,sales}')::numeric+coalesce((totals#>>'{methods,card_bar,tips}')::numeric,0),variance=card_counted-(totals#>>'{methods,card_bar,sales}')::numeric-coalesce((totals#>>'{methods,card_bar,tips}')::numeric,0) WHERE id=$1
$$;