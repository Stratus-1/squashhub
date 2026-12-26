import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import postgres from "postgres";
import { readFileSync, readdirSync } from "node:fs";

// Disposable local PostgreSQL only; never use a hosted connection here.
const port = process.env.OFFICE_ROLES_TEST_PORT;
const suite = port ? describe : describe.skip;
const dir = "drizzle/migrations";
const migration =
  process.env.OFFICE_ROLES_SQL ??
  `${dir}/${readdirSync(dir).find((f) => /_office_bearers_inherit_permission_roles\.sql$/.test(f))}`;

const club = "11111111-1111-1111-1111-111111111111";
const u = (n: number) => `a0000000-0000-0000-0000-${String(n).padStart(12, "0")}`; // logins
const m = (n: number) => `10000000-0000-0000-0000-${String(n).padStart(12, "0")}`; // members
const r = (n: number) => `c0000000-0000-0000-0000-${String(n).padStart(12, "0")}`; // roles
const ROLE = { chairman: r(1), secretary: r(2), treasurer: r(3), captain: r(4), bar: r(5), manager: r(6), vice: r(7) };
// 1 = chairman, 2 = secretary, 3..6 ordinary members, 7 = holder of the "club" permission only
const CHAIR = 1, SEC = 2, A = 3, B = 4, C = 5, CLUBPERM = 7;

const schema = `
 DROP SCHEMA IF EXISTS public CASCADE; DROP SCHEMA IF EXISTS auth CASCADE; CREATE SCHEMA public; CREATE SCHEMA auth;
 DO $$ BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
 DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
 CREATE TYPE public.app_role AS ENUM ('admin','moderator','user');
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
 CREATE TABLE user_roles(user_id uuid, role public.app_role);
 CREATE FUNCTION has_role(_u uuid,_r public.app_role) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS(SELECT 1 FROM user_roles WHERE user_id=_u AND role=_r) $$;
 CREATE FUNCTION is_platform_admin(_u uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS(SELECT 1 FROM user_roles WHERE user_id=_u AND role IN ('admin','moderator')) $$;
 CREATE TABLE clubs(id uuid PRIMARY KEY, chairman_member_id uuid, vice_chairman_member_id uuid, secretary_member_id uuid, treasurer_member_id uuid, club_captain_member_id uuid, club_manager_member_id uuid);
 CREATE TABLE club_members(id uuid PRIMARY KEY, club_id uuid, user_id uuid, role text DEFAULT 'member', status text DEFAULT 'active', is_pending_approval boolean DEFAULT false);
 CREATE TABLE club_permission_roles(id uuid PRIMARY KEY, club_id uuid, role_name text, permissions text[] DEFAULT '{}', is_full_admin boolean DEFAULT false, created_at timestamptz DEFAULT now());
 CREATE TABLE club_member_permissions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_member_id uuid UNIQUE, permission_role_id uuid, custom_permissions text[] NOT NULL DEFAULT '{}', is_full_admin boolean NOT NULL DEFAULT false, updated_at timestamptz DEFAULT now());
 CREATE TABLE club_offices(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid, office text, club_member_id uuid, started_at timestamptz DEFAULT now(), ended_at timestamptz, appointed_by uuid, reason text);
 CREATE TABLE member_role_assignments(club_id uuid, club_member_id uuid, role_name text, revoked_at timestamptz);
 CREATE FUNCTION _member_perm_slugs(_member_id uuid) RETURNS text[] LANGUAGE sql STABLE AS $$ SELECT COALESCE(array_agg(DISTINCT s),'{}') FROM (
   SELECT unnest(p.custom_permissions) s FROM club_member_permissions p WHERE p.club_member_id=_member_id
   UNION SELECT unnest(x.permissions) FROM club_member_permissions p JOIN club_permission_roles x ON x.id=p.permission_role_id WHERE p.club_member_id=_member_id) q $$;
 CREATE FUNCTION _bar_subset(_slugs text[], _actor text[]) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$ SELECT false $$;
 CREATE FUNCTION is_club_chairman(_user_id uuid,_club_id uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM club_members cm WHERE cm.user_id=_user_id AND cm.club_id=_club_id AND (
   cm.id IN (SELECT chairman_member_id FROM clubs WHERE id=_club_id UNION ALL SELECT vice_chairman_member_id FROM clubs WHERE id=_club_id)
   OR EXISTS(SELECT 1 FROM club_member_permissions p JOIN club_permission_roles x ON x.id=p.permission_role_id WHERE p.club_member_id=cm.id AND x.club_id=_club_id AND lower(trim(x.role_name)) IN ('chairman','vice chairman','vice-chairman','vice chair'))
   OR EXISTS(SELECT 1 FROM club_offices o WHERE o.club_id=_club_id AND o.club_member_id=cm.id AND o.office IN ('chairman','vice_chair') AND o.ended_at IS NULL))) $$;
 CREATE FUNCTION is_club_chairman_strict(_user_id uuid,_club_id uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM club_members cm WHERE cm.user_id=_user_id AND cm.club_id=_club_id AND (
   cm.id = (SELECT chairman_member_id FROM clubs WHERE id=_club_id)
   OR EXISTS(SELECT 1 FROM club_member_permissions p JOIN club_permission_roles x ON x.id=p.permission_role_id WHERE p.club_member_id=cm.id AND x.club_id=_club_id AND lower(trim(x.role_name))='chairman')
   OR EXISTS(SELECT 1 FROM club_offices o WHERE o.club_id=_club_id AND o.club_member_id=cm.id AND o.office='chairman' AND o.ended_at IS NULL))) $$;
 CREATE FUNCTION club_has_chairman(_club_id uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS(SELECT 1 FROM clubs WHERE id=_club_id AND chairman_member_id IS NOT NULL)
   OR EXISTS(SELECT 1 FROM club_member_permissions p JOIN club_permission_roles x ON x.id=p.permission_role_id WHERE x.club_id=_club_id AND lower(trim(x.role_name))='chairman')
   OR EXISTS(SELECT 1 FROM club_offices o WHERE o.club_id=_club_id AND o.office='chairman' AND o.ended_at IS NULL) $$;
 CREATE FUNCTION assign_role_to_member(uuid,uuid,text) RETURNS void LANGUAGE sql AS $$ SELECT $$;
`;
const triggers = `
 CREATE TRIGGER chairman_no_self_escalation BEFORE INSERT OR UPDATE OR DELETE ON club_member_permissions FOR EACH ROW EXECUTE FUNCTION guard_chairman_permission_changes();
 CREATE TRIGGER chairman_only_permission_allocation BEFORE INSERT OR UPDATE OR DELETE ON club_member_permissions FOR EACH ROW EXECUTE FUNCTION guard_permission_allocation();
 CREATE TRIGGER chairman_only_permission_allocation BEFORE INSERT OR UPDATE OR DELETE ON club_permission_roles FOR EACH ROW EXECUTE FUNCTION guard_permission_allocation();
 CREATE TRIGGER assign_additional_officer_roles BEFORE INSERT OR UPDATE OF vice_chairman_member_id, club_manager_member_id ON clubs FOR EACH ROW EXECUTE FUNCTION assign_additional_officer_roles();
 CREATE TRIGGER sync_club_offices_from_club AFTER UPDATE OF chairman_member_id, vice_chairman_member_id, secretary_member_id, treasurer_member_id, club_captain_member_id, club_manager_member_id ON clubs FOR EACH ROW EXECUTE FUNCTION sync_club_offices_from_club();
 CREATE TRIGGER trg_auto_assign_officer_roles AFTER INSERT OR UPDATE OF chairman_member_id, secretary_member_id, club_captain_member_id ON clubs FOR EACH ROW EXECUTE FUNCTION auto_assign_officer_roles();
`;

suite("office bearers inherit the club's permission role", () => {
  const sql = postgres({ host: "127.0.0.1", port: Number(port), database: "postgres", username: process.env.OFFICE_ROLES_TEST_USER ?? "lovable", max: 1, onnotice: () => {} });
  const as = (login: number | null) => sql`SELECT set_config('test.uid', ${login === null ? "" : u(login)}, false)`;
  const roleOf = async (member: number) =>
    (await sql`SELECT x.role_name FROM club_member_permissions p LEFT JOIN club_permission_roles x ON x.id=p.permission_role_id WHERE p.club_member_id=${m(member)}`)[0]?.role_name ?? null;
  const openOffices = async (member: number) =>
    (await sql`SELECT office FROM club_offices WHERE club_member_id=${m(member)} AND ended_at IS NULL ORDER BY office`).map((x) => x.office);

  beforeAll(async () => {
    await sql.unsafe(schema);
    await sql.unsafe(readFileSync(migration, "utf8"));
    await sql.unsafe(triggers);
  });
  afterAll(async () => { await sql.end(); });

  beforeEach(async () => {
    await as(null);
    await sql.unsafe(`TRUNCATE clubs, club_members, club_permission_roles, club_member_permissions, club_offices, user_roles`);
    await sql`INSERT INTO clubs(id, chairman_member_id, secretary_member_id) VALUES (${club}, ${m(CHAIR)}, ${m(SEC)})`;
    for (const n of [CHAIR, SEC, A, B, C, CLUBPERM]) await sql`INSERT INTO club_members(id, club_id, user_id) VALUES (${m(n)}, ${club}, ${u(n)})`;
    await sql`INSERT INTO club_permission_roles(id, club_id, role_name, permissions) VALUES
      (${ROLE.chairman}, ${club}, 'Chairman', '{club,members,users}'), (${ROLE.secretary}, ${club}, 'Secretary', '{club,members}'),
      (${ROLE.treasurer}, ${club}, 'Treasurer', '{finance}'), (${ROLE.captain}, ${club}, 'Club Captain', '{leagues}'), (${ROLE.bar}, ${club}, 'Bar', '{bar}')`;
    await sql`INSERT INTO club_member_permissions(club_member_id, permission_role_id, custom_permissions) VALUES
      (${m(CHAIR)}, ${ROLE.chairman}, '{}'), (${m(SEC)}, ${ROLE.secretary}, '{affiliation}'), (${m(CLUBPERM)}, NULL, '{club}')`;
    await sql`INSERT INTO club_offices(club_id, office, club_member_id) VALUES (${club}, 'chairman', ${m(CHAIR)}), (${club}, 'secretary', ${m(SEC)})`;
  });

  it("gives a new secretary the Secretary role and takes it back from the previous one, keeping his own permissions", async () => {
    await as(CHAIR);
    await sql`UPDATE clubs SET secretary_member_id=${m(A)} WHERE id=${club}`;
    expect(await roleOf(A)).toBe("Secretary");
    expect(await roleOf(SEC)).toBeNull();
    expect((await sql`SELECT custom_permissions FROM club_member_permissions WHERE club_member_id=${m(SEC)}`)[0].custom_permissions).toEqual(["affiliation"]);
    expect(await openOffices(A)).toEqual(["secretary"]);
    expect(await openOffices(SEC)).toEqual([]);
  });

  it("gives a new treasurer the Treasurer role when only that office changes", async () => {
    await as(CHAIR);
    await sql`UPDATE clubs SET treasurer_member_id=${m(B)} WHERE id=${club}`;
    expect(await roleOf(B)).toBe("Treasurer");
  });

  it("uses the club's own Club Manager and Vice-Chairman roles when it has them, otherwise Club Captain and Chairman", async () => {
    await as(CHAIR);
    await sql`UPDATE clubs SET club_manager_member_id=${m(A)}, vice_chairman_member_id=${m(B)} WHERE id=${club}`;
    expect(await roleOf(A)).toBe("Club Captain");
    expect(await roleOf(B)).toBe("Chairman");
    await sql`INSERT INTO club_permission_roles(id, club_id, role_name, permissions) VALUES (${ROLE.manager}, ${club}, 'Club Manager', '{courts}'), (${ROLE.vice}, ${club}, 'Vice-Chairman', '{club}')`;
    await sql`UPDATE clubs SET club_manager_member_id=${m(C)}, vice_chairman_member_id=${m(A)} WHERE id=${club}`;
    expect(await roleOf(C)).toBe("Club Manager");
    expect(await roleOf(A)).toBe("Vice-Chairman");
    expect(await roleOf(B)).toBeNull();
  });

  it("lets the Chairman hand the chair to someone else: the new Chairman gets the role, the old one loses it", async () => {
    await as(CHAIR);
    await sql`UPDATE clubs SET chairman_member_id=${m(A)} WHERE id=${club}`;
    expect(await roleOf(A)).toBe("Chairman");
    expect(await roleOf(CHAIR)).toBeNull();
  });

  it("keeps the role of an office still held when another office is given up", async () => {
    await as(CHAIR);
    await sql`UPDATE clubs SET treasurer_member_id=${m(SEC)} WHERE id=${club}`;
    expect(await roleOf(SEC)).toBe("Treasurer");
    await sql`UPDATE clubs SET treasurer_member_id=${m(B)} WHERE id=${club}`;
    expect(await roleOf(SEC)).toBe("Secretary");
    expect(await roleOf(B)).toBe("Treasurer");
  });

  it("leaves a hand-picked role alone when its holder leaves an office", async () => {
    await as(CHAIR);
    await sql`UPDATE club_member_permissions SET permission_role_id=${ROLE.bar} WHERE club_member_id=${m(SEC)}`;
    await sql`UPDATE clubs SET secretary_member_id=${m(A)} WHERE id=${club}`;
    expect(await roleOf(SEC)).toBe("Bar");
  });

  it("refuses someone who is not the Chairman making himself Treasurer, and changes nothing", async () => {
    await as(CLUBPERM);
    await expect(sql`UPDATE clubs SET treasurer_member_id=${m(CLUBPERM)} WHERE id=${club}`).rejects.toThrow(/Only the club Chairman/);
    expect(await roleOf(CLUBPERM)).toBeNull();
    expect((await sql`SELECT treasurer_member_id FROM clubs WHERE id=${club}`)[0].treasurer_member_id).toBeNull();
  });

  it("lets a club admin appoint the first Chairman when the club has none", async () => {
    await sql`UPDATE clubs SET chairman_member_id=NULL WHERE id=${club}`;
    await sql`UPDATE club_members SET role='admin' WHERE id=${m(C)}`;
    await as(C);
    await sql`UPDATE clubs SET chairman_member_id=${m(A)} WHERE id=${club}`;
    expect(await roleOf(A)).toBe("Chairman");
  });

  it("still blocks a direct permission change by a non-Chairman, even with the office marker set by hand", async () => {
    await as(CLUBPERM);
    await sql`SELECT set_config('squashhub.office_role_sync', ${club}, false)`;
    await expect(sql`UPDATE club_member_permissions SET permission_role_id=${ROLE.treasurer} WHERE club_member_id=${m(CLUBPERM)}`).rejects.toThrow(/Only the club Chairman/);
    await sql`SELECT set_config('squashhub.office_role_sync', '', false)`;
  });
});
