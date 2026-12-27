import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { notSaved } from "@/lib/friendly-error";
import { supabase } from "@/integrations/supabase/client";

/** The member's own event invitations, at this club and others. The server decides which ones and who may reply. */
export function useEventInvitations({ memberId, eventId, instanceId, refresh = false, enabled = true }: {
  memberId?: string | null; eventId?: string; instanceId?: string | null; /** Look again every minute. */ refresh?: boolean; enabled?: boolean;
}) {
  return useQuery({
    queryKey: ["player-event-invitations", memberId, eventId, instanceId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("my_event_invitations", {
        _member_id: memberId!, _event_id: eventId || undefined, _instance_id: instanceId || undefined,
      });
      if (error) throw error;
      return data || [];
    },
    enabled: enabled && !!memberId,
    refetchInterval: refresh ? 60_000 : false,
  });
}

export function useEventReply(memberId?: string | null, { quiet = false }: { /** The screen itself says what was answered. */ quiet?: boolean } = {}) {
  const qc = useQueryClient();
  return useMutation({
    networkMode: "always", // without a connection: say so at once, instead of holding the answer back
    mutationFn: async ({ event_id, instance_id, status }: { event_id: string; instance_id: string | null; status: string }) => {
      const { error } = await supabase.rpc("my_event_invitation_reply", {
        _member_id: memberId!, _event_id: event_id, _instance_id: instance_id!, _status: status,
      });
      if (error) throw error;
      // The invitation's own message is dealt with too. If this fails it only stays unread.
      const message = supabase.from("notifications").update({ read: true }).eq("read", false).eq("type", "booking").eq("club_member_id", memberId!)
        .filter("data->>event_id", "eq", event_id).filter("data->>rsvp_status", "is", null);
      await (instance_id ? message.or(`data->>instance_id.is.null,data->>instance_id.eq.${instance_id}`) : message);
    },
    onSuccess: (_data, vars) => {
      for (const key of ["player-event-invitations", "club-event-rsvps-data", "club-event-my-rsvps", "event-invite-rsvps", "club-event-rsvp-counts", "event-guests", "notifications", "notifications-unread-count", "unread-notifications-modal"]) {
        qc.invalidateQueries({ queryKey: [key] });
      }
      if (!quiet) toast.success(vars.status === "confirmed" ? "You're confirmed — see you there!" : "RSVP declined");
    },
    onError: (e: Error) => toast.error(notSaved(e, "Could not update your RSVP")),
  });
}
