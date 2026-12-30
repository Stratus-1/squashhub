-- Synthetic rows only. Mirrors the live shapes read on 29 Dec 2026.
CREATE TABLE public.club_members (id uuid PRIMARY KEY, club_id uuid NOT NULL, user_id uuid, status text NOT NULL DEFAULT 'active');
CREATE TABLE public.user_menu_preferences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL,
  club_id uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000',
  menu_key text NOT NULL, item_order jsonb NOT NULL DEFAULT '{}', updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, club_id, menu_key));
CREATE FUNCTION public.mobile_internal_secret_ok(p text) RETURNS boolean LANGUAGE sql STABLE
  AS $$ SELECT COALESCE(p = 'synthetic-only-secret-synthetic-only-secret', false) $$; -- live uses EXISTS, never NULL
\i :scope
\i :migration
\i :migration

\set s '''synthetic-only-secret-synthetic-only-secret'''
\set club '''00000000-0000-4000-8000-0000000000c1'''
\set club2 '''00000000-0000-4000-8000-0000000000c2'''
\set u1 '''00000000-0000-4000-8000-0000000000a1'''
\set u2 '''00000000-0000-4000-8000-0000000000a2'''
\set m1 '''00000000-0000-4000-8000-0000000000b1'''
\set m2 '''00000000-0000-4000-8000-0000000000b2'''
\set m3 '''00000000-0000-4000-8000-0000000000b3'''
INSERT INTO public.club_members VALUES (:m1, :club, :u1, 'active'), (:m2, :club, :u2, 'active'), (:m3, :club, :u1, 'suspended');
INSERT INTO public.user_menu_preferences (user_id, club_id, menu_key, item_order) VALUES
  (:u1, :club, 'app-sidebar', '{"groups":{"main":["x"]},"hidden":[]}'),
  (:u1, :club, 'member-dashboard', '{"groups":{},"hidden":["old"]}'),
  (:u2, :club, 'member-home', '{"groups":{"sections":["other"]},"hidden":[]}');

CREATE FUNCTION pg_temp.refused(q text, code text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE q; EXCEPTION WHEN OTHERS THEN
    IF SQLSTATE = code THEN RETURN; END IF;
    RAISE EXCEPTION 'expected % but got % (%) for %', code, SQLSTATE, SQLERRM, q;
  END;
  RAISE EXCEPTION 'expected % but the call succeeded: %', code, q;
END $$;
CREATE FUNCTION pg_temp.same(a jsonb, b jsonb, what text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF a IS DISTINCT FROM b THEN RAISE EXCEPTION '%: got % expected %', what, a, b; END IF; END $$;

-- 1. Nothing saved yet: the web's empty shape, not saved.
SELECT pg_temp.same(public.mobile_player_home_preferences_get(:s, :u1, :club, :m1) - 'updatedAt',
  '{"menuKey":"member-home","readOnly":false,"saved":false,"preferences":{"groups":{},"hidden":[]}}', 'empty read');

-- 2. Save, then read the same thing back; unknown keys and non-strings are dropped, order kept.
SELECT pg_temp.same(public.mobile_player_home_preferences_set(:s, :u1, :club, :m1,
  '{"groups":{"sections":["courts","bar",7,"events"],"courts":["simple"],"junk":"no"},"hidden":["ladder",null],"extra":{"a":1}}') -> 'preferences',
  '{"groups":{"sections":["courts","bar","events"],"courts":["simple"]},"hidden":["ladder"]}', 'saved shape');
SELECT pg_temp.same(public.mobile_player_home_preferences_get(:s, :u1, :club, :m1) - 'updatedAt',
  '{"menuKey":"member-home","readOnly":false,"saved":true,"preferences":{"groups":{"sections":["courts","bar","events"],"courts":["simple"]},"hidden":["ladder"]}}', 'read back');

-- 3. Saving again updates the one row (no duplicate), and an empty object resets the layout.
SELECT public.mobile_player_home_preferences_set(:s, :u1, :club, :m1, '{}');
SELECT pg_temp.same(to_jsonb(count(*)), '1', 'one member-home row for the login')
  FROM public.user_menu_preferences WHERE user_id = :u1 AND club_id = :club AND menu_key = 'member-home';
SELECT pg_temp.same(item_order, '{"groups":{},"hidden":[]}', 'reset value')
  FROM public.user_menu_preferences WHERE user_id = :u1 AND club_id = :club AND menu_key = 'member-home';

-- 4. Other preferences and other logins are never touched.
SELECT pg_temp.same(item_order, '{"groups":{"main":["x"]},"hidden":[]}', 'app-sidebar untouched')
  FROM public.user_menu_preferences WHERE user_id = :u1 AND menu_key = 'app-sidebar';
SELECT pg_temp.same(item_order, '{"groups":{},"hidden":["old"]}', 'member-dashboard untouched')
  FROM public.user_menu_preferences WHERE user_id = :u1 AND menu_key = 'member-dashboard';
SELECT pg_temp.same(item_order, '{"groups":{"sections":["other"]},"hidden":[]}', 'other login untouched')
  FROM public.user_menu_preferences WHERE user_id = :u2 AND menu_key = 'member-home';
SELECT pg_temp.same(to_jsonb(count(*)), '4', 'row count') FROM public.user_menu_preferences;

-- 5. View-as (login is not the member's own): read-only with nothing of the other member, save refused.
SELECT pg_temp.same(public.mobile_player_home_preferences_get(:s, :u1, :club, :m2) - 'updatedAt',
  '{"menuKey":"member-home","readOnly":true,"saved":false,"preferences":{"groups":{},"hidden":[]}}', 'view-as read');
SELECT pg_temp.refused(format($q$SELECT public.mobile_player_home_preferences_set(%L,%L,%L,%L,'{}')$q$, :s, :u1, :club, :m2), '42501');

-- 6. Refusals: wrong/short/missing secret, wrong club, inactive member, missing login, bad value.
SELECT pg_temp.refused(format($q$SELECT public.mobile_player_home_preferences_get('wrong',%L,%L,%L)$q$, :u1, :club, :m1), '42501');
SELECT pg_temp.refused(format($q$SELECT public.mobile_player_home_preferences_get(NULL,%L,%L,%L)$q$, :u1, :club, :m1), '42501');
SELECT pg_temp.refused(format($q$SELECT public.mobile_player_home_preferences_set('wrong',%L,%L,%L,'{}')$q$, :u1, :club, :m1), '42501');
SELECT pg_temp.refused(format($q$SELECT public.mobile_player_home_preferences_get(%L,%L,%L,%L)$q$, :s, :u1, :club2, :m1), '42501');
SELECT pg_temp.refused(format($q$SELECT public.mobile_player_home_preferences_set(%L,%L,%L,%L,'{}')$q$, :s, :u1, :club2, :m1), '42501');
SELECT pg_temp.refused(format($q$SELECT public.mobile_player_home_preferences_get(%L,%L,%L,%L)$q$, :s, :u1, :club, :m3), '42501');
SELECT pg_temp.refused(format($q$SELECT public.mobile_player_home_preferences_set(%L,NULL,%L,%L,'{}')$q$, :s, :club, :m1), '42501');
SELECT pg_temp.refused(format($q$SELECT public.mobile_player_home_preferences_set(%L,%L,%L,%L,NULL)$q$, :s, :u1, :club, :m1), '22023');
SELECT pg_temp.refused(format($q$SELECT public.mobile_player_home_preferences_set(%L,%L,%L,%L,'[]')$q$, :s, :u1, :club, :m1), '22023');
SELECT pg_temp.refused(format($q$SELECT public.mobile_player_home_preferences_set(%L,%L,%L,%L,%L)$q$, :s, :u1, :club, :m1,
  jsonb_build_object('hidden', (SELECT jsonb_agg(repeat('x', 40)) FROM generate_series(1, 500)))::text), '22023');

-- 7. Grants: the two bridge functions follow the secret-gated convention; the helper is not exposed.
SELECT pg_temp.same(to_jsonb(ARRAY[
  has_function_privilege('anon', 'public.mobile_player_home_preferences_get(text,uuid,uuid,uuid)', 'EXECUTE'),
  has_function_privilege('anon', 'public.mobile_player_home_preferences_set(text,uuid,uuid,uuid,jsonb)', 'EXECUTE'),
  has_function_privilege('anon', 'public._mobile_home_prefs_normalise(jsonb)', 'EXECUTE'),
  has_function_privilege('authenticated', 'public._mobile_home_prefs_normalise(jsonb)', 'EXECUTE')]),
  '[true,true,false,false]', 'grants');
