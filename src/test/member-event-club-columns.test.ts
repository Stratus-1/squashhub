import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("club settings loaded for the event form", () => {
  it("loads both member event limits instead of falling back to 1 event and 4 occurrences", () => {
    const source = readFileSync(resolve(process.cwd(), "src/contexts/ClubContext.tsx"), "utf8");
    const list = source.match(/const RESTRICTED_CLUB_COLS =\s*"([^"]+)"/)?.[1] ?? "";
    const columns = list.split(",").map((column) => column.trim());

    expect(columns).toContain("max_member_events_per_month");
    expect(columns).toContain("max_member_event_occurrences");
  });
});
