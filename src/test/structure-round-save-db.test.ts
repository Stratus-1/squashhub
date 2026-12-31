import { beforeAll, beforeEach, afterAll, describe, it, expect } from "vitest";
import postgres from "postgres";
import { readFileSync } from "node:fs";
const port = process.env.STRUCTURE_ROUND_TEST_PORT;
const id = "00000000-0000-0000-0000-000000000001";
const answers = { originalStructure: { _unit_keys: ["Mens B", "Ladies B"] }, stagePlans: { "Mens B": [{ kind: "swiss", rounds: 4 }], "Ladies B": [{ kind: "swiss", rounds: 4 }] } };
const spec = { divisions: [1, 2].map(n => ({ groupNumber: n, divisionId: `g${n}`, stages: [{ id: `main${n}`, order: 0, kind: "swiss", swissRounds: 3 }] })) };
(port ? describe : describe.skip)("Structure round save (isolated database)", () => {
 const sql = postgres({ host: "127.0.0.1", port: Number(port), database: "postgres", username: "lovable", max: 1, onnotice: () => {} });
 beforeAll(async () => {
  await sql.unsafe(`CREATE SCHEMA auth; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT '${id}'::uuid $$;
   CREATE ROLE authenticated; CREATE ROLE anon;
   CREATE TABLE tournaments(id uuid PRIMARY KEY, club_id uuid, builder_architecture text, builder_spec jsonb, beta_lifecycle jsonb, swiss_rounds jsonb);
   CREATE FUNCTION can_manage_tournament(uuid,uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT coalesce(current_setting('test.allowed',true),'yes')='yes' $$;
   CREATE TABLE club_champs_matches(champ_id uuid,group_number int);
   CREATE TABLE tournament_divisions(id uuid,tournament_id uuid,spec_key text);
   CREATE TABLE tournament_stages(tournament_id uuid,division_id uuid,spec_key text,config jsonb);
   CREATE TABLE audit_events(club_id uuid,actor_user_id uuid,entity_type text,entity_id uuid,action text,reason text,before_data jsonb,after_data jsonb);`);
  await sql.unsafe(readFileSync("drizzle/migrations/0838_structure_swiss_rounds_atomic.sql", "utf8"));
 });
 beforeEach(async () => {
  await sql.unsafe("TRUNCATE tournaments,club_champs_matches,tournament_divisions,tournament_stages,audit_events; SET test.allowed='yes'");
  await sql`INSERT INTO tournaments VALUES(${id},${id},'structured',${sql.json(spec)},${sql.json({ answers })},'{"1":3,"2":3}')`;
  for (const n of [1,2]) {
   const did = `00000000-0000-0000-0000-00000000000${n}`;
   await sql`INSERT INTO tournament_divisions VALUES(${did},${id},${`g${n}`})`;
   await sql`INSERT INTO tournament_stages VALUES(${id},${did},${`main${n}`},'{"swissRounds":3}')`;
  }
 });
 afterAll(async () => { await sql.end(); });
 const save = (a=answers) => sql`SELECT sync_structure_swiss_rounds(${id},${sql.json(a)},'{"1":4,"2":4}')`;
 it("saves four rounds to the log plan and both mirrors, without generating games", async () => {
  await save();
  const t=(await sql`SELECT * FROM tournaments`)[0];
  expect(t.builder_spec.divisions.map((d:any)=>d.stages[0].swissRounds)).toEqual([4,4]);
  expect(t.swiss_rounds).toEqual({1:4,2:4});
  expect((await sql`SELECT config FROM tournament_stages`).map(r=>r.config.swissRounds)).toEqual([4,4]);
  expect(await sql`SELECT * FROM club_champs_matches`).toHaveLength(0);
 });
 it("refuses stale setup without changing the plan", async () => {
  await expect(save({ ...answers, format: {} } as any)).rejects.toThrow(/changed elsewhere/);
  expect((await sql`SELECT swiss_rounds FROM tournaments`)[0].swiss_rounds).toEqual({1:3,2:3});
 });
 it("rolls back every category and mirror if one has games", async () => {
  await sql`INSERT INTO club_champs_matches VALUES(${id},2)`;
  await expect(save()).rejects.toThrow(/already has games/);
  expect((await sql`SELECT config FROM tournament_stages`).map(r=>r.config.swissRounds)).toEqual([3,3]);
  expect((await sql`SELECT builder_spec FROM tournaments`)[0].builder_spec).toEqual(spec);
  expect(await sql`SELECT * FROM audit_events`).toHaveLength(0);
 });
 it("requires tournament management permission", async () => {
  await sql.unsafe("SET test.allowed='no'");
  await expect(save()).rejects.toThrow(/authorised/);
 });
});
