/**
 * Independent visitor passes.
 *
 * A visitor who is in town buys a pass (day / 3-day / month), pays for it, and
 * may then book courts themselves for as long as the pass is valid. This is
 * completely separate from the "a member brings a guest" fee, which stays with
 * the court booking rules.
 *
 * Fee amounts live in the club's Fee Structure (`member_fee_categories` rows
 * carrying `visitor_pass_kind`). This module holds no prices — only the rules.
 */

export type VisitorPassKind = "day" | "three_day" | "month";

export type PassAudience = "visitor" | "temporary";

export type VisitorPassStatus =
  | "pending_payment"
  | "pending_approval"
  | "active"
  | "expired"
  | "cancelled";

export interface VisitorPassOption {
  /** member_fee_categories.id */
  id: string;
  kind: VisitorPassKind;
  name: string;
  amount: number;
  /**
   * `active = false` means the club has NOT set this pass up — it must not be
   * offered. `active = true` with amount 0 is a deliberate FREE pass.
   */
  active: boolean;
}

export interface VisitorPass {
  id: string;
  club_id: string;
  club_member_id: string;
  pass_kind: VisitorPassKind;
  amount: number;
  status: VisitorPassStatus;
  valid_from: string | null;
  valid_until: string | null;
  approved_at: string | null;
  fee_payment_id: string | null;
  created_at: string;
  /** "visitor" = visitor pass; "temporary" = temporary membership period. */
  audience?: PassAudience;
  /** Chosen first day (club time), YYYY-MM-DD. Null = legacy pass in hours from activation. */
  requested_start_date?: string | null;
}

export const VISITOR_PASS_KINDS: VisitorPassKind[] = ["day", "three_day", "month"];

export const VISITOR_PASS_LABEL: Record<VisitorPassKind, string> = {
  day: "Day pass",
  three_day: "3-day pass",
  month: "Monthly pass",
};

/** Plain-language validity, shown next to each option before purchase. */
export const VISITOR_PASS_VALIDITY: Record<VisitorPassKind, string> = {
  day: "Valid for 24 hours from activation",
  three_day: "Valid for 72 hours from activation",
  month: "Valid for one month from activation",
};

/**
 * Expiry maths — mirrors `visitor_pass_duration()` in the database, which is
 * the authority. Day = 24h, 3-day = 72h, month = one calendar month.
 */
export function computeValidUntil(kind: VisitorPassKind, from: Date): Date {
  const d = new Date(from.getTime());
  if (kind === "day") return new Date(d.getTime() + 24 * 60 * 60 * 1000);
  if (kind === "three_day") return new Date(d.getTime() + 72 * 60 * 60 * 1000);
  d.setMonth(d.getMonth() + 1);
  return d;
}

/** A pass only grants booking rights while it is active AND inside its window. */
export function isPassLive(pass: Pick<VisitorPass, "status" | "valid_from" | "valid_until"> | null | undefined, now: Date = new Date()): boolean {
  if (!pass || pass.status !== "active") return false;
  if (!pass.valid_from || !pass.valid_until) return false;
  return new Date(pass.valid_from) <= now && new Date(pass.valid_until) > now;
}

/** True when a club genuinely offers this pass (including a free one). */
export function isPassOffered(option: Pick<VisitorPassOption, "active"> | null | undefined): boolean {
  return !!option?.active;
}

export function isFreePass(option: Pick<VisitorPassOption, "active" | "amount">): boolean {
  return !!option.active && Number(option.amount || 0) <= 0;
}

/**
 * What the visitor is waiting for, in their words.
 */
export function visitorPassStatusLabel(
  pass: Pick<VisitorPass, "status" | "valid_until"> | null | undefined,
  now: Date = new Date(),
): string {
  if (!pass) return "No visitor pass";
  switch (pass.status) {
    case "pending_payment":
      return "Awaiting payment";
    case "pending_approval":
      return "Awaiting club approval";
    case "cancelled":
      return "Cancelled";
    case "expired":
      return "Expired";
    case "active": {
      if (isPassLive(pass as any, now)) return "Active";
      const from = (pass as any).valid_from as string | null | undefined;
      // Approved and paid, but the chosen first day has not arrived yet.
      if (from && new Date(from) > now && pass.valid_until && new Date(pass.valid_until) > now) return "Starts later";
      return "Expired";
    }
  }
  return "No visitor pass";
}

export interface VisitorBookingDecision {
  allowed: boolean;
  reason?: string;
}

/**
 * Whether an independent visitor may book a court right now.
 * Mirrors `booking_visitor_entitled()` in the database — the UI copy of a rule
 * that is enforced server-side, never the only check.
 */
export function visitorBookingDecision(opts: {
  isVisitor: boolean;
  visitorsCanBook: boolean;
  pass: Pick<VisitorPass, "status" | "valid_from" | "valid_until"> | null | undefined;
  /** Whether the club offers any visitor pass at all. Defaults to true. */
  passesOffered?: boolean;
  now?: Date;
}): VisitorBookingDecision {
  if (!opts.isVisitor) return { allowed: true };
  const pass = opts.pass;
  // A paid, live pass is what a visitor buys the right to book with — it stands
  // on its own, including booking a court alone.
  if (isPassLive(pass, opts.now ?? new Date())) return { allowed: true };
  if (!opts.visitorsCanBook) {
    return {
      allowed: false,
      reason: "Visitor bookings aren't enabled at this club. Please ask a member or the club admin to book on your behalf.",
    };
  }
  // The club sells no pass, so a pass cannot be the gate — the club's own
  // visitor-booking switch decides.
  if (opts.passesOffered === false) return { allowed: true };
  if (!pass || pass.status === "expired" || pass.status === "cancelled") {
    return { allowed: false, reason: "You need a valid visitor pass to book a court. Buy one from your account." };
  }
  if (pass.status === "pending_payment") {
    return { allowed: false, reason: "Your visitor pass is not paid yet — settle it on your account to start booking." };
  }
  return { allowed: false, reason: "Your visitor pass is waiting for the club to approve it." };
}


// ---------------------------------------------------------------------------
// Calendar-day periods (dated visitor passes and temporary membership).
// Mirrors pass_period_window() / member_period_covers() in the database.
// ---------------------------------------------------------------------------

export const TEMPORARY_PERIOD_LABEL: Record<VisitorPassKind, string> = {
  day: "1 day",
  three_day: "3 days",
  month: "1 month",
};

const CLUB_TZ = "Africa/Johannesburg";

/** Today's date at the club, YYYY-MM-DD. */
export function todayAtClub(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: CLUB_TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/**
 * The days a period covers. `ends` is the day it is over (the "renewal" day);
 * `lastDay` is the last day he may play.
 * 1 day: ends the next day. 3 days: ends on the fourth day. Month: the same
 * date next month (31 Jan runs to the last day of February).
 */
export function periodDates(kind: VisitorPassKind, startIso: string): { start: string; lastDay: string; ends: string } {
  let ends: string;
  if (kind === "day") ends = addDays(startIso, 1);
  else if (kind === "three_day") ends = addDays(startIso, 3);
  else {
    const [y, m, d] = startIso.split("-").map(Number);
    const lastOfNext = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    ends = new Date(Date.UTC(y, m, Math.min(d, lastOfNext))).toISOString().slice(0, 10);
  }
  return { start: startIso, lastDay: addDays(ends, -1), ends };
}

export function formatDay(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** "10 Mar 2027" for one day, "10 Mar 2027 to 12 Mar 2027" otherwise. */
export function describePeriod(kind: VisitorPassKind, startIso: string): string {
  const p = periodDates(kind, startIso);
  return p.start === p.lastDay ? formatDay(p.start) : `${formatDay(p.start)} to ${formatDay(p.lastDay)}`;
}

/** The start date a request may use: today or later, at most six months ahead. */
export function startDateProblem(startIso: string, now: Date = new Date()): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startIso)) return "Choose a start date.";
  const today = todayAtClub(now);
  if (startIso < today) return "Choose today or a later start date.";
  if (startIso > addDays(today, 180)) return "Choose a start date within the next six months.";
  return null;
}

/** Whether an approved, paid period covers a court date (YYYY-MM-DD, club time). */
export function periodCoversDate(
  pass: Pick<VisitorPass, "status" | "valid_from" | "valid_until"> | null | undefined,
  dateIso: string,
  now: Date = new Date(),
): boolean {
  if (!pass || pass.status !== "active" || !pass.valid_from || !pass.valid_until) return false;
  const until = new Date(pass.valid_until).getTime();
  if (until <= now.getTime()) return false;
  const dayStart = Date.parse(`${dateIso}T00:00:00+02:00`);
  const dayEnd = dayStart + 24 * 60 * 60 * 1000;
  return dayEnd > new Date(pass.valid_from).getTime() && dayStart < until;
}

/**
 * Whether a temporary member may book a court on this date himself.
 * The database (enforce_pass_period_booking_dates) is the authority.
 */
export function temporaryBookingDecision(opts: {
  passes: Array<Pick<VisitorPass, "status" | "valid_from" | "valid_until">>;
  dateIso: string;
  now?: Date;
}): VisitorBookingDecision {
  const now = opts.now ?? new Date();
  if (opts.passes.some((p) => periodCoversDate(p, opts.dateIso, now))) return { allowed: true };
  if (opts.passes.some((p) => p.status === "pending_approval")) {
    return { allowed: false, reason: "Your temporary membership is waiting for the club to approve it." };
  }
  if (opts.passes.some((p) => p.status === "pending_payment")) {
    return { allowed: false, reason: "Your temporary membership is approved but not paid yet. Pay it on My Account to start booking." };
  }
  if (opts.passes.some((p) => p.status === "active" && p.valid_until && new Date(p.valid_until) > now)) {
    return { allowed: false, reason: `Your temporary membership does not cover ${formatDay(opts.dateIso)}. Choose a date inside your period.` };
  }
  return { allowed: false, reason: "You need an approved, paid temporary membership period to book a court. Request one from your account." };
}
