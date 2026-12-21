/** Attendance belongs to the addressed occurrence, never the recurring series. */
export function eventInvitationScope(instanceId?: string | null) {
  return instanceId
    ? { table: "club_event_instance_rsvps" as const, column: "instance_id" as const, id: instanceId }
    : { table: "club_event_rsvps" as const, column: "event_id" as const, id: null };
}

export function isOccurrenceInvitation(notification: { type?: string | null; data?: Record<string, unknown> | null }) {
  return !!notification.data?.event_id && !!notification.data?.instance_id &&
    notification.data?.kind === "event_instance_reminder" && !notification.data?.rsvp_status;
}
/**
 * Members the organiser unticked while editing: saved invitations that are no
 * longer on the checklist. Only scopes that show a checklist can remove, the
 * organiser always stays, and nothing is removed before the saved list loaded.
 */
export function invitationsToRemove(scope: string, saved: string[] | null, selected: string[], keep: string[] = []) {
  if (!saved || !["selected", "category", "league"].includes(scope) || selected.length === 0) return [];
  const stay = new Set([...selected, ...keep]);
  return saved.filter((id) => !stay.has(id));
}
