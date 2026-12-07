import { describe, expect, it } from "vitest";
import { agendaEmailHtml, agendaNumbers, cleanAgenda, moveAgendaItem, reorderAgenda, splitAgendaDocuments, standardAgenda, toggleAgendaSub } from "@/lib/agm/agenda";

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

  describe("dragging and sub-points", () => {
    const ids = (list: { id: string }[]) => list.map((i) => i.id).join(" ");
    const flat = ["a", "b", "c", "d", "e", "f", "g"].map((id) => ({ id, title: id.toUpperCase() }));
    // 1 A, 2 B (2.1 B1, 2.2 B2), 3 C (3.1 C1), 4 D
    const tree = [{ id: "a", title: "A" }, { id: "b", title: "B" }, { id: "b1", title: "B1", sub: true }, { id: "b2", title: "B2", sub: true },
      { id: "c", title: "C" }, { id: "c1", title: "C1", sub: true }, { id: "d", title: "D" }];

    it("drags a newly added last point to position six", () => {
      expect(ids(reorderAgenda(flat, "g", "f"))).toBe("a b c d e g f");
      expect(ids(reorderAgenda(flat, "b", "e"))).toBe("a c d e b f g");
      expect(reorderAgenda(flat, "c", "c")).toBe(flat);
    });

    it("numbers sub-points under their main point", () => {
      expect(agendaNumbers(tree)).toEqual(["1", "2", "2.1", "2.2", "3", "3.1", "4"]);
    });

    it("moves a main point together with its sub-points and never splits another heading", () => {
      expect(ids(reorderAgenda(tree, "b", "c1"))).toBe("a c c1 b b1 b2 d");
      expect(ids(reorderAgenda(tree, "c", "a"))).toBe("c c1 a b b1 b2 d");
      expect(ids(moveAgendaItem(tree, 1, 1))).toBe("a c c1 b b1 b2 d");
      expect(ids(moveAgendaItem(tree, 4, -1))).toBe("a c c1 b b1 b2 d");
    });

    it("drags a sub-point under another heading", () => {
      const moved = reorderAgenda(tree, "b1", "c");
      expect(ids(moved)).toBe("a b b2 c b1 c1 d");
      expect(agendaNumbers(moved)).toEqual(["1", "2", "2.1", "3", "3.1", "3.2", "4"]);
      expect(ids(reorderAgenda(tree, "c1", "a"))).toBe("a c1 b b1 b2 c d");
      expect(ids(reorderAgenda(tree, "b2", "b1"))).toBe("a b b2 b1 c c1 d");
    });

    it("turns a point into a sub-point and back, but the first point stays a main point", () => {
      expect(toggleAgendaSub(tree, "a")).toBe(tree);
      expect(agendaNumbers(toggleAgendaSub(tree, "d"))).toEqual(["1", "2", "2.1", "2.2", "3", "3.1", "3.2"]);
      expect(agendaNumbers(toggleAgendaSub(tree, "b1"))).toEqual(["1", "2", "3", "3.1", "4", "4.1", "5"]);
      expect(cleanAgenda([{ id: "x", title: "X", sub: true }, { id: "y", title: "Y", sub: true }])).toEqual([{ id: "x", title: "X" }, { id: "y", title: "Y", sub: true }]);
    });

    it("lists sub-points under their main point in the invitation email", () => {
      expect(agendaEmailHtml(tree.slice(0, 4))).toBe("<p><strong>Agenda</strong></p><ol><li>A</li><li>B<ol><li>B1</li><li>B2</li></ol></li></ol>");
    });
  });
});
