import { describe, expect, it } from "vitest";
import { DEFAULT_SUSPENSION_NOTICE, resolveSuspensionNotice, suspensionNoticeOpening } from "@/lib/member-suspension-notice";
import { DEFAULT_SUSPENSION_NOTICE as SERVER_DEFAULT, resolveSuspensionNotice as serverResolve } from "../../supabase/functions/_shared/member-suspension-notice";

describe("manual suspension letter wording", () => {
  it("tells the member by default that he can still view and pay his account", () => {
    expect(resolveSuspensionNotice()).toMatch(/view your account and pay/);
    expect(resolveSuspensionNotice("  ", null)).toBe(DEFAULT_SUSPENSION_NOTICE);
  });

  it("uses the club's saved wording, and this send's edit above it", () => {
    expect(resolveSuspensionNotice(null, "Club wording")).toBe("Club wording");
    expect(resolveSuspensionNotice("Edited for this member", "Club wording")).toBe("Edited for this member");
  });

  it("keeps the app and the sender on the same wording", () => {
    expect(SERVER_DEFAULT).toBe(DEFAULT_SUSPENSION_NOTICE);
    expect(serverResolve("x", "y")).toBe("x");
    expect(serverResolve("", "y")).toBe("y");
  });

  it("quotes the rule and end date in the opening", () => {
    const s = suspensionNoticeOpening({ clubName: "Uitsig", rule: "Rule 7.3", untilText: "3 December 2026" });
    expect(s).toContain("Rule 7.3 of the Uitsig constitution");
    expect(s).toContain("until 3 December 2026");
  });
});
