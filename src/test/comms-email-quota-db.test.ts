import { describe, expect, it } from "vitest";
import postgres from "postgres";

(process.env.PGHOST ? describe : describe.skip)("Atomic nomination quota", () => {
  it("keeps one reservation per audience member and restricts quota calls to the sender", async () => {
    const sql = postgres({ host: process.env.PGHOST, port: Number(process.env.PGPORT || 5432), database: process.env.PGDATABASE,
      username: process.env.PGUSER, password: process.env.PGPASSWORD, ssl: process.env.PGSSLMODE === "disable" ? false : "require", max: 1 });
    try {
      await sql.begin(async (tx) => {
        const campaigns = await tx`select id, audience_member_ids from public.comms_campaigns where id='ad84da55-496d-44dd-8fe3-523ba6b52282'`;
        expect(campaigns.length).toBe(1);
        // The campaign has since finished sending, so the count is no longer fixed at 30.
        // The rule that must always hold: at most one reservation per member, never beyond the audience.
        const attempts = await tx`select club_member_id from public.comms_email_attempts where campaign_id=${campaigns[0].id}`;
        const audience: string[] = campaigns[0].audience_member_ids;
        expect(attempts.length).toBeLessThanOrEqual(audience.length);
        expect(new Set(attempts.map((a) => a.club_member_id)).size).toBe(attempts.length);
        const grants = await tx`select has_function_privilege('anon','public.reserve_nomination_email(uuid,uuid)','EXECUTE') as anon,
          has_function_privilege('authenticated','public.reserve_nomination_email(uuid,uuid)','EXECUTE') as authenticated,
          has_function_privilege('service_role','public.reserve_nomination_email(uuid,uuid)','EXECUTE') as sender`;
        expect(grants[0]).toMatchObject({ anon: false, authenticated: false, sender: true });
      });
    } finally { await sql.end(); }
  });
});