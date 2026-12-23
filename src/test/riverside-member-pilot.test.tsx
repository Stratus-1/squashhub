import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isRiversideMemberPilot, memberAgenda, southernAfricaMinutes } from "@/lib/member-pilot";

const source = (path: string) => readFileSync(path, "utf8");

describe("Riverside member visual pilot", () => {
  it("is scoped to Riverside only", () => {
    expect(isRiversideMemberPilot("11111111-1111-1111-1111-111111111111")).toBe(true);
    expect(isRiversideMemberPilot("another-club")).toBe(false);
    expect(isRiversideMemberPilot(null)).toBe(false);
  });

  it("combines real bookings and league games chronologically", () => {
    expect(memberAgenda([
      { id: "b2", date: "2026-12-24", start_time: "18:00:00", end_time: "18:30:00", court_name: "Court 1", opponent_name: "Partner" },
      { id: "b1", date: "2026-12-23", start_time: "17:30:00", end_time: "18:00:00", court_name: "Court 2" },
    ], [
      { id: "f1", fixture_date: "2026-12-23", fixture_time: "18:30:00", home_team_code: "Riv 1", away_team_code: "CSIR 2", division: "Men 3" },
    ]).map((item) => item.id)).toEqual(["booking-b1", "fixture-f1", "booking-b2"]);
  });

  it("uses Johannesburg time for the current court slot", () => {
    expect(southernAfricaMinutes(new Date("2026-06-01T16:05:00Z"))).toBe(18 * 60 + 5);
    expect(southernAfricaMinutes(new Date("2026-12-01T16:05:00Z"))).toBe(18 * 60 + 5);
  });

  it("keeps the pilot presentation-only and preserves the standard dashboard", () => {
    const dashboard = source("src/pages/Dashboard.tsx");
    const stage = source("src/components/MemberCourtStage.tsx");
    const shell = source("src/components/DesktopShell.tsx");
    expect(dashboard).toContain("if (isRiversideMemberPilot(clubId))");
    expect(dashboard).toContain("if (!isMobile) {");
    expect(dashboard).toContain("<DashboardDesktop");
    expect(stage).toContain('to={`/bookings?${dateQuery}`}');
    expect(stage).not.toContain(".insert(");
    expect(stage).not.toContain(".update(");
    expect(shell).toContain("if (isRiversideMemberPilot(clubData?.club?.id))");
    expect(shell).toContain("<AppSidebar");
  });

  it("uses the prototype typography and SquashHub logo palette", () => {
    const css = source("src/index.css");
    expect(css).toContain("family=Barlow");
    expect(css).toContain("'Barlow Semi Condensed'");
    expect(css).toContain("--member-pilot-pink: 342 75% 57%");
    expect(css).toContain("--member-pilot-navy: 223 74% 12%");
    expect(css).toContain("--accent: 44 91% 58%");
  });
});
