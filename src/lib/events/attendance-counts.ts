export type EventAttendance = { invited: number; confirmed: number };

export type EventAttendanceTarget = {
  eventId: string;
  instanceId?: string | null;
};

type SeriesRsvp = { event_id: string; club_member_id: string; status: string | null };
type InstanceRsvp = { instance_id: string; club_member_id: string; status: string | null };

export const eventAttendanceKey = (eventId: string, instanceId?: string | null) => `${eventId}:${instanceId || "event"}`;

export const eventAttendanceText = (attendance?: EventAttendance | null) =>
  attendance ? `${attendance.invited} invited · ${attendance.confirmed} confirmed` : null;

const statusOf = (status: string | null) => String(status || "invited").toLowerCase();

/**
 * Count the invited members for each displayed event day. A recurring event's
 * series rows supply the audience, while the occurrence rows supply that day's
 * answers; a series answer must not become a future week's confirmation.
 */
export function summariseEventAttendance(
  targets: readonly EventAttendanceTarget[],
  seriesRows: readonly SeriesRsvp[],
  instanceRows: readonly InstanceRsvp[],
): Record<string, EventAttendance> {
  const seriesByEvent = new Map<string, Map<string, string>>();
  for (const row of seriesRows) {
    if (!seriesByEvent.has(row.event_id)) seriesByEvent.set(row.event_id, new Map());
    seriesByEvent.get(row.event_id)!.set(row.club_member_id, statusOf(row.status));
  }
  const instanceById = new Map<string, Map<string, string>>();
  for (const row of instanceRows) {
    if (!instanceById.has(row.instance_id)) instanceById.set(row.instance_id, new Map());
    instanceById.get(row.instance_id)!.set(row.club_member_id, statusOf(row.status));
  }

  const result: Record<string, EventAttendance> = {};
  for (const target of targets) {
    const statuses = new Map<string, string>();
    for (const [memberId, seriesStatus] of seriesByEvent.get(target.eventId) || []) {
      statuses.set(memberId, target.instanceId && seriesStatus !== "left" ? "invited" : seriesStatus);
    }
    if (target.instanceId) {
      for (const [memberId, instanceStatus] of instanceById.get(target.instanceId) || []) {
        // A member removed from the series stays removed even if an old day
        // still has a reply row.
        if (statuses.get(memberId) === "left") continue;
        statuses.set(memberId, instanceStatus);
      }
    }
    let invited = 0;
    let confirmed = 0;
    for (const status of statuses.values()) {
      if (status === "left") continue;
      invited++;
      if (status === "confirmed") confirmed++;
    }
    result[eventAttendanceKey(target.eventId, target.instanceId)] = { invited, confirmed };
  }
  return result;
}
