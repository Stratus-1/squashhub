/**
 * Club limits for events created by ordinary members (Courts → booking rules).
 * Admins and people with the Events permission are not limited. The database
 * trigger `guard_member_club_event` enforces the same rules on save.
 */
export const DEFAULT_MEMBER_EVENTS_PER_MONTH = 1;
export const DEFAULT_MEMBER_EVENT_OCCURRENCES = 4;
export const MAX_MEMBER_EVENT_OCCURRENCES = 52;

type ClubLimits = {
  max_member_events_per_month?: number | null;
  max_member_event_occurrences?: number | null;
} | null | undefined;

export function memberEventsPerMonth(club: ClubLimits): number {
  const n = Number(club?.max_member_events_per_month);
  return Number.isFinite(n) && club?.max_member_events_per_month != null
    ? Math.max(0, Math.floor(n))
    : DEFAULT_MEMBER_EVENTS_PER_MONTH;
}

export function memberEventOccurrences(club: ClubLimits): number {
  const n = Number(club?.max_member_event_occurrences);
  if (!Number.isFinite(n) || club?.max_member_event_occurrences == null) return DEFAULT_MEMBER_EVENT_OCCURRENCES;
  return Math.min(MAX_MEMBER_EVENT_OCCURRENCES, Math.max(1, Math.floor(n)));
}

/** An ordinary member (not a visitor) may create events when the club allows at least one a month. */
export function memberMayCreateEvents(club: ClubLimits, memberRole: string | null | undefined): boolean {
  if (!memberRole || memberRole === "visitor") return false;
  return memberEventsPerMonth(club) > 0;
}

const STANDARD_OCCURRENCES = [4, 8, 12, 24, 52];

/** Choices for "Number of occurrences". Members get 2..max (short lists) or the standard steps up to max. */
export function occurrenceOptions(unlimited: boolean, maxForMember: number): number[] {
  if (unlimited) return STANDARD_OCCURRENCES;
  if (maxForMember < 2) return [];
  if (maxForMember <= 12) return Array.from({ length: maxForMember - 1 }, (_, i) => i + 2);
  return [...new Set([...STANDARD_OCCURRENCES.filter((n) => n <= maxForMember), maxForMember])].sort((a, b) => a - b);
}

/** Only club management may have the club cover the lights. */
export function lightFeeChoices(unlimited: boolean): Array<"none" | "creator" | "attendees"> {
  return unlimited ? ["none", "creator", "attendees"] : ["creator", "attendees"];
}
