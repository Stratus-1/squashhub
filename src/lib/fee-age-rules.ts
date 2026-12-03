/**
 * Qualifying age for membership fee categories (pensioner / scholar rates).
 * Pure rules; the member list itself comes from the `club_fee_age_check` RPC.
 */
export const DEFAULT_PENSIONER_MIN_AGE = 60;
export const DEFAULT_SCHOLAR_UNDER_AGE = 19;

export interface FeeAgeRule {
  /** Member must be at least this age. */
  minAge: number | null;
  /** Member must be younger than this age. */
  underAge: number | null;
}

/** Suggested rule for a new fee category, from its name. */
export function suggestFeeAgeRule(name: string): FeeAgeRule {
  const n = String(name || "");
  let minAge: number | null = null;
  let underAge: number | null = null;
  if (/pension|senior/i.test(n)) {
    const m = n.match(/(\d{2})\s*\+/);
    minAge = m ? Number(m[1]) : DEFAULT_PENSIONER_MIN_AGE;
  }
  const u = n.match(/(?:under|<)\s*(\d{2})/i);
  if (u) underAge = Number(u[1]);
  else if (/scholar/i.test(n) && !/student/i.test(n)) underAge = DEFAULT_SCHOLAR_UNDER_AGE;
  return { minAge, underAge };
}

export type FeeAgeIssue = "too_young" | "too_old" | "unknown_age" | null;

/** What is wrong (if anything) with a member of this age on a fee category with this rule. */
export function feeAgeIssue(age: number | null | undefined, rule: FeeAgeRule): FeeAgeIssue {
  if (rule.minAge == null && rule.underAge == null) return null;
  if (age == null) return "unknown_age";
  if (rule.minAge != null && age < rule.minAge) return "too_young";
  if (rule.underAge != null && age >= rule.underAge) return "too_old";
  return null;
}

export function feeAgeRuleText(rule: FeeAgeRule): string {
  const parts: string[] = [];
  if (rule.minAge != null) parts.push(`${rule.minAge} or older`);
  if (rule.underAge != null) parts.push(`younger than ${rule.underAge}`);
  return parts.join(" and ");
}
