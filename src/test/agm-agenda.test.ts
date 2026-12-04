import { describe, expect, it } from "vitest";
import { agendaEmailHtml, cleanAgenda, moveAgendaItem, splitAgendaDocuments, standardAgenda } from "@/lib/agm/agenda";

describe("AGM agenda", () => {
  it("starts with the standard order of business the owner described", () => {
    const titles = standardAgenda(() => "x").map((i) => i.title);
    const at = (needle: string) => titles.findIndex((t) => t.toLowerCase().includes(needle));
    expect(at("duly constituted")).toBeGreaterThanOrEqual(0);
    expect(at("duly constituted")).toBeLessThan(at("minutes of the previous"));
    expect(at("minutes of the previous")).toBeLessThan(at("chairperson"));
    expect(at("chairperson")).toBeLessThan(at("treasurer"));
    expect(at("treasurer")).toBeLessThan(at("next meeting"));
  });

  it("lets the admin add, edit, remove and reorder points; blank points are never sent", () => {
    const items = [{ id: "a", title: " Welcome " }, { id: "b", title: "  " }, { id: "c", title: "Own point", note: " Secretary " }];
    expect(cleanAgenda(items)).toEqual([{ id: "a", title: "Welcome" }, { id: "c", title: "Own point", note: "Secretary" }]);
    expect(moveAgendaItem(items, 2, -1).map((i) => i.id)).toEqual(["a", "c", "b"]);
    expect(moveAgendaItem(items, 0, -1)).toBe(items);
  });

  it("keeps a report with its agenda point and returns it to the general documents when the point is removed", () => {
    const docs = [{ name: "Treasurer.pdf", path: "p1", item: "t" }, { name: "Minutes.pdf", path: "p2" }];
    expect(splitAgendaDocuments([{ id: "t", title: "Treasurer's report" }], docs)).toEqual({ byItem: { t: [docs[0]] }, other: [docs[1]] });
    expect(splitAgendaDocuments([], docs).other).toEqual(docs);
  });

  it("numbers the agenda in the invitation email and escapes what the admin typed", () => {
    const html = agendaEmailHtml([{ id: "a", title: "Welcome <all>" }, { id: "b", title: "General", note: "Any other business" }]);
    expect(html).toBe("<p><strong>Agenda</strong></p><ol><li>Welcome &lt;all&gt;</li><li>General <em>(Any other business)</em></li></ol>");
    expect(agendaEmailHtml([])).toBe("");
  });
});
