import { PlayerEventInvitations } from "@/components/PlayerEventInvitations";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { fromExt } from "@/lib/supabase-ext";
import { useMemberContext } from "@/contexts/MemberContext";
import { isOccurrenceInvitation } from "@/lib/events/invitation-scope";

type NotificationLike = {
  id: string;
  type?: string | null;
  title?: string | null;
  message?: string | null;
  url?: string | null;
  club_member_id?: string | null;
  data?: Record<string, any> | null;
};

function getNotificationData(notification?: NotificationLike | null): Record<string, any> {
  const value = notification?.data;
  if (!value) return {};
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }
  return value;
}

/**
 * True only for an actual club-event *invitation* that can be answered inline.
 * Reminders (type='reminder'), cancellations and RSVP-status updates sent to the
 * organiser also carry data.event_id, but must NOT be treated as invites —
 * otherwise they auto-dismiss before the member can read them.
 */
export function isEventInviteNotification(notification?: NotificationLike | null) {
  if (!notification) return false;
  const data = getNotificationData(notification);
  if (!data.event_id) return false;
  if (isOccurrenceInvitation({ ...notification, data })) return true;
  // Reminder / cancellation notifications are informational only.
  if ((notification.type || "") !== "booking") return false;
  // RSVP-change notifications to the organiser carry rsvp_status.
  if (data.rsvp_status) return false;
  const title = String(notification.title || "").toLowerCase();
  const message = String(notification.message || "").toLowerCase();
  if (title.includes("cancel") || message.includes("has been cancelled")) return false;
  return title.includes("invit") || message.includes("invited you");
}


/**
 * Inline Confirm / Decline buttons for a club event invitation, shown in the
 * notification detail view so members don't have to hunt for the Events page.
 */
export function EventInviteActions({ notification, onResolved }: { notification: NotificationLike; onResolved?: () => void }) {
  const qc = useQueryClient();
  const { activeMember } = useMemberContext();
  const data = getNotificationData(notification);
  const resolve = async () => {
    const { error } = await fromExt("notifications").update({ read: true }).eq("id", notification.id);
    if (error) { toast.error("Your reply was saved, but the notification could not be marked read."); return; }
    for (const key of ["notifications", "notifications-unread-count", "unread-notifications-modal"]) qc.invalidateQueries({ queryKey: [key] });
    onResolved?.();
  };
  return <PlayerEventInvitations memberId={notification.club_member_id || activeMember?.id}
    eventId={String(data.event_id || "")} instanceId={data.instance_id || null} onResolved={resolve} />;
}
