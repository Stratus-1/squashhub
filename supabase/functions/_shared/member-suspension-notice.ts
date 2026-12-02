// Mirror of src/lib/member-suspension-notice.ts (wording of the manual suspension letter).
export const SUSPENSION_NOTICE_MAX = 3000

export const DEFAULT_SUSPENSION_NOTICE =
  'During the suspension you can still sign in to the club app to view your account and pay what is outstanding. ' +
  'You cannot book courts or use the other club features, and your door access has been switched off.\n\n' +
  'Please contact the club committee to discuss the matter and the reinstatement of your membership.'

/** This send's wording wins, then the club's saved default, then the standard wording. */
export function resolveSuspensionNotice(custom?: string | null, clubDefault?: string | null): string {
  const pick = [custom, clubDefault].map((s) => (typeof s === 'string' ? s.trim() : '')).find(Boolean)
  return (pick || DEFAULT_SUSPENSION_NOTICE).slice(0, SUSPENSION_NOTICE_MAX)
}
