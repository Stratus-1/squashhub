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

/**
 * Renewal-time category move (mirror of DB `_club_fee_age_moves`, which is the authority):
 * a member moves once their age on the renewal date reaches the source category's
 * "younger than" age, or otherwise the target category's minimum age.
 */
export function feeAgeMoveDue(
  ageAtRenewal: number | null | undefined,
  sourceUnderAge: number | null | undefined,
  targetMinAge: number | null | undefined,
): boolean {
  const trigger = sourceUnderAge ?? targetMinAge ?? null;
  if (trigger == null || ageAtRenewal == null) return false;
  return ageAtRenewal >= trigger;
}

/** Proposals are listed from one month before the renewal date (dates as YYYY-MM-DD). */
export function inRenewalRunWindow(today: string, renewalDate: string): boolean {
  const r = new Date(`${renewalDate}T00:00:00Z`);
  const start = new Date(r);
  start.setUTCMonth(start.getUTCMonth() - 1);
  const t = new Date(`${today}T00:00:00Z`);
  return t >= start && t <= r;
}

export interface FeeCategoryForSuggestion {
  id: string;
  name: string;
  annual_fee?: number | string | null;
  active?: boolean | null;
  qualifying_min_age?: number | null;
  qualifying_under_age?: number | null;
}

const ruleOf = (c: FeeCategoryForSuggestion): FeeAgeRule => ({ minAge: c.qualifying_min_age ?? null, underAge: c.qualifying_under_age ?? null });

/**
 * Fee category to suggest to a new applicant of this age. The club's own age limits decide:
 * a rate whose limit the applicant meets wins, a rate whose limit they miss is never suggested,
 * otherwise the ordinary rate. Only rates an applicant may pick (active, paying) are considered.
 */
export function suggestFeeCategoryForAge(age: number | null | undefined, cats: FeeCategoryForSuggestion[]): string | null {
  if (age == null) return null;
  const pickable = cats.filter(c => c.active !== false && Number(c.annual_fee) > 0
    && String(c.name ?? "").trim().toLowerCase() !== "standard membership");
  if (pickable.length === 0) return null;
  const hasRule = (c: FeeCategoryForSuggestion) => c.qualifying_min_age != null || c.qualifying_under_age != null;

  const qualifying = pickable.find(c => hasRule(c) && feeAgeIssue(age, ruleOf(c)) === null);
  if (qualifying) return qualifying.id;

  // Rates without a saved age limit: go by the usual meaning of the name.
  const open = pickable.filter(c => !hasRule(c));
  const young = open.find(c => /student/i.test(c.name) ? age < 25 : /school|junior|youth|child|scholar/i.test(c.name) && age < DEFAULT_SCHOLAR_UNDER_AGE);
  if (young) return young.id;
  const special = /student|school|junior|youth|child|scholar|pension|senior|retired|oap|spouse|family|visitor/i;
  const normal = open.find(c => /^(normal|standard|adult|full|regular)$/i.test(c.name.trim())) || open.find(c => !special.test(c.name));
  return normal ? normal.id : null;
}

/** Message for an applicant who picked a rate their age does not qualify for; null when fine. */
export function feeCategoryAgeWarning(age: number | null | undefined, cat: FeeCategoryForSuggestion | null | undefined): string | null {
  if (!cat || age == null) return null;
  const rule = ruleOf(cat);
  if (feeAgeIssue(age, rule) === null) return null;
  return `${cat.name} is for members ${feeAgeRuleText(rule)}; your age is ${age}. The club will review this before approving.`;
}
