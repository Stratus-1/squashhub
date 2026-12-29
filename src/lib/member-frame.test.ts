import { describe, expect, it } from "vitest";
import { isAdminPage, isMemberTab } from "./member-frame";

describe("member frame", () => {
  it("knows the pages in the bottom bar, which need no Back", () => {
    for (const path of ["/", "/bookings", "/honesty-bar", "/my-account", "/more"]) expect(isMemberTab(path)).toBe(true);
    for (const path of ["/ladder", "/events/1", "/more/x"]) expect(isMemberTab(path)).toBe(false);
  });
  it("leaves the pages for staff alone", () => {
    for (const path of ["/club-admin", "/club-admin/x", "/admin", "/bar/counter", "/s/abc/counter", "/c/club/s/abc/counter", "/md/abc", "/md/abc/court/1/mark"]) expect(isAdminPage(path)).toBe(true);
    for (const path of ["/", "/club-documents", "/club-champs/1", "/s/abc", "/match-marker"]) expect(isAdminPage(path)).toBe(false);
  });
});
