/**
 * Constitution summary (Club Admin → Rules & Documents).
 *
 * The constitution is uploaded once, under Documents → "Constitution &
 * amendments". The app lists the clauses admins look up most; an admin can
 * correct them. The summary only reports what the constitution says — it never
 * changes club settings such as the financial year end.
 */

export type ConstitutionTopic = "financial_year_end" | "suspension" | "committee_meetings" | "agm" | "voting";

export const CONSTITUTION_TOPICS: Array<{ key: ConstitutionTopic; label: string }> = [
  { key: "financial_year_end", label: "Financial year end" },
  { key: "suspension", label: "Suspension of members" },
  { key: "committee_meetings", label: "Committee meetings" },
  { key: "agm", label: "AGM" },
  { key: "voting", label: "Member voting" },
];

export interface ConstitutionClause {
  id: string;
  topic: ConstitutionTopic;
  /** Clause number as printed, e.g. "7.3"; may be empty. */
  ref: string;
  text: string;
  /** Corrected or added by an admin — kept when the document is read again. */
  edited?: boolean;
}

export interface ConstitutionSummary {
  id: string;
  club_id: string;
  document_id: string;
  status: "pending" | "ready" | "failed";
  clauses: ConstitutionClause[];
  financial_year_end_month: number | null;
  error: string | null;
  extracted_at: string | null;
  confirmed_at: string | null;
}

export const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const monthName = (m: number | null | undefined) => (m && m >= 1 && m <= 12 ? MONTH_NAMES[m - 1] : "");

export const RULE_MAX = 200;

export function clausesForTopic(summary: Pick<ConstitutionSummary, "clauses"> | null | undefined, topic: ConstitutionTopic): ConstitutionClause[] {
  return (summary?.clauses || []).filter((c) => c.topic === topic);
}

/** Newest constitution document that has a finished summary. */
export function currentSummary<D extends { id: string; created_at: string }>(
  documents: D[],
  summaries: ConstitutionSummary[],
): { document: D; summary: ConstitutionSummary } | null {
  const sorted = [...documents].sort((a, b) => b.created_at.localeCompare(a.created_at));
  for (const document of sorted) {
    const summary = summaries.find((s) => s.document_id === document.id && s.status === "ready");
    if (summary) return { document, summary };
  }
  return null;
}

/**
 * Wording for the suspension letter from the ticked clauses:
 * "clause 7.3" / "clauses 7.3 and 7.4" / "clauses 7.3, 7.4 and 9.1".
 * Clauses without a number are left out; never longer than the letter's rule field.
 */
export function ruleFromClauses(clauses: Array<Pick<ConstitutionClause, "ref">>): string {
  const refs: string[] = [];
  for (const c of clauses) {
    const ref = (c.ref || "").replace(/^(clause|section|article|rule|par(agraph)?\.?)\s*/i, "").trim();
    if (ref && !refs.includes(ref)) refs.push(ref);
  }
  const build = (r: string[]) =>
    r.length === 0 ? "" : r.length === 1 ? `clause ${r[0]}` : `clauses ${r.slice(0, -1).join(", ")} and ${r[r.length - 1]}`;
  let use = refs;
  while (use.length > 1 && build(use).length > RULE_MAX) use = use.slice(0, -1);
  return build(use).slice(0, RULE_MAX);
}

/** The constitution's year end differs from the month the club's books use. */
export function yearEndDiffers(constitutionMonth: number | null | undefined, clubMonth: number | null | undefined): boolean {
  return !!constitutionMonth && !!clubMonth && constitutionMonth !== clubMonth;
}
