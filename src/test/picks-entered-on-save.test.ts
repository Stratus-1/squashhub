import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { picksEnteredOnSave } from "@/lib/smart-builder/pick-entries";
import { picksSignature } from "@/lib/smart-builder/pick-removals";

describe("selected players are invitations until they confirm", () => {
  it("does not enter selected players when players must enter themselves", () => {
    expect(picksEnteredOnSave(true, undefined, false)).toBe(false);
    expect(picksEnteredOnSave(true, false, true)).toBe(false);
  });
  it("enters them at once only when the organiser ticks it", () => {
    expect(picksEnteredOnSave(true, true, false)).toBe(true);
  });
  it("always enters players when the organiser picks the whole field", () => {
    expect(picksEnteredOnSave(false, false, false)).toBe(true);
  });
  it("keeps tournaments created before the tick entering their picks", () => {
    expect(picksEnteredOnSave(true, undefined, true)).toBe(true);
  });
  it("marks a changed auto-entry choice as unsaved even when the players are unchanged", () => {
    const picks = { alice: ["Open"] };
    expect(picksSignature(picks, [], true)).not.toBe(picksSignature(picks, [], false));
    expect(picksSignature(picks, [], true)).toBe(picksSignature(picks, [], true));
  });
  it("server skips players without an entry when confirmation is still needed", () => {
    const sql = readFileSync("drizzle/migrations/0800_selected_players_invited_until_confirmed.sql", "utf8");
    const notFound = sql.slice(sql.indexOf("IF NOT FOUND THEN"), sql.indexOf("INSERT INTO public.club_champs_registrations"));
    expect(notFound).toContain("IF NOT coalesce(p_confirm, true) THEN CONTINUE; END IF;");
  });
});

describe("auto-enter covers players already invited (migration 0806)", () => {
  it("promotes an unanswered invitation to an organiser entry without marking it paid", async () => {
    const { readFileSync } = await import("node:fs");
    const sql = readFileSync("drizzle/migrations/0806_auto_enter_unanswered_invitations.sql", "utf8");
    const branch = sql.slice(sql.indexOf("r.confirmed_at IS NULL"), sql.indexOf("ELSIF r.partner_member_id IS DISTINCT FROM v_legacy"));
    expect(branch).toContain("coalesce(r.status,'')) = 'invited'");
    expect(branch).toContain("confirmed_at = now(), confirmation_source = 'admin'");
    expect(branch).toContain("registration_source = 'admin'");
    expect(branch).toContain("WHEN p_fee_due THEN 'pending_payment' ELSE 'invited'");
    expect(sql).toMatch(/ELSIF coalesce\(p_confirm, true\) AND r\.confirmed_at IS NULL/);
  });
});
