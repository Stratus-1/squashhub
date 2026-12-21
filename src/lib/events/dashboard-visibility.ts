/** A dashboard event title always opens that event's own detail page. */
export function dashboardEventDetailPath(eventId: string): string {
  return `/events/${eventId}`;
}

/** A saved confirmation needs no second Confirm action; withdrawal stays available. */
export function eventReplyPresentation(status: string | null | undefined) {
  const confirmed = status === "confirmed";
  const declined = status === "declined";
  return {
    statusLabel: confirmed ? "You have confirmed" : declined ? "You have declined" : "Please confirm or decline",
    showConfirm: !confirmed,
    declineLabel: confirmed ? "Withdraw" : "Decline",
  };
}

/** Inspection must show the selected invitee, not the inspector's admin tools. */
export function eventInspectionInvitationOnly(isViewingAs: boolean, selectedUserId: string | null | undefined, organiserId: string | null | undefined): boolean {
  return isViewingAs && !(selectedUserId && organiserId && selectedUserId === organiserId);
}

/** Presentation only: event management and server permissions stay separate. */
export function dashboardEventVisible(
  event: { id: string; allow_self_join?: boolean; created_by?: string },
  memberId: string | null | undefined,
  userId: string | null | undefined,
  invitations: readonly { event_id: string; club_member_id: string; status: string }[],
): boolean {
  if (!memberId) return false;
  if (event.allow_self_join === true) return true;
  if (userId && event.created_by === userId) return true;
  return invitations.some(r => r.event_id === event.id && r.club_member_id === memberId && r.status !== "left");
}
/**
 * One card per event day: when the selected player has his own invitation, another
 * profile of the same person (e.g. a shared organiser account) is not repeated.
 */
export function ownEventInvitations<T extends { event_id: string; instance_id: string | null; invitation_member_id: string }>(
  rows: readonly T[],
  selectedMemberId: string | null | undefined,
): T[] {
  const key = (r: T) => `${r.event_id}:${r.instance_id ?? ""}`;
  const own = new Set(rows.filter(r => r.invitation_member_id === selectedMemberId).map(key));
  return rows.filter(r => r.invitation_member_id === selectedMemberId || !own.has(key(r)));
}
