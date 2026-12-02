// Wording of the letter a member gets when a committee member suspends them.
// Mirrored in supabase/functions/_shared/member-suspension-notice.ts.
export const SUSPENSION_NOTICE_MAX = 3000;

export const DEFAULT_SUSPENSION_NOTICE =
  "During the suspension you can still sign in to the club app to view your account and pay what is outstanding. " +
  "You cannot book courts or use the other club features, and your door access has been switched off.\n\n" +
  "Please contact the club committee to discuss the matter and the reinstatement of your membership.";

/** This send's wording wins, then the club's saved default, then the standard wording. */
export function resolveSuspensionNotice(custom?: string | null, clubDefault?: string | null): string {
  const pick = [custom, clubDefault].map((s) => (typeof s === "string" ? s.trim() : "")).find(Boolean);
  return (pick || DEFAULT_SUSPENSION_NOTICE).slice(0, SUSPENSION_NOTICE_MAX);
}

/** Opening sentence of the letter, as the member reads it. */
export function suspensionNoticeOpening(o: { clubName: string; rule?: string | null; untilText?: string | null }): string {
  const rule = o.rule?.trim();
  const base = rule
    ? `In accordance with ${rule} of the ${o.clubName} constitution and club rules, your membership is hereby temporarily suspended`
    : `In accordance with the ${o.clubName} constitution and club rules, your membership is hereby temporarily suspended`;
  return o.untilText
    ? `${base} with immediate effect, until ${o.untilText}. Your membership will be reinstated automatically on that date.`
    : `${base} with immediate effect.`;
}
