import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const sql = readFileSync("drizzle/migrations/0798_tournament_fee_rule_setup_permission.sql", "utf8");

describe("tournament fee rule permission", () => {
  it("lets whoever may set up tournaments save how the entry fee is charged", () => {
    const guard = sql.slice(sql.indexOf("IF v_club IS NULL"), sql.indexOf("RAISE EXCEPTION"));
    expect(guard).toContain("is_club_admin_or_permitted(auth.uid(), v_club, 'champs.setup')");
    expect(guard).toContain("auth.uid() IS NULL");
    expect(sql).toContain("'champ_fee_basis_set'");
  });
});
