import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("club settings loaded for the booking screen", () => {
  it("loads how many days ahead members can book, also for people viewing a club they are not a member of", () => {
    const source = readFileSync(resolve(process.cwd(), "src/contexts/ClubContext.tsx"), "utf8");
    const list = source.match(/const RESTRICTED_CLUB_COLS =\s*"([^"]+)"/)?.[1] ?? "";
    expect(list.split(",").map((c) => c.trim())).toContain("booking_days_ahead");
  });
});
