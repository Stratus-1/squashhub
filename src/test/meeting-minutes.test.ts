import { describe, expect, it } from "vitest";
import { draftMinutesEmail } from "@/lib/meetings/draft-email";
import { recordingProblem } from "@/lib/meetings/recordings";
import { addSubPoint, reorderSections, toggleSectionSub, applyRecordingDraft, committeeAgenda, minutesDocumentTitle, minutesNotReady, minutesNumbers, normaliseMinutes, prefillMinutes } from "@/lib/meetings/minutes";

let n = 0;
const makeId = () => `id-${++n}`;
const agenda = [{ id: "a", title: "Welcome and apologies" }, { id: "b", title: "Treasurer's report" }, { id: "c", title: "General" }];

describe("Meeting minutes", () => {
  it("starts a committee agenda with the standard points", () => {
    const list = committeeAgenda(makeId);
    expect(list.map((p) => p.title)).toEqual(["Welcome and apologies", "Approval of the minutes of the previous meeting",
      "Matters arising from the previous minutes", "Treasurer's report", "General", "Date of the next meeting", "Closure"]);
    expect(new Set(list.map((p) => p.id)).size).toBe(7);
  });

  it("generates one section per agenda point, in order, and lists the file uploaded on a point", () => {
    const m = prefillMinutes({ kind: "committee", clubName: "CSIR Squash", title: "Committee meeting", meetingLine: "7 December 2026 at 18:00, Clubhouse",
      agenda, documents: [{ name: "Budget 2027.pdf", path: "x/files/1", item: "b" }, { name: "Loose.pdf", path: "x/files/2" }] });
    expect(m.sections.map((s) => s.title)).toEqual(["Welcome and apologies", "Treasurer's report", "General"]);
    expect(m.sections[1].text).toBe("Tabled: Budget 2027.pdf.");
    expect(m.sections[0].text).toBe("");
    expect(m.heading).toBe("Minutes of the Committee meeting");
  });

  it("invents no decisions: AGM minutes only refer to the signed attendance register", () => {
    const m = prefillMinutes({ kind: "agm", clubName: "CSIR Squash", title: "CSIR AGM", meetingLine: "", agenda: [], makeId });
    expect(m.attendance).toBe("As per the signed attendance register.");
    expect(m.sections.length).toBe(12);
    expect(m.sections.every((s) => s.text === "")).toBe(true);
  });

  it("cannot go for signature while nothing has been written", () => {
    const m = prefillMinutes({ kind: "committee", clubName: "C", title: "Committee meeting", meetingLine: "", agenda });
    expect(minutesNotReady(m)).not.toBeNull();
    m.sections[0].text = "The Chairman welcomed everyone.";
    expect(minutesNotReady(m)).toBeNull();
  });

  it("recording notes fill empty points and never replace what the secretary typed", () => {
    const m = prefillMinutes({ kind: "committee", clubName: "C", title: "Committee meeting", meetingLine: "", agenda });
    m.sections[1].text = "Typed by the secretary.";
    const r = applyRecordingDraft(m, [{ item_id: "a", text: "Chairman welcomed all." }, { item_id: "b", text: "Recording version." }, { item_id: "zz", text: "Unknown point." }]);
    expect(r.content.sections[0]).toMatchObject({ text: "Chairman welcomed all.", fromRecording: true });
    expect(r.content.sections[1].text).toBe("Typed by the secretary.");
    expect(r).toMatchObject({ filled: 1, skipped: 2 });
  });

  it("a second recording part adds to recording notes instead of dropping them", () => {
    const m = prefillMinutes({ kind: "committee", clubName: "C", title: "Committee meeting", meetingLine: "", agenda });
    const first = applyRecordingDraft(m, [{ item_id: "c", text: "Court 2 lights to be replaced." }]).content;
    const second = applyRecordingDraft(first, [{ item_id: "c", text: "Quote to be obtained by the Captain." }]);
    expect(second.content.sections[2].text).toBe("Court 2 lights to be replaced.\nQuote to be obtained by the Captain.");
    expect(applyRecordingDraft(second.content, [{ item_id: "c", text: "Quote to be obtained by the Captain." }]).filled).toBe(0);
  });

  it("a voice note for one point is added below wording that was already typed", () => {
    const m = prefillMinutes({ kind: "committee", clubName: "C", title: "Committee meeting", meetingLine: "", agenda });
    m.sections[1].text = "Typed by the secretary.";
    const r = applyRecordingDraft(m, [{ item_id: "b", text: "Budget approved." }], { addToTyped: true });
    expect(r.content.sections[1].text).toBe("Typed by the secretary.\n\nBudget approved.");
    expect(r).toMatchObject({ filled: 1, skipped: 0 });
    expect(applyRecordingDraft(r.content, [{ item_id: "b", text: "Budget approved." }], { addToTyped: true }).filled).toBe(0);
  });

  it("minutes can carry sub-points the agenda never had, and a main point moves with them", () => {
    const m = prefillMinutes({ kind: "committee", clubName: "C", title: "Committee meeting", meetingLine: "", agenda });
    let list = addSubPoint(m.sections, "b", "b1");
    list = addSubPoint(list, "b1", "b2");
    expect(list.map((x) => x.id)).toEqual(["a", "b", "b1", "b2", "c"]);
    expect(minutesNumbers(list)).toEqual(["1", "2", "2.1", "2.2", "3"]);
    const moved = reorderSections(list, "b", "c");
    expect(moved.map((x) => x.id)).toEqual(["a", "c", "b", "b1", "b2"]);
    expect(minutesNumbers(toggleSectionSub(moved, "b1"))).toEqual(["1", "2", "3", "4", "4.1"]);
    expect(toggleSectionSub(moved, "a")).toBe(moved);
  });

  it("marks the filed document as a draft until it is signed", () => {
    expect(minutesDocumentTitle("Minutes of the CSIR AGM", true)).toBe("Minutes of the CSIR AGM (draft)");
    expect(minutesDocumentTitle("Minutes of the CSIR AGM", false)).toBe("Minutes of the CSIR AGM");
  });

  it("opens partly saved minutes without losing sections", () => {
    const m = normaliseMinutes({ heading: "H", sections: [{ id: "a", title: "T", text: "x" }, { title: "no id" }] });
    expect(m.sections).toEqual([{ id: "a", title: "T", text: "x" }]);
    expect(m.closing).toBe("");
  });

  it("emails AGM minutes to members only as a clearly marked draft, without a raw link", () => {
    const mail = draftMinutesEmail({ clubName: "CSIR Squash", heading: "Minutes of the CSIR AGM" });
    expect(mail.subject).toBe("Draft: Minutes of the CSIR AGM");
    expect(mail.body).toContain("Draft – to be approved at the next AGM");
    expect(mail.body).not.toMatch(/https?:/);
    expect(mail.body).not.toMatch(/approved minutes/i);
  });

  it("accepts sound recordings up to the size limit and refuses other files", () => {
    expect(recordingProblem({ size: 5_000_000, type: "audio/mp4", name: "agm.m4a" })).toBeNull();
    expect(recordingProblem({ size: 5_000_000, type: "", name: "agm.MP3" })).toBeNull();
    expect(recordingProblem({ size: 26 * 1024 * 1024, type: "audio/mpeg", name: "long.mp3" })).toMatch(/25 MB/);
    expect(recordingProblem({ size: 1000, type: "application/pdf", name: "notes.pdf" })).not.toBeNull();
    expect(recordingProblem({ size: 0, type: "audio/webm", name: "empty.webm" })).not.toBeNull();
  });

  it("carries agenda sub-points into the minutes with the same numbers", () => {
    const m = prefillMinutes({ kind: "committee", clubName: "C", title: "Committee meeting", meetingLine: "",
      agenda: [{ id: "a", title: "Reports" }, { id: "a1", title: "Treasurer", sub: true }, { id: "a2", title: "Captain", sub: true }, { id: "b", title: "General" }] });
    expect(minutesNumbers(m.sections)).toEqual(["1", "1.1", "1.2", "2"]);
    expect(minutesNumbers(normaliseMinutes(JSON.parse(JSON.stringify(m))).sections)).toEqual(["1", "1.1", "1.2", "2"]);
  });
});
