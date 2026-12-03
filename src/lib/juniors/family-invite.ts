/** Family-link form checks (the database RPC `junior_family_invite_register` is the authority). */
export type ChildDraft = { name: string; gender: "male" | "female" | ""; dob: string; clubId: string };
export type FamilyDetails = { parentName: string; parentPhone: string; parentEmail: string; address: string; consent: boolean };

const fullName = (s: string) => { const t = s.trim().replace(/\s+/g, " "); return t.length >= 4 && t.includes(" "); };

/** True while the player is under 18 on `today`, so a parent's consent is required. */
export function isMinor(dob: string, today = new Date()): boolean {
  const d = new Date(`${dob}T00:00:00`);
  if (!dob || Number.isNaN(d.getTime())) return true;
  const eighteenth = new Date(d.getFullYear() + 18, d.getMonth(), d.getDate());
  return today < eighteenth;
}

/** First thing still missing for this child, or null when the child's part is complete. */
export function childProblem(c: ChildDraft): string | null {
  if (!c.clubId) return "Choose the club or school.";
  if (!fullName(c.name)) return "Enter the player's first name and surname.";
  if (c.gender !== "male" && c.gender !== "female") return "Choose boy or girl.";
  if (!c.dob) return "Enter the date of birth.";
  return null;
}

/** First thing still missing in the parent's part; consent is required for every player under 18. */
export function familyProblem(f: FamilyDetails, dob: string, today = new Date()): string | null {
  if (!fullName(f.parentName)) return "Enter the parent or guardian's first name and surname above.";
  if (f.parentPhone.replace(/\D/g, "").length < 9) return "Enter a cell number above.";
  if (f.parentEmail.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.parentEmail.trim())) return "Check the email address above.";
  if (f.address.trim().length < 5) return "Enter the home address above.";
  if (isMinor(dob, today) && !f.consent) return "Tick the consent box above.";
  return null;
}

export const familyInvitePath = (token: string) => `/junior-family/${token}`;

export type ChildLoginState = "none" | "parent" | "own_pending" | "own";
export type FamilyLoginView = { loginLinked: boolean; loginMine: boolean; children: { status: string; loginState: ChildLoginState }[] };

/**
 * What the login part of the family page offers: nothing until a player is registered (consent first),
 * then sign in, then an explicit "add to my login", then managing each player's login.
 */
export function familyLoginStep(v: FamilyLoginView, signedIn: boolean): "hidden" | "sign_in" | "other_login" | "add" | "manage" {
  if (!v.children.some((c) => c.status === "registered")) return "hidden";
  if (!signedIn) return "sign_in";
  if (v.loginMine) return "manage";
  return v.loginLinked ? "other_login" : "add";
}

/** A player's own login needs the player's own email, never the parent's. */
export function ownEmailProblem(email: string, parentEmail: string | null | undefined): string | null {
  const e = email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return "Enter the player's own email address.";
  if (parentEmail && e === parentEmail.trim().toLowerCase()) return "Enter the player's own email address, not yours.";
  return null;
}
