import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import postgres from "postgres";

// Synthetic database only (rolled back). Never point this suite at hosted member data.
// Run against an EMPTY throwaway database: MEETINGS_TEST_SOCKET=/path/to/socket [MEETINGS_TEST_PORT=55432] bunx vitest run src/test/meeting-minutes-db.test.ts
const SOCKET = process.env.MEETINGS_TEST_SOCKET;
const PORT = Number(process.env.MEETINGS_TEST_PORT || 55432);
const MIGRATIONS = ["0612_committee_assistance_meetings_minutes", "0615_meeting_agenda_finalise", "0616_meeting_agenda_reopen", "0617_minutes_committee_edit"].map((m) => `drizzle/migrations/${m}.sql`);

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const C1 = id(1), C2 = id(2);
const SEC = id(10), CHAIR = id(11), ADMIN = id(12), TREASURER = id(13), ADMIN2 = id(14);
const M_SEC = id(20), M_CHAIR = id(21), M_ADMIN = id(22), M_TREASURER = id(23), M_ADMIN2 = id(24);
const BALLOT = id(30);

const SCHEMA = `
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role; END IF;
END $$;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
CREATE SCHEMA storage;
CREATE TABLE storage.objects(bucket_id text, name text);
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION storage.foldername(name text) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$ SELECT (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
CREATE TABLE clubs(id uuid PRIMARY KEY, name text);
CREATE TABLE club_members(id uuid PRIMARY KEY, club_id uuid, user_id uuid, name text, role text DEFAULT 'member', status text DEFAULT 'active');
CREATE TABLE test_offices(member_id uuid, office text);
CREATE TABLE agm_ballots(id uuid PRIMARY KEY, club_id uuid, title text, status text DEFAULT 'completed', meeting_at timestamptz, meeting_venue text,
  agenda jsonb, documents jsonb, completed_at timestamptz, created_at timestamptz DEFAULT now(), runoff_parent_id uuid);
CREATE TABLE club_document_categories(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid, name text, standard_key text, sort_order int, members_visible boolean);
CREATE TABLE club_documents(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid, category_id uuid, title text, file_path text, file_name text, mime_type text,
  size_bytes bigint, members_visible boolean, uploaded_by uuid, source_ref text, document_date date, updated_at timestamptz DEFAULT now());
CREATE FUNCTION is_club_admin(_user uuid, _club uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS (SELECT 1 FROM club_members WHERE user_id=_user AND club_id=_club AND role='admin') $$;
CREATE FUNCTION is_platform_admin(_user uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
CREATE FUNCTION _approval_member_offices(p_member uuid, p_club uuid) RETURNS text LANGUAGE sql STABLE AS $$ SELECT string_agg(office, ', ') FROM test_offices WHERE member_id=p_member $$;
CREATE FUNCTION club_has_chairman(_club uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM club_members m JOIN test_offices o ON o.member_id=m.id AND o.office='chairman' WHERE m.club_id=_club) $$;
CREATE FUNCTION is_club_chairman_strict(_user uuid, _club uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM club_members m JOIN test_offices o ON o.member_id=m.id AND o.office='chairman' WHERE m.club_id=_club AND m.user_id=_user) $$;
CREATE FUNCTION can_use_club_approvals(p_club uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM club_members m WHERE m.club_id=p_club AND m.user_id=auth.uid() AND (m.role='admin' OR _approval_member_offices(m.id,p_club) IS NOT NULL)) $$;
CREATE FUNCTION can_manage_agm(_user uuid, _club uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
`;
const SEED = `
INSERT INTO clubs VALUES ('${C1}','CSIR Squash'), ('${C2}','No Chairman Club');
INSERT INTO club_members(id, club_id, user_id, name, role) VALUES
  ('${M_SEC}','${C1}','${SEC}','Willem','member'), ('${M_CHAIR}','${C1}','${CHAIR}','Grant','member'), ('${M_ADMIN}','${C1}','${ADMIN}','Admin One','admin'),
  ('${M_TREASURER}','${C1}','${TREASURER}','Ilana','member'), ('${M_ADMIN2}','${C2}','${ADMIN2}','Admin Two','admin');
INSERT INTO test_offices VALUES ('${M_SEC}','secretary'), ('${M_CHAIR}','chairman'), ('${M_TREASURER}','treasurer');
INSERT INTO agm_ballots(id, club_id, title, meeting_at) VALUES ('${BALLOT}','${C1}','CSIR AGM','2026-11-21T08:00:00Z');
`;
const WRITTEN = JSON.stringify({ heading: "Minutes", sections: [{ id: "a", title: "Welcome", text: "The Chairman welcomed everyone." }] });
const EMPTY = JSON.stringify({ heading: "Minutes", sections: [{ id: "a", title: "Welcome", text: "" }] });

describe.skipIf(!SOCKET)("Committee meetings and minutes (database rules)", () => {
  const run = async (fn: (h: {
    as: (user: string) => Promise<void>;
    q: (sql: string, params?: unknown[]) => Promise<any[]>;
    refused: (sql: string, params?: unknown[]) => Promise<string>;
  }) => Promise<void>) => {
    const sql = postgres({ host: SOCKET, port: PORT, username: "postgres", database: "postgres", max: 1, onnotice: () => {} });
    try {
      await sql.begin(async (tx) => {
        await tx.unsafe(SCHEMA);
        for (const m of MIGRATIONS) await tx.unsafe(readFileSync(m, "utf8"));
        await tx.unsafe(SEED);
        const q = (text: string, params: unknown[] = []) => tx.unsafe(text, params as any) as unknown as Promise<any[]>;
        await fn({
          q,
          as: async (user) => { await q(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [user]); },
          refused: async (text, params = []) => {
            await tx.unsafe("SAVEPOINT s");
            try { await tx.unsafe(text, params as any); await tx.unsafe("RELEASE SAVEPOINT s"); return ""; }
            catch (e: any) { await tx.unsafe("ROLLBACK TO SAVEPOINT s"); return String(e.message || "refused"); }
          },
        });
        throw new Error("ROLLBACK_SYNTHETIC_TEST");
      }).catch((e) => { if (e.message !== "ROLLBACK_SYNTHETIC_TEST") throw e; });
    } finally { await sql.end(); }
  };
  const meeting = (club: string): [string, unknown[]] => [`SELECT meeting_save($1, NULL, 'Committee meeting', now(), 'Clubhouse', '[]'::jsonb, '[]'::jsonb) AS id`, [club]];
  const save = `SELECT meeting_minutes_save($1, $2, $3, $4::text::jsonb, NULL, NULL) AS id`;
  const sign = (club: string) => `SELECT meeting_minutes_sign($1, '${club}/signatures/s.png', 'Minutes', '${club}/library/minutes/signed.pdf', 'minutes.pdf', 1000)`;

  it("locks a finalised agenda until the Chairman reopens it", async () => {
    await run(async ({ as, q, refused }) => {
      const change = `SELECT meeting_save($1, $2, 'Changed', now(), 'Clubhouse', '[{"id":"a","title":"Welcome"}]'::jsonb, '[]'::jsonb)`;
      await as(SEC);
      const [m] = await q(...meeting(C1));
      expect(await refused(`SELECT meeting_finalize_agenda($1)`, [m.id])).toMatch(/at least one agenda point/);
      await q(change, [C1, m.id]);
      await as(TREASURER);
      expect(await refused(`SELECT meeting_finalize_agenda($1)`, [m.id])).toMatch(/Secretary, Chairman or a club admin/);
      await as(SEC);
      await q(`SELECT meeting_finalize_agenda($1)`, [m.id]);
      expect(await refused(change, [C1, m.id])).toMatch(/agenda of this meeting is final/);
      expect(await refused(`SELECT meeting_reopen_agenda($1)`, [m.id])).toMatch(/Only the Chairman/);
      await as(ADMIN);
      expect(await refused(`SELECT meeting_reopen_agenda($1)`, [m.id])).toMatch(/Only the Chairman/);
      await as(CHAIR);
      await q(`SELECT meeting_reopen_agenda($1)`, [m.id]);
      await as(SEC);
      expect(await refused(change, [C1, m.id])).toBe("");
      expect((await q(`SELECT kind FROM club_meeting_events WHERE meeting_id = $1 ORDER BY created_at, kind`, [m.id])).map((r) => r.kind)).toEqual(expect.arrayContaining(["agenda_finalized", "agenda_reopened"]));
    });
  });

  it("lets only the Secretary, Chairman or a club admin schedule meetings and write minutes", async () => {
    await run(async ({ as, q, refused }) => {
      await as(TREASURER);
      expect(await refused(...meeting(C1))).toMatch(/Secretary, Chairman or a club admin/);
      await as(SEC);
      const [m] = await q(...meeting(C1));
      // Only the Secretary, Chairman or an admin generate the minutes; then the whole committee may add to the wording.
      await as(TREASURER);
      expect(await refused(save, [C1, m.id, null, WRITTEN])).toMatch(/Secretary, Chairman or a club admin can generate/);
      await as(ADMIN);
      expect((await q(save, [C1, m.id, null, EMPTY]))[0].id).toBeTruthy();
      await as(TREASURER);
      expect(await refused(`SELECT meeting_minutes_save($1, $2, NULL, $3::text::jsonb, true, NULL)`, [C1, m.id, WRITTEN])).toBe("");
      const [row] = await q(`SELECT content->'sections'->0->>'text' AS text, members_visible, id FROM club_meeting_minutes WHERE meeting_id = $1`, [m.id]);
      expect(row.text).toBe("The Chairman welcomed everyone.");
      expect(row.members_visible).toBe(false);
      expect(await refused(`SELECT meeting_minutes_set_status($1, 'awaiting_signature')`, [row.id])).not.toBe("");
      expect(await refused(sign(C1), [row.id])).not.toBe("");
      await as(ADMIN2);
      expect(await refused(save, [C1, m.id, null, WRITTEN])).toMatch(/Only committee members/);
    });
  });

  it("makes the Chairman's signature final: the Secretary and an admin cannot sign, and signed minutes are locked", async () => {
    await run(async ({ as, q, refused }) => {
      await as(SEC);
      const [m] = await q(...meeting(C1));
      const [min] = await q(save, [C1, m.id, null, WRITTEN]);
      expect(await refused(sign(C1), [min.id])).toMatch(/Only the Chairman/);
      await as(ADMIN);
      expect(await refused(sign(C1), [min.id])).toMatch(/Only the Chairman/);
      await as(CHAIR);
      await q(sign(C1), [min.id]);
      const [row] = await q(`SELECT status, signed_name, signed_by_member_id, document_id FROM club_meeting_minutes WHERE id=$1`, [min.id]);
      expect(row).toMatchObject({ status: "signed", signed_name: "Grant", signed_by_member_id: M_CHAIR });
      // Committee minutes are filed for the committee only unless ticked for members.
      const [doc] = await q(`SELECT d.members_visible, d.source_ref, c.standard_key FROM club_documents d JOIN club_document_categories c ON c.id=d.category_id WHERE d.id=$1`, [row.document_id]);
      expect(doc).toMatchObject({ members_visible: false, source_ref: `minutes:${min.id}`, standard_key: "minutes" });

      await as(SEC);
      expect(await refused(save, [C1, m.id, null, WRITTEN])).toMatch(/signed/);
      expect(await refused(`SELECT meeting_minutes_set_status($1, 'draft')`, [min.id])).toMatch(/signed/);
      expect(await refused(`SELECT meeting_save($1, $2, 'Changed', now(), '', '[]'::jsonb, '[]'::jsonb)`, [C1, m.id])).toMatch(/signed/);
      expect(await refused(`SELECT meeting_delete($1)`, [m.id])).toMatch(/signed/);
      expect(await refused(`UPDATE club_meeting_minutes SET content='{}'::jsonb WHERE id=$1`, [min.id])).toMatch(/final/);
      expect(await refused(`DELETE FROM club_meeting_minutes WHERE id=$1`, [min.id])).toMatch(/final/);
      await as(CHAIR);
      expect(await refused(sign(C1), [min.id])).toMatch(/already signed/);
    });
  });

  it("lets a club admin sign only where no Chairman is appointed", async () => {
    await run(async ({ as, q }) => {
      await as(ADMIN2);
      const [m] = await q(...meeting(C2));
      const [min] = await q(save, [C2, m.id, null, WRITTEN]);
      await q(sign(C2), [min.id]);
      expect((await q(`SELECT status FROM club_meeting_minutes WHERE id=$1`, [min.id]))[0].status).toBe("signed");
    });
  });

  it("refuses to send or sign minutes with nothing written", async () => {
    await run(async ({ as, q, refused }) => {
      await as(SEC);
      const [m] = await q(...meeting(C1));
      const [min] = await q(save, [C1, m.id, null, EMPTY]);
      expect(await refused(`SELECT meeting_minutes_set_status($1, 'awaiting_signature')`, [min.id])).toMatch(/Write the minutes/);
      await as(CHAIR);
      expect(await refused(sign(C1), [min.id])).toMatch(/nothing in the minutes/);
    });
  });

  it("shares AGM minutes with members as a draft, and the signed version replaces that same document", async () => {
    await run(async ({ as, q, refused }) => {
      await as(SEC);
      const [m] = await q(...meeting(C1));
      const [committee] = await q(save, [C1, m.id, null, WRITTEN]);
      const draft = `SELECT meeting_minutes_publish_draft($1, 'Minutes of the CSIR AGM (draft)', '${C1}/library/minutes/draft.pdf', 'draft.pdf', 900)`;
      expect(await refused(draft, [committee.id])).toMatch(/Only AGM minutes/);
      const [agm] = await q(save, [C1, null, BALLOT, WRITTEN]);
      await q(draft, [agm.id]);
      let docs = await q(`SELECT title, members_visible, file_path FROM club_documents WHERE source_ref=$1`, [`minutes:${agm.id}`]);
      expect(docs).toEqual([{ title: "Minutes of the CSIR AGM (draft)", members_visible: true, file_path: `${C1}/library/minutes/draft.pdf` }]);
      expect((await q(`SELECT status, draft_circulated_at IS NOT NULL AS shared FROM club_meeting_minutes WHERE id=$1`, [agm.id]))[0]).toEqual({ status: "draft", shared: true });
      await as(CHAIR);
      await q(sign(C1), [agm.id]);
      docs = await q(`SELECT title, members_visible, file_path FROM club_documents WHERE source_ref=$1`, [`minutes:${agm.id}`]);
      expect(docs).toEqual([{ title: "Minutes", members_visible: true, file_path: `${C1}/library/minutes/signed.pdf` }]);
    });
  });

  it("keeps files and minutes inside their own club", async () => {
    await run(async ({ as, q, refused }) => {
      await as(SEC);
      const other = JSON.stringify([{ name: "x.pdf", path: `${C2}/files/x.pdf`, item: "a" }]);
      expect(await refused(`SELECT meeting_save($1, NULL, 'Committee meeting', now(), '', '[]'::jsonb, $2::text::jsonb)`, [C1, other])).toMatch(/does not belong/);
      expect(await refused(...meeting(C2))).toMatch(/Secretary, Chairman or a club admin/);
      const [m] = await q(...meeting(C1));
      const [min] = await q(save, [C1, m.id, null, WRITTEN]);
      await as(CHAIR);
      expect(await refused(`SELECT meeting_minutes_sign($1, '${C1}/signatures/s.png', 'Minutes', '${C2}/library/minutes/x.pdf', 'x.pdf', 1)`, [min.id])).toMatch(/does not belong/);
    });
  });

  it("never hands the transcript of a recording to the app", async () => {
    await run(async ({ as, q, refused }) => {
      await as(SEC);
      const [m] = await q(...meeting(C1));
      const [min] = await q(save, [C1, m.id, null, WRITTEN]);
      const [rec] = await q(`SELECT meeting_recording_add($1, NULL, '${C1}/recordings/r.webm', 'r.webm', 'audio/webm', 5000) AS id`, [min.id]);
      await q(`UPDATE club_meeting_recordings SET transcript='SECRET WORDS', status='drafted', draft='{"lines":[{"item_id":"a","text":"Brief."}]}'::jsonb WHERE id=$1`, [rec.id]);
      const [list] = await q(`SELECT meeting_recordings_list($1)::text AS j`, [min.id]);
      expect(list.j).toContain("Brief.");
      expect(list.j).not.toContain("SECRET WORDS");
      await as(TREASURER);
      expect(await refused(`SELECT meeting_recordings_list($1)`, [min.id])).toMatch(/Not allowed/);
    });
  });
});
