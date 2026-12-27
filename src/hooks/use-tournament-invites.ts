import { useQuery } from "@tanstack/react-query";
import { fromExt } from "@/lib/supabase-ext";
import type { TournamentInvite } from "@/lib/member-invites";

type Row = TournamentInvite & { champ: { status: string | null } | null; fee_status: string | null; fee_settled_via: string | null };

/** Tournament invitations these members still have to answer or pay for. */
export function useTournamentInvites(memberIds: string[]) {
  return useQuery({
    queryKey: ["dashboard-tournament-invites", memberIds.join(",")],
    queryFn: async () => {
      const { data, error } = await fromExt("club_champs_registrations")
        .select("id, champ_id, status, fee_status, fee_settled_via, partner_confirmed, invited_by_admin, invited_at, confirmed_at, invite_token, champ:champ_id(id, name, status, start_date, entries_locked, registration_closes_at)")
        .in("club_member_id", memberIds)
        .eq("invited_by_admin", true)
        // Only invitations the organiser actually sent — a prepared audience
        // list (no `invited_at`) must never surface on a member's dashboard.
        .not("invited_at", "is", null);
      if (error) throw error;
      return ((data || []) as Row[]).filter((r) => {
        const champStatus = String(r?.champ?.status || "").toLowerCase();
        if (["completed", "cancelled", "archived"].includes(champStatus)) return false;
        const s = String(r.status || "").toLowerCase();
        // Fee already charged to account / paid → entered, nothing left to do.
        if (["account", "card", "eft", "cash"].includes(String(r.fee_settled_via || ""))) return false;
        if (["paid", "on_account", "waived"].includes(String(r.fee_status || ""))) return false;
        // Awaiting reply: still in invited / pending_payment state
        return ["invited", "pending", "pending_payment"].includes(s);
      });
    },
    enabled: memberIds.length > 0,
    refetchOnWindowFocus: true,
  });
}
