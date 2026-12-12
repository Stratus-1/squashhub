import { describe, expect, it } from "vitest";
import { activeControlNotice, controlNoticeMessage } from "@/lib/club-control-notice";

const now = Date.parse("2026-12-12T10:00:00Z");
const note = { club_id: "uit", message: "Repairs underway", expires_at: "2026-12-12T11:00:00Z" };
describe("temporary club control notices", () => {
  it("shows an active note at its own club", () => expect(activeControlNotice(note, "uit", now)).toEqual(note));
  it("never lends a note to another club", () => expect(activeControlNotice(note, "csi", now)).toBeNull());
  it("hides at the exact expiry", () => expect(activeControlNotice(note, "uit", Date.parse(note.expires_at))).toBeNull());
  it("hides after expiry", () => expect(activeControlNotice(note, "uit", now + 7_200_000)).toBeNull());
  it("hides missing or invalid notes", () => {
    expect(activeControlNotice(null, "uit", now)).toBeNull();
    expect(activeControlNotice({ ...note, expires_at: "bad" }, "uit", now)).toBeNull();
  });
  it("requires real wording", () => expect(controlNoticeMessage.safeParse("   ").success).toBe(false));
  it("caps wording at 500 characters", () => {
    expect(controlNoticeMessage.safeParse("a".repeat(500)).success).toBe(true);
    expect(controlNoticeMessage.safeParse("a".repeat(501)).success).toBe(false);
  });
});