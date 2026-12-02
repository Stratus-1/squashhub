import { describe, expect, it } from "vitest";
import { clausesForTopic, currentSummary, ruleFromClauses, yearEndDiffers, RULE_MAX, type ConstitutionSummary } from "./constitution-summary";

const summary = (over: Partial<ConstitutionSummary>): ConstitutionSummary => ({
  id: "s", club_id: "c", document_id: "d1", status: "ready", clauses: [], financial_year_end_month: null,
  error: null, extracted_at: null, confirmed_at: null, ...over,
});

describe("constitution summary", () => {
  it("builds the letter's rule from the ticked clauses", () => {
    expect(ruleFromClauses([])).toBe("");
    expect(ruleFromClauses([{ ref: "7.3" }])).toBe("clause 7.3");
    expect(ruleFromClauses([{ ref: "7.3" }, { ref: "Clause 7.4" }])).toBe("clauses 7.3 and 7.4");
    expect(ruleFromClauses([{ ref: "7.3" }, { ref: "7.4" }, { ref: "9.1" }])).toBe("clauses 7.3, 7.4 and 9.1");
  });

  it("leaves out unnumbered and repeated clauses and stays within the rule field", () => {
    expect(ruleFromClauses([{ ref: "" }, { ref: "7.3" }, { ref: "7.3" }])).toBe("clause 7.3");
    const many = Array.from({ length: 80 }, (_, i) => ({ ref: `12.${i}` }));
    expect(ruleFromClauses(many).length).toBeLessThanOrEqual(RULE_MAX);
  });

  it("lists only the clauses of the asked topic", () => {
    const s = summary({ clauses: [
      { id: "1", topic: "suspension", ref: "7.3", text: "A" },
      { id: "2", topic: "agm", ref: "9", text: "B" },
    ] });
    expect(clausesForTopic(s, "suspension").map((c) => c.id)).toEqual(["1"]);
    expect(clausesForTopic(null, "suspension")).toEqual([]);
  });

  it("uses the newest constitution that has a finished summary", () => {
    const docs = [{ id: "old", created_at: "2025-01-01" }, { id: "new", created_at: "2026-06-01" }, { id: "newest", created_at: "2026-12-01" }];
    const sums = [summary({ id: "a", document_id: "old" }), summary({ id: "b", document_id: "new" }), summary({ id: "c", document_id: "newest", status: "failed" })];
    expect(currentSummary(docs, sums)?.summary.id).toBe("b");
    expect(currentSummary(docs, [])).toBeNull();
  });

  it("flags a year end that differs from the club's books without assuming one", () => {
    expect(yearEndDiffers(2, 12)).toBe(true);
    expect(yearEndDiffers(12, 12)).toBe(false);
    expect(yearEndDiffers(null, 12)).toBe(false);
  });
});
