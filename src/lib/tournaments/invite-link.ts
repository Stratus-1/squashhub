import { tierFeeCents, tierSummary, type FeeTiers } from "./entry-fee";
/**
 * Canonical tournament invitation links.
 *
 * One URL shape is used by every channel (in-app notification, email and —
 * once it ships — WhatsApp): https://<club>.squashhub.co.za/i/<token>
 *
 * The token is a 256-bit random string minted by the database
 * (`ensure_tournament_invite_tokens`). It never contains member ids or any
 * other identifying information.
 */

export const INVITE_PATH_PREFIX = "/i";
const ROOT_HOST = "squashhub.co.za";

export function inviteePath(token: string): string {
  return `${INVITE_PATH_PREFIX}/${encodeURIComponent(token)}`;
}

/** Absolute, tenant-aware invitation URL — the same link for email/app/WhatsApp. */
export function buildInviteUrl(token: string, subdomain?: string | null): string {
  const path = inviteePath(token);
  if (subdomain) return `https://${subdomain}.${ROOT_HOST}${path}`;
  if (typeof window !== "undefined" && window.location?.origin) return `${window.location.origin}${path}`;
  return `https://${ROOT_HOST}${path}`;
}

/**
 * A long random token looks like spam in a WhatsApp message, so invitations
 * are shared as a short code (`/i/ab3k9xq2mt`) that the landing page swaps for
 * the real token. Anything at least 32 characters long IS the real token.
 */
export function isShortInviteCode(value: string | null | undefined): boolean {
  const v = (value || "").trim();
  return v.length > 0 && v.length < 32;
}

/**
 * Android messaging apps can include sentence punctuation in a tapped URL.
 * Short invitation codes use a closed lowercase alphanumeric alphabet, so
 * removing only trailing punctuation is safe and preserves every real code.
 */
export function normalizeShortInviteCode(value: string | null | undefined): string {
  return (value || "").trim().toLowerCase().replace(/[^a-z0-9]+$/, "");
}

export type InviteDivision = {
  group_number: number;
  label: string;
  gender?: string | null;
  format?: string | null;
  match_type?: string | null;
  /** This event's entry fee (null = use the tournament's flat fee). */
  fee_cents?: number | null;
};

export type InvitePayload = {
  found: boolean;
  /** Authoritative DB fee status (not_required/due/pending/paid/waived/on_account). */
  fee_status?: string | null;
  /** 'account' = entry fee allocated to the member's club account. */
  fee_settled_via?: string | null;
  champ_id?: string;
  tournament_name?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  registration_closes_at?: string | null;
  entry_fee_cents?: number | null;
  /** 'tiered' = package price by number of categories (entry_fee_tiers, cents). */
  entry_fee_basis?: string | null;
  entry_fee_tiers?: Record<string, number> | null;
  payment_required?: boolean | null;
  division_label?: string | null;
  /** Divisions this invitee may enter — a player may pick more than one. */
  divisions?: InviteDivision[] | null;
  /** Divisions already chosen by this invitee. */
  selected_divisions?: number[] | null;
  /** Organiser-managed entries keep their categories read-only on the public link. */
  admin_entered?: boolean;
  /** 'time_capped_points' = Bells: all leagues run at once, so only one entry. */
  scoring_mode?: string | null;

  /** 'club' = courts booked by the club, 'self' = players arrange their own games. */
  scheduling_mode?: string | null;
  invitee_name?: string | null;
  club_name?: string | null;
  status?: string | null;
  confirmed_at?: string | null;
  declined_at?: string | null;
  revoked?: boolean;
  registration_closed?: boolean;
  tournament_status?: string | null;
  is_invitee?: boolean;
  requires_login?: boolean;
  /** True when the token can be answered without signing in. */
  can_respond_public?: boolean;
  /** What lightweight detail the visitor must supply to prove the link is theirs. */
  verification_kind?: "none" | "phone_last4" | "surname" | null;
  /** Set by the organiser-only preview payload — nothing may be mutated. */
  test?: boolean;
  /** False when the invited membership has never been claimed by an account. */
  member_has_account?: boolean;

  /** Organiser setting: may a player pull out of this tournament themselves? */
  withdrawals_allowed?: boolean | null;
  /** How many days before the first day withdrawals close (0 = up to the start). */
  withdrawal_cutoff_days?: number | null;
  /** Last moment a player may withdraw themselves. */
  withdrawal_deadline?: string | null;
};

export type WithdrawalInfo = {
  /** True when a withdraw control may be shown and used. */
  open: boolean;
  /** Last date a player may pull out, when the tournament has a start date. */
  deadline: Date | null;
  /** Plain-language reason a player can no longer pull out themselves. */
  closedReason: string | null;
};

/**
 * Whether a player may still pull out of a tournament on their own.
 *
 * The organiser decides both things: whether self-withdrawal is allowed at all
 * and how many days before the first day it closes. An entry fee already paid
 * is never refunded by withdrawing — that stays with the club.
 */
export function withdrawalInfo(payload: InvitePayload | null | undefined, now: Date = new Date()): WithdrawalInfo {
  const allowed = payload?.withdrawals_allowed !== false;
  const raw = payload?.withdrawal_deadline;
  const parsed = raw ? new Date(raw) : null;
  const deadline = parsed && !Number.isNaN(parsed.getTime()) ? parsed : null;
  if (!allowed) {
    return { open: false, deadline, closedReason: "The organiser has not allowed players to pull out on their own." };
  }
  if (deadline && now.getTime() > deadline.getTime()) {
    return {
      open: false,
      deadline,
      closedReason: `Withdrawals closed on ${deadline.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}.`,
    };
  }
  return { open: true, deadline, closedReason: null };
}

/** Normalised division list from an invite payload. */
export function inviteDivisions(payload: InvitePayload | null | undefined): InviteDivision[] {
  const raw = Array.isArray(payload?.divisions) ? payload!.divisions! : [];
  return raw
    .map((d) => ({
      group_number: Number((d as any)?.group_number),
      label: String((d as any)?.label || "").trim() || `League ${(d as any)?.group_number}`,
      gender: (d as any)?.gender ?? null,
      format: (d as any)?.format ?? null,
      match_type: (d as any)?.match_type ?? null,
      fee_cents: (d as any)?.fee_cents == null ? null : Math.max(0, Number((d as any).fee_cents) || 0),
    }))
    .filter((d) => Number.isFinite(d.group_number) && d.group_number > 0);
}

/** The invitee must pick when the tournament runs more than one division. */
export function requiresDivisionChoice(payload: InvitePayload | null | undefined): boolean {
  return inviteDivisions(payload).length > 1;
}

/**
 * Bells (time-capped) tournaments play every league simultaneously until the
 * bell, so a player can only ever be entered in ONE league.
 */
export function allowsMultipleDivisions(payload: InvitePayload | null | undefined): boolean {
  return payload?.scoring_mode !== "time_capped_points";
}



/**
 * What to pre-tick: whatever the invitee already chose, otherwise the single
 * division when there is only one to enter.
 */
export function defaultDivisionSelection(payload: InvitePayload | null | undefined): number[] {
  const divisions = inviteDivisions(payload);
  const chosen = (payload?.selected_divisions || [])
    .map((n) => Number(n))
    .filter((n) => divisions.some((d) => d.group_number === n));
  if (chosen.length > 0) return allowsMultipleDivisions(payload) ? chosen : [chosen[0]];
  return divisions.length === 1 ? [divisions[0].group_number] : [];
}

/** Existing self-service entrants may add eligible categories; never remove or repeat one. */
export function additionalInviteDivisions(payload: InvitePayload | null | undefined): InviteDivision[] {
  if (!payload?.confirmed_at || payload.registration_closed || payload.admin_entered || !allowsMultipleDivisions(payload)) return [];
  const selected = new Set(defaultDivisionSelection(payload));
  return inviteDivisions(payload).filter((d) => !selected.has(d.group_number));
}

/** The public save is additive: existing choices stay, and only currently offered additions are accepted. */
export function mergedInviteDivisionSelection(
  payload: InvitePayload | null | undefined,
  additions: number[],
): number[] {
  const offered = new Set(additionalInviteDivisions(payload).map((d) => d.group_number));
  return [...new Set([
    ...defaultDivisionSelection(payload),
    ...additions.map(Number).filter((n) => offered.has(n)),
  ])].sort((a, b) => a - b);
}



export type InviteState =
  | "not_found"
  | "revoked"
  | "declined"
  | "registered"
  | "payment_pending"
  | "closed"
  | "needs_login"
  | "needs_signup"
  | "actionable";


const PAID_STATUSES = new Set(["paid", "waived", "registered", "active"]);
const PENDING_PAYMENT_STATUSES = new Set(["pending_payment", "pending_eft", "payment_pending"]);

/** Display policy only; fee amounts and entry writers retain their own authority. */
export function invitePaymentBeforeEntry(paymentRequired: boolean | null | undefined, timing: string | null | undefined): boolean {
  return paymentRequired !== false && timing !== "after_acceptance";
}

/**
 * A card payment that arrived before the invitee chose a category is recorded
 * on the invitation (fee paid) without entering them. They must still choose a
 * category and accept — never show "You're entered" or ask them to pay again.
 */
export function paidAwaitingCategory(payload: InvitePayload | null | undefined): boolean {
  if (!payload || !payload.found || payload.revoked || payload.declined_at) return false;
  const status = String(payload.status || "").toLowerCase();
  if (PAID_STATUSES.has(status) || status === "cancelled") return false;
  if (payload.confirmed_at || (payload as { admin_entered?: boolean }).admin_entered) return false;
  if ((payload.selected_divisions?.length ?? 0) > 0) return false;
  return String(payload.fee_status || "").toLowerCase() === "paid";
}

/** Single source of truth for what the landing page should offer the visitor. */
export function inviteState(payload: InvitePayload | null | undefined): InviteState {
  if (!payload || !payload.found) return "not_found";
  if (payload.revoked) return "revoked";

  const status = String(payload.status || "").toLowerCase();
  if (status === "cancelled" || payload.declined_at) return "declined";
  if (PAID_STATUSES.has(status)) return "registered";
  if (paidAwaitingCategory(payload)) return "actionable";
  // Settled through another route (member account, waiver, card) — never offer payment again.
  const fee = String(payload.fee_status || "").toLowerCase();
  if (payload.fee_settled_via === "account" || fee === "on_account" || fee === "paid" || fee === "waived") return "registered";
  // Accepted but not yet paid — always route to payment, even after close.
  if (payload.confirmed_at && PENDING_PAYMENT_STATUSES.has(status)) return "payment_pending";
  // Organiser-entered (already confirmed) with the fee still due — the entry
  // stands, so closing entries must never hide the payment options.
  if (payload.confirmed_at && fee === "due") return "payment_pending";
  if (payload.registration_closed) return "closed";
  // A recipient-specific token is proof of invitation. Anyone holding it may
  // respond without a SquashHub login; a forwarded link is stopped by the
  // token-bound verification step below, not by a login wall.
  if (payload.can_respond_public) return "actionable";
  if (!payload.is_invitee) {
    // Legacy payloads (pre public-response RPC) still fall back to login.
    return payload.member_has_account === false ? "needs_signup" : "needs_login";
  }
  return "actionable";

}

/**
 * Lightweight recipient check required before a public (not signed-in)
 * visitor may accept or decline. Signed-in invitees are already proven.
 */
export function inviteVerificationKind(
  payload: InvitePayload | null | undefined,
): "none" | "phone_last4" | "surname" {
  if (!payload || payload.is_invitee) return "none";
  const kind = payload.verification_kind;
  return kind === "phone_last4" || kind === "surname" ? kind : "none";
}

export function inviteVerificationLabel(kind: "none" | "phone_last4" | "surname"): string {
  if (kind === "phone_last4") return "Last 4 digits of your cellphone number";
  if (kind === "surname") return "Your surname";
  return "";
}

/** Client-side sanity check so obvious typos never hit the server. */
export function isInviteVerificationComplete(
  kind: "none" | "phone_last4" | "surname",
  value: string,
): boolean {
  if (kind === "none") return true;
  const v = (value || "").trim();
  if (kind === "phone_last4") return v.replace(/\D/g, "").length >= 4;
  return v.length >= 2;
}

/** Organiser test-invite landing page — always non-mutating. */
export function inviteTestPath(champId: string): string {
  return `${INVITE_PATH_PREFIX}/test/${encodeURIComponent(champId)}`;
}

export function buildInviteTestUrl(champId: string, subdomain?: string | null): string {
  const path = inviteTestPath(champId);
  if (subdomain) return `https://${subdomain}.${ROOT_HOST}${path}`;
  if (typeof window !== "undefined" && window.location?.origin) return `${window.location.origin}${path}`;
  return `https://${ROOT_HOST}${path}`;
}

export function inviteFeeCents(payload: InvitePayload | null | undefined): number {
  if (!payload?.payment_required) return 0;
  return Math.max(0, Number(payload.entry_fee_cents || 0));
}

/** Package prices when the organiser chose "Package price by number of categories". */
export function inviteFeeTiers(payload: InvitePayload | null | undefined): FeeTiers | null {
  if (payload?.entry_fee_basis !== "tiered" || !payload.entry_fee_tiers) return null;
  return tierFeeCents(payload.entry_fee_tiers, 1) == null ? null : payload.entry_fee_tiers;
}

/**
 * Total entry fee for the divisions the invitee has ticked. Events may be
 * priced differently (division fee_cents); otherwise the flat fee applies per
 * event. Mirrors the server's champ_reg_own_due_cents (partner-covered doubles
 * events are excluded server-side — the invitee always pays for what they tick).
 */
export function inviteTotalFeeCents(payload: InvitePayload | null | undefined, chosen: number[]): number {
  const flat = inviteFeeCents(payload);
  if (!payload?.payment_required) return 0;
  const divs = inviteDivisions(payload);
  if (!divs.length) return flat;
  const tiered = inviteFeeTiers(payload);
  // Nothing ticked yet: show the price of a single category (the cheapest),
  // never the price of entering everything.
  if (!chosen.length) {
    if (tiered) return tierFeeCents(tiered, 1) ?? flat;
    if (!divs.some((d) => d.fee_cents != null)) return flat;
    return Math.min(...divs.map((d) => Math.max(0, Number(d.fee_cents ?? flat))));
  }
  const picks = chosen;
  if (tiered) return tierFeeCents(tiered, picks.length) ?? flat;
  if (!divs.some((d) => d.fee_cents != null)) return flat * picks.length;
  return picks.reduce((sum, g) => {
    const d = divs.find((x) => x.group_number === g);
    return sum + Math.max(0, Number(d?.fee_cents ?? flat));
  }, 0);
}

/**
 * Main invitation button. Doubles partners are chosen on the next screen, so a
 * doubles entry says so instead of "Accept & pay".
 */
export function inviteAcceptLabel(opts: { feeCents: number; prepaid: boolean; doubles: boolean; paymentBeforeEntry?: boolean }): string {
  const pays = opts.feeCents > 0 && !opts.prepaid && opts.paymentBeforeEntry !== false;
  if (opts.doubles) return pays ? "Select partner & proceed to payment" : "Select your partner";
  return pays ? "Accept & pay" : "Accept";
}

/**
 * Why the main invitation button is still disabled (null = ready): a category
 * must be ticked and the identity check typed before continuing.
 */
export function inviteAcceptBlocker(opts: {
  mustChooseDivision: boolean;
  chosenCount: number;
  verifyReady: boolean;
  verifyLabel: string;
}): string | null {
  const needCategory = opts.mustChooseDivision && opts.chosenCount === 0;
  const needVerify = !opts.verifyReady;
  if (needCategory && needVerify) return `Tick a category and type ${opts.verifyLabel.toLowerCase()} to continue.`;
  if (needCategory) return "Tick a category to continue.";
  if (needVerify) return `Type ${opts.verifyLabel.toLowerCase()} to continue.`;
  return null;
}

/** Where to send the visitor after a successful accept. */
export function afterAcceptPath(champId: string, responseStatus: string | null | undefined): string {
  const status = String(responseStatus || "").toLowerCase();
  if (PENDING_PAYMENT_STATUSES.has(status)) return `/club-champs/${champId}?pay=1`;
  return `/club-champs/${champId}`;
}

/** Login round-trip that preserves the invitation context. */
export function inviteLoginPath(token: string): string {
  return `/auth?redirectTo=${encodeURIComponent(inviteePath(token))}`;
}

/** Sign-up / claim-membership round-trip that preserves the invitation context. */
export function inviteSignupPath(token: string): string {
  return `/auth?intent=claim&redirectTo=${encodeURIComponent(inviteePath(token))}`;
}

/**
 * Price line at the top of an invitation: the tournament's prices, never what a
 * particular player still owes. Package pricing lists every tier
 * ("1 category R210 · 2 or more R310"); otherwise the price of the ticked categories.
 */
export function inviteFeePriceLabel(priceCents: number, tiers: FeeTiers | null | undefined): string {
  const rand = (c: number) => `R${(c / 100).toFixed(2)}`;
  if (tiers && tierFeeCents(tiers, 1) != null) return `Entry fee: ${tierSummary(tiers, rand)}`;
  const price = Math.max(0, Math.round(priceCents || 0));
  return price > 0 ? `${rand(price)} entry fee` : "No entry fee";
}

/**
 * Separate "still to pay" line, shown only once the entry exists. The amount is
 * the server's `invite_payment_options.amount_cents` — the same amount the
 * payment step charges, after partner cover and payments already made.
 * Returns null when there is nothing to show (no entry yet, free, or still loading).
 */
export function inviteOwedLabel(opts: {
  entered: boolean;
  freeTournament: boolean;
  owedCents: number | null | undefined;
  settled?: boolean;
  ownPriceCents?: number;
}): string | null {
  const rand = (c: number) => `R${(c / 100).toFixed(2)}`;
  if (!opts.entered || opts.freeTournament) return null;
  if (opts.settled) return "Your entry fee is paid";
  if (opts.owedCents == null) return null;
  const owed = Math.max(0, Math.round(opts.owedCents));
  if (owed <= 0) return "Nothing left to pay";
  const own = Math.max(0, Math.round(opts.ownPriceCents || 0));
  if (own > 0 && owed > own) return `Still to pay: ${rand(owed)} (includes your partner's fee)`;
  return `Still to pay: ${rand(owed)}`;
}
