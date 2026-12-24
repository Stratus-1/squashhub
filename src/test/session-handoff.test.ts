import { describe, it, expect, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { productionRootHost, buildHandoffUrl, parseHandoffHash, isSafeSubdomain } from "@/lib/session-handoff";

describe("root sign-in hands member to their club", () => {
  it("only the main page counts as root", () => {
    expect(productionRootHost("squashhub.co.za")).toBe("squashhub.co.za");
    expect(productionRootHost("www.squashhub.co.za")).toBe("squashhub.co.za");
    expect(productionRootHost("csi.squashhub.co.za")).toBeNull();
    expect(productionRootHost("localhost")).toBeNull();
  });
  it("round-trips the session to the club address", () => {
    const url = buildHandoffUrl("https:", "squashhub.co.za", "csi", "a.b.c", "r1");
    expect(url.startsWith("https://csi.squashhub.co.za/#")).toBe(true);
    expect(parseHandoffHash(new URL(url).hash)).toEqual({ at: "a.b.c", rt: "r1" });
  });
  it("rejects unsafe club addresses", () => {
    expect(isSafeSubdomain("csi")).toBe(true);
    expect(isSafeSubdomain("evil.com/x")).toBe(false);
  });
});

import { clubSignInUrl } from "@/lib/session-handoff";
describe("club sign-in address from the main page", () => {
  it("sends a member to his club's own sign-in page on the live site", () => {
    expect(clubSignInUrl("https:", "squashhub.co.za", "uit")).toBe("https://uit.squashhub.co.za/auth");
    expect(clubSignInUrl("https:", "www.squashhub.co.za", "csir")).toBe("https://csir.squashhub.co.za/auth");
  });
  it("stays on the same address in preview and refuses unsafe club names", () => {
    expect(clubSignInUrl("https:", "squashhub.lovable.app", "uit")).toBe("/auth?club=uit");
    expect(clubSignInUrl("https:", "squashhub.co.za", "evil.example.com/x")).toBeNull();
  });
  it.each([
    "id-preview--84cdc7bd-c950-4776-9fb1-c29f6232816d.lovable.app",
    "id-preview-6--84cdc7bd-c950-4776-9fb1-c29f6232816d.lovable.app",
    "id-preview-abc123--84cdc7bd-c950-4776-9fb1-c29f6232816d.lovable.app",
    "live--84cdc7bd-c950-4776-9fb1-c29f6232816d.workspace.lovable.app",
    "localhost",
    "127.0.0.1",
  ])("keeps club selection on the current preview or local host: %s", (host) => {
    expect(clubSignInUrl("https:", host, "riverside")).toBe("/auth?club=riverside");
  });
});
