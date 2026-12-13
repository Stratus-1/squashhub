import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { readFileSync } from "node:fs";

const migration = readFileSync("drizzle/migrations/0670_csir_member_numbers_continue_club_sequence.sql", "utf8");
const plainImportMigration = readFileSync("drizzle/migrations/0674_optional_plain_imported_member_numbers.sql", "utf8");

// Disposable local PostgreSQL only; never use a hosted connection here.
const port = process.env.MEMBER_NUMBER_TEST_PORT;
const suite = port ? describe : describe.skip;

const csir = "e41098d4-9b19-4fc0-a082-d43ac13ff32b";
const other = "22222222-2222-2222-2222-222222222222";
const durbanville = "47f893f5-daa2-4771-a663-fa90a0705289";
const uitsig = "d8397b8a-60d3-4c4b-afee-25dab218bf19";

// Owner rule (Willem, 11 Dec 2026): new CSIR members continue the club's own
// number series after the highest number already given out, never a CSI number.
suite("plain club member number series in disposable PostgreSQL", () => {
  const sql = postgres({ host: "127.0.0.1", port: Number(port), database: "postgres", username: "lovable", max: 1, onnotice: () => {} });

  beforeAll(async () => {
    await sql.unsafe(`
      DROP SCHEMA IF EXISTS public CASCADE;
      CREATE SCHEMA public;
      CREATE TABLE public.clubs(
        id uuid PRIMARY KEY, name text, subdomain text,
        member_number_prefix text, member_number_length integer, member_number_start integer
      );
      CREATE TABLE public.club_members(
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid NOT NULL, club_member_number text
      );
      CREATE FUNCTION public.default_member_number_prefix(_name text, _sub text) RETURNS text
        LANGUAGE sql IMMUTABLE AS $$ SELECT upper(left(_sub, 3)) $$;
      INSERT INTO public.clubs VALUES
        ('${csir}', 'CSIR Squash', 'csi', 'CSI', 4, 1),
        ('${other}', 'Other Club', 'oth', 'OTH', 4, 1),
        ('${durbanville}', 'Durbanville Squash Club', 'dsc', 'DSC', 5, 1),
        ('${uitsig}', 'Uitsig Squash Club', 'uit', 'UIT', 4, 1);
      INSERT INTO public.club_members(club_id, club_member_number) VALUES
        ('${csir}', '3189'), ('${csir}', '3557'), ('${csir}', 'CSI0125'),
        ('${other}', 'OTH0007'),
        ('${durbanville}', 'DSC12426'), ('${durbanville}', 'DSC14631'),
        ('${uitsig}', 'UIT3898'), ('${uitsig}', 'UIT7503');
    `);
    await sql.unsafe(migration);
    await sql.unsafe(plainImportMigration);
    await sql.unsafe(`
      UPDATE public.clubs SET member_number_plain = true, member_number_prefix = ''
      WHERE id IN ('${durbanville}', '${uitsig}');
    `);
    await sql.unsafe(`
      CREATE TRIGGER club_members_assign_number BEFORE INSERT ON public.club_members
        FOR EACH ROW EXECUTE FUNCTION public.assign_club_member_number();
    `);
  });

  afterAll(async () => { await sql.end(); });

  it("gives new CSIR members the next numbers in the club's own series", async () => {
    const [a] = await sql`INSERT INTO public.club_members(club_id) VALUES (${csir}) RETURNING club_member_number`;
    const [b] = await sql`INSERT INTO public.club_members(club_id) VALUES (${csir}) RETURNING club_member_number`;
    expect([a.club_member_number, b.club_member_number]).toEqual(["3560", "3561"]);
    const [club] = await sql`SELECT member_number_prefix FROM public.clubs WHERE id = ${csir}`;
    expect(club.member_number_prefix).toBe("");
  });

  it("continues Durbanville after the highest older prefixed import without a prefix", async () => {
    const [m] = await sql`INSERT INTO public.club_members(club_id) VALUES (${durbanville}) RETURNING club_member_number`;
    expect(m.club_member_number).toBe("14632");
  });

  it("continues Uitsig after the highest older prefixed import without a prefix", async () => {
    const [m] = await sql`INSERT INTO public.club_members(club_id) VALUES (${uitsig}) RETURNING club_member_number`;
    expect(m.club_member_number).toBe("7504");
  });

  it("keeps an explicitly imported number exactly as supplied", async () => {
    const [m] = await sql`INSERT INTO public.club_members(club_id, club_member_number) VALUES (${durbanville}, 'DSC15000') RETURNING club_member_number`;
    expect(m.club_member_number).toBe("DSC15000");
  });

  it("leaves other clubs on their lettered numbers", async () => {
    const [m] = await sql`INSERT INTO public.club_members(club_id) VALUES (${other}) RETURNING club_member_number`;
    expect(m.club_member_number).toBe("OTH0008");
  });
});
