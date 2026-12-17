/** A dashboard event title always opens that event's own detail page. */
export function dashboardEventDetailPath(eventId: string): string {
  return `/events/${eventId}`;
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