import { useQuery } from "@tanstack/react-query";
import { fromExt } from "@/lib/supabase-ext";
import type { TournamentInvite } from "@/lib/member-invites";

type Row = TournamentInvite & { champ: { status: string | null } | null; fee_status: string | null; partner_member_id?: string | null; division_choices?: number[] | null; division_partners?: unknown; fee_settled_via: string | null };

/** Tournament invitations these members still have to answer or pay for. */
export function useTournamentInvites(memberIds: string[]) {
  return useQuery({
    queryKey: ["dashboard-tournament-invites", memberIds.join(",")],
    queryFn: async () => {
      const { data, error } = await fromExt("club_champs_registrations")
        .select("id, champ_id, status, fee_status, fee_settled_via, partner_member_id, division_choices, division_partners, partner_confirmed, invited_by_admin, invited_at, confirmed_at, invite_token, champ:champ_id(id, name, status, start_date, entries_locked, match_type, partner_mode)")
        .in("club_member_id", memberIds)
        .eq("invited_by_admin", true)
        // Only invitations the organiser actually sent — a prepared audience
        // list (no `invited_at`) must never surface on a member's dashboard.
        .not("invited_at", "is", null);
      if (error) throw error;
      const pending = ((data || []) as Row[]).filter((r) => {
        const champStatus = String(r?.champ?.status || "").toLowerCase();
        if (["completed", "cancelled", "archived"].includes(champStatus)) return false;
        const s = String(r.status || "").toLowerCase();
        // Fee already charged to account / paid → entered, nothing left to do.
        if (["account", "card", "eft", "cash"].includes(String(r.fee_settled_via || ""))) return false;
        if (["paid", "on_account", "waived"].includes(String(r.fee_status || ""))) return false;
        // Awaiting reply: still in invited / pending_payment state
        return ["invited", "pending", "pending_payment"].includes(s);
      });
      if (!pending.length) return pending;
      // champ_id embeds the base tournaments table; entry dates live in
      // governance and are exposed by the existing club_champs view.
      const { data: champs, error: datesError } = await fromExt("club_champs")
        .select("id, registration_closes_at")
        .in("id", [...new Set(pending.map((r) => r.champ_id))]);
      if (datesError) throw datesError;
      const closes = new Map<string, string | null>((champs || []).map((champ: { id: string; registration_closes_at: string | null }) => [champ.id, champ.registration_closes_at]));
      // Doubles can also be one category of a tournament, and only `tournaments` knows that. Without an answer the entry just doesn't say it.
      const alone = pending.filter((r) => r.confirmed_at && !r.partner_member_id && r.champ?.partner_mode === "players" && r.champ.match_type !== "doubles").map((r) => r.champ_id);
      const { data: categories } = alone.length ? await fromExt("tournaments").select("id, league_match_types").in("id", alone) : { data: [] };
      const types = new Map((categories || []).map((row: { id: string; league_match_types: unknown }) => [row.id, row.league_match_types]));
      return pending.map((r) => ({ ...r, champ: r.champ ? { ...r.champ, registration_closes_at: closes.get(r.champ_id) ?? null, league_match_types: types.get(r.champ_id) } : null }));
    },
    enabled: memberIds.length > 0,
    refetchOnWindowFocus: true,
  });
}
