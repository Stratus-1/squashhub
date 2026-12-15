/**
 * Booking rules per membership type — pure mirror of public._club_booking_rules.
 * The club standard lives on the club record; a membership type stores only what differs
 * (null = follow the club standard). Clubs that book through GoBook apply no per-type rules.
 */
import { clubBooksThroughGobook } from "@/lib/bookings/gobook-change";

export type LateCancelMode = "allowed" | "penalty" | "not_allowed";

export interface CategoryRule {
  fee_category_id: string;
  book_allowed: boolean | null;
  peak_allowed: boolean | null;
  max_per_day: number | null;
  max_peak_per_day: number | null;
  peak_limit_off_same_day: boolean | null;
  advance_days: number | null;
  back_to_back_blocked: boolean | null;
  late_cancel_mode: LateCancelMode | null;
  late_cancel_penalty: number | null;
  no_show_penalty: number | null;
  peak_light_fee_per_hour: number | null;
  normal_light_fee_per_hour: number | null;
}

export type RuleField = Exclude<keyof CategoryRule, "fee_category_id">;
export const RULE_FIELDS: RuleField[] = [
  "book_allowed", "peak_allowed", "max_per_day", "max_peak_per_day", "peak_limit_off_same_day",
  "advance_days", "back_to_back_blocked", "late_cancel_mode", "late_cancel_penalty", "no_show_penalty",
  "peak_light_fee_per_hour", "normal_light_fee_per_hour",
];

/** The rule set that applies to a member, with every value filled in. */
export interface BookingRules {
  book_allowed: boolean;
  peak_allowed: boolean;
  max_per_day: number;
  max_peak_per_day: number;
  peak_limit_off_same_day: boolean;
  advance_days: number;
  back_to_back_blocked: boolean;
  late_cancel_mode: LateCancelMode;
  late_cancel_penalty: number;
  no_show_penalty: number;
  peak_light_fee_per_hour: number;
  normal_light_fee_per_hour: number;
}

export const emptyRule = (feeCategoryId: string): CategoryRule => ({
  fee_category_id: feeCategoryId, book_allowed: null, peak_allowed: null, max_per_day: null, max_peak_per_day: null,
  peak_limit_off_same_day: null, advance_days: null, back_to_back_blocked: null, late_cancel_mode: null,
  late_cancel_penalty: null, no_show_penalty: null, peak_light_fee_per_hour: null, normal_light_fee_per_hour: null,
});

/** True when the membership type changes nothing, so no row needs to be kept for it. */
export const ruleFollowsStandard = (rule: CategoryRule | null | undefined): boolean =>
  !rule || RULE_FIELDS.every((f) => rule[f] === null || rule[f] === undefined);

/** The club's own late-cancel choice, read from its existing switches. */
export function clubLateCancelMode(club: any): LateCancelMode {
  if (!club?.peak_cancel_restrict_enabled) return "allowed";
  return club?.peak_penalties_enabled && club?.peak_late_cancel_allowed ? "penalty" : "not_allowed";
}

/** The club standard, exactly as the club has it saved today. */
export function standardRules(club: any): BookingRules {
  const lightFee = Math.max(0, Number(club?.light_fee_per_hour ?? 0));
  return {
    book_allowed: true,
    peak_allowed: true,
    max_per_day: Math.max(1, Number(club?.max_bookings_per_day ?? 4)),
    max_peak_per_day: Math.max(1, Number(club?.max_peak_bookings_per_day ?? 1)),
    peak_limit_off_same_day: !!club?.peak_limit_off_same_day,
    advance_days: Math.max(1, Number(club?.booking_days_ahead ?? 7)),
    back_to_back_blocked: !!club?.block_back_to_back_bookings,
    late_cancel_mode: clubLateCancelMode(club),
    late_cancel_penalty: Math.max(0, Number(club?.peak_late_cancel_fee ?? 0)),
    no_show_penalty: Math.max(0, Number(club?.peak_no_show_fee ?? 0)),
    peak_light_fee_per_hour: lightFee,
    normal_light_fee_per_hour: lightFee,
  };
}

/** Club standard with the membership type's changes on top. GoBook clubs ignore the changes. */
export function rulesForCategory(club: any, rule: CategoryRule | null | undefined): BookingRules {
  const std = standardRules(club);
  if (!rule || clubBooksThroughGobook(club)) return std;
  const out: any = { ...std };
  for (const f of RULE_FIELDS) if (rule[f] !== null && rule[f] !== undefined) out[f] = rule[f];
  return out as BookingRules;
}

/** What booking_rules_for_member returns. */
export interface MemberRulesPayload {
  book_allowed?: boolean; peak_allowed?: boolean;
  max_bookings_per_day?: number | null; max_peak_bookings_per_day?: number | null;
  peak_limit_off_same_day?: boolean; booking_days_ahead?: number | null; block_back_to_back_bookings?: boolean;
  peak_light_fee_per_hour?: number | null; normal_light_fee_per_hour?: number | null;
}

/** The club record as it applies to one member on the booking screen. Unknown rules = club standard. */
export function clubForMember<T extends Record<string, any> | null | undefined>(club: T, rules: MemberRulesPayload | null | undefined): T {
  if (!club || !rules) return club;
  const pick = <K extends keyof MemberRulesPayload>(k: K, fallback: any) => (rules[k] === null || rules[k] === undefined ? fallback : rules[k]);
  return {
    ...club,
    max_bookings_per_day: pick("max_bookings_per_day", club.max_bookings_per_day),
    max_peak_bookings_per_day: pick("max_peak_bookings_per_day", club.max_peak_bookings_per_day),
    peak_limit_off_same_day: pick("peak_limit_off_same_day", club.peak_limit_off_same_day),
    booking_days_ahead: pick("booking_days_ahead", club.booking_days_ahead),
    block_back_to_back_bookings: pick("block_back_to_back_bookings", club.block_back_to_back_bookings),
  };
}

/** The booker's own hourly rate for the selected period. */
export function memberLightFeePerHour(rules: MemberRulesPayload | null | undefined, club: any, isPeak: boolean): number {
  const field = isPeak ? "peak_light_fee_per_hour" : "normal_light_fee_per_hour";
  return Math.max(0, Number(rules?.[field] ?? club?.light_fee_per_hour ?? 0));
}

/** Why this member may not book this slot himself, or null when he may. An opponent's type never blocks. */
export function membershipTypeBlock(rules: MemberRulesPayload | null | undefined, isPeak: boolean): string | null {
  if (!rules) return null;
  if (isPeak && rules.peak_allowed === false) {
    return "This membership type can't book a court in peak time. Choose a time outside peak hours, or ask a member who may book in peak time to book the game.";
  }
  if (!isPeak && rules.book_allowed === false) return "This membership type can't book a court outside peak time.";
  return null;
}

export const LATE_CANCEL_LABEL: Record<LateCancelMode, string> = {
  allowed: "Allowed",
  penalty: "With penalty",
  not_allowed: "Not allowed",
};
