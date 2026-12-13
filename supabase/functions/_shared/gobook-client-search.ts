// Pure helpers for finding a club member's GoBook client. Shared by the
// gobook-api edge function (auto-match) and the Club Admin link panel.
// GoBook's Client/Search filters only on lastName (prefix), emailAddress or
// membershipNumber, so we derive the search terms ourselves.

const SUFFIXES = new Set(["snr", "jnr", "sr", "jr", "sen", "jun", "senior", "junior", "ii", "iii", "iv"]);
const PARTICLES = new Set(["van", "der", "den", "de", "du", "le", "la", "von", "da", "dos", "del", "janse", "jansen"]);

export function normName(s: unknown): string {
  return String(s ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Name words without Snr/Jnr-style suffixes, hyphens or brackets. */
export function nameWords(name: unknown): string[] {
  return String(name ?? "")
    .replace(/[()[\],.]/g, " ")
    .split(/[\s-]+/)
    .map((w) => w.trim())
    .filter((w) => w.length > 0 && !SUFFIXES.has(w.toLowerCase()));
}

/** Surnames to try in GoBook, most likely first (e.g. "Richard Rilanco - Coetsee Snr" → Coetsee, Rilanco). */
export function surnameTerms(name: unknown): string[] {
  const words = nameWords(name);
  if (words.length < 2) return words.filter((w) => w.length >= 2);
  const rest = words.slice(1);
  const terms: string[] = [];
  const firstParticle = rest.findIndex((w) => PARTICLES.has(w.toLowerCase()));
  if (firstParticle >= 0 && firstParticle < rest.length - 1) terms.push(rest.slice(firstParticle).join(" "));
  terms.push(rest[rest.length - 1]);
  for (let i = rest.length - 2; i >= 0; i--) {
    if (!PARTICLES.has(rest[i].toLowerCase())) terms.push(rest[i]);
  }
  const seen = new Set<string>();
  return terms.filter((t) => {
    const k = t.toLowerCase();
    if (t.length < 2 || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** Court Manager stores the numeric member number; SquashHub may add a club prefix. */
export function goBookMembershipNumber(memberNumber: unknown): string {
  const raw = String(memberNumber ?? "").trim();
  if (/^\d+$/.test(raw)) return raw;
  return raw.match(/^[A-Za-z]+-?(\d+)$/)?.[1] ?? "";
}

export function goBookSearchParameter(term: string): "lastName" | "emailAddress" | "membershipNumber" {
  return term.includes("@") ? "emailAddress" : /^\d+$/.test(term) ? "membershipNumber" : "lastName";
}

/** All GoBook searches to run for a member: unique number, then exact email, then surnames. */
export function goBookSearchTerms(name: unknown, email: unknown, memberNumber?: unknown): string[] {
  const number = goBookMembershipNumber(memberNumber);
  const e = String(email ?? "").trim();
  return [...(number ? [number] : []), ...(e.includes("@") ? [e] : []), ...surnameTerms(name)];
}

const sameFirst = (a: string, b: string) =>
  !!a && !!b && (a === b || (Math.min(a.length, b.length) >= 4 && Math.abs(a.length - b.length) <= 2 && (a.startsWith(b) || b.startsWith(a))));

/**
 * Same first name, allowing short forms (Steve/Steven, Danie/Daniel) and
 * GoBook records captured surname-first ("Marais Melinda").
 */
export function firstNameMatches(memberName: unknown, clientFirstName: unknown, clientLastName?: unknown): boolean {
  const a = normName(nameWords(memberName)[0]);
  const b = normName(clientFirstName).split(" ")[0] ?? "";
  if (sameFirst(a, b)) return true;
  if (clientLastName === undefined) return false;
  const lastWords = normName(clientLastName).split(" ").filter(Boolean);
  const memberSurnames = surnameTerms(memberName).map((t) => normName(t));
  return lastWords.length === 1 && sameFirst(a, lastWords[0]) && memberSurnames.includes(normName(clientFirstName));
}

/**
 * True when the member and the GoBook client share at least one real name word
 * (either order, particles such as "van" ignored). A member number alone never
 * proves identity: SquashHub-allocated numbers can equal another person's
 * Court Manager number.
 */
export function sharesNameWord(memberName: unknown, clientFirstName: unknown, clientLastName?: unknown): boolean {
  const words = (v: unknown) =>
    nameWords(v).map((w) => normName(w)).filter((w) => w.length >= 3 && !PARTICLES.has(w));
  const client = new Set(words(`${clientFirstName ?? ""} ${clientLastName ?? ""}`));
  return words(memberName).some((w) => client.has(w));
}

export type GoBookCandidate = {
  clientId: number;
  firstName: string;
  lastName: string;
  isActive?: boolean;
  emailMatch: boolean;
  membershipMatch?: boolean;
};

/** Order candidates: member number, same email + first name, then other name evidence. */
export function rankCandidates(memberName: unknown, list: GoBookCandidate[]): Array<GoBookCandidate & { firstNameMatch: boolean }> {
  const byId = new Map<number, GoBookCandidate>();
  for (const c of list) {
    const prev = byId.get(c.clientId);
    byId.set(c.clientId, prev
      ? { ...prev, emailMatch: prev.emailMatch || c.emailMatch, membershipMatch: prev.membershipMatch || c.membershipMatch }
      : c);
  }
  const score = (c: GoBookCandidate & { firstNameMatch: boolean }) =>
    (c.membershipMatch ? 4 : 0) + (c.emailMatch ? 2 : 0) + (c.firstNameMatch ? 1 : 0) + (c.isActive === false ? -4 : 0);
  return [...byId.values()]
    .map((c) => ({ ...c, firstNameMatch: firstNameMatches(memberName, c.firstName, c.lastName) }))
    .sort((x, y) => score(y) - score(x) || x.clientId - y.clientId);
}

/** The single safe automatic link, or null when a person must choose. A number match counts only with a shared name word. */
export function confidentMatch(memberName: unknown, list: GoBookCandidate[]): GoBookCandidate | null {
  const ranked = rankCandidates(memberName, list).filter((c) => c.isActive !== false);
  const membership = ranked.filter((c) => c.membershipMatch && sharesNameWord(memberName, c.firstName, c.lastName));
  if (membership.length === 1) return membership[0];
  if (membership.length > 1) return null;
  const emailAndName = ranked.filter((c) => c.emailMatch && c.firstNameMatch);
  if (emailAndName.length === 1) return emailAndName[0];
  if (emailAndName.length > 1) return null;
  const fullName = normName(nameWords(memberName).join(" "));
  const exact = ranked.filter((c) => normName(`${c.firstName} ${c.lastName}`) === fullName);
  return exact.length === 1 ? exact[0] : null;
}
