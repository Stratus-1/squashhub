CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE TABLE public.tournaments(id uuid PRIMARY KEY, club_id uuid, created_at timestamptz, match_type text, league_match_types jsonb, beta_lifecycle jsonb);
CREATE TABLE public.club_beta_features(club_id uuid, feature text);
CREATE TABLE public.club_members(id uuid PRIMARY KEY, club_id uuid, person_id uuid, status text DEFAULT 'active', gender text, join_kind text,
  joined_via_tournament_id uuid, is_pending_approval boolean DEFAULT true, billing_exempt boolean DEFAULT true, role text DEFAULT 'member');
CREATE TABLE public.club_champs_registrations(id uuid PRIMARY KEY, champ_id uuid, club_member_id uuid, status text, division_choices integer[]);
CREATE TABLE public.champ_doubles_pairs(id uuid PRIMARY KEY, champ_id uuid, group_number integer, member_a uuid, member_b uuid, status text, payer_member_id uuid, origin text);
CREATE FUNCTION public.club_accepts_membership_applications(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT coalesce(current_setting('test.applications',true),'false') = 'true' $$;
CREATE FUNCTION public.champ_is_family_doubles(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT coalesce(current_setting('test.family',true),'false') = 'true' $$;