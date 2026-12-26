import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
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

export function useEventReply(memberId?: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ event_id, instance_id, status }: { event_id: string; instance_id: string | null; status: string }) => {
      const { error } = await supabase.rpc("my_event_invitation_reply", {
        _member_id: memberId!, _event_id: event_id, _instance_id: instance_id!, _status: status,
      });
      if (error) throw error;
    },
    onSuccess: (_data, vars) => {
      for (const key of ["player-event-invitations", "club-event-rsvps-data", "club-event-my-rsvps", "event-invite-rsvps", "club-event-rsvp-counts", "event-guests"]) {
        qc.invalidateQueries({ queryKey: [key] });
      }
      toast.success(vars.status === "confirmed" ? "You're confirmed — see you there!" : "RSVP declined");
    },
    onError: (e: Error) => toast.error(e.message || "Could not update your RSVP"),
  });
}
