import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

type Move = {
  member_id: string;
  member_name: string | null;
  member_number: string | null;
  from_category: string;
  to_category: string;
  trigger_age: number;
  age_at_renewal: number;
  renewal_date: string;
};

const niceDate = (d: string) =>
  new Date(`${d}T00:00:00`).toLocaleDateString("en-ZA", { day: "numeric", month: "long", year: "numeric" });

/**
 * Renewal age run: from one month before a fee category's renewal date, lists
 * members who will have reached its age limit. Nothing changes until approved.
 */
export function FeeAgeMovesPanel({ clubId, canApprove }: { clubId: string; canApprove: boolean }) {
  const qc = useQueryClient();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const { data: moves = [] } = useQuery({
    queryKey: ["club-fee-age-moves", clubId],
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("club_fee_age_moves", { p_club_id: clubId });
      if (error) return [] as Move[];
      return (data || []) as Move[];
    },
    enabled: !!clubId,
    staleTime: 60_000,
  });

  const idsKey = moves.map(m => m.member_id).join(",");
  useEffect(() => { setPicked(new Set(idsKey ? idsKey.split(",") : [])); }, [idsKey]);

  if (moves.length === 0) return null;

  const toggle = (id: string) => setPicked(p => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const approve = async () => {
    if (picked.size === 0) return;
    setBusy(true);
    const { data, error } = await (supabase as any).rpc("club_fee_age_moves_approve", { p_club_id: clubId, p_member_ids: Array.from(picked) });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success(`${data ?? 0} member${data === 1 ? "" : "s"} moved to the new fee category`);
    qc.invalidateQueries({ queryKey: ["club-fee-age-moves"] });
    qc.invalidateQueries({ queryKey: ["club-fee-age-check"] });
    qc.invalidateQueries({ queryKey: ["club-members"] });
  };

  return (
    <div className="rounded-md border border-sky-500/50 bg-sky-500/10 p-3 text-xs space-y-2" data-testid="fee-age-moves">
      <div className="flex items-center gap-2 font-medium">
        <CalendarClock className="h-4 w-4 shrink-0 text-sky-500" />
        Fee category changes for renewal: {moves.length} member{moves.length !== 1 ? "s" : ""} reach the age limit
      </div>
      <ul className="space-y-1">
        {moves.map(m => (
          <li key={m.member_id}>
            <label className="flex items-start gap-2">
              {canApprove && (
                <input type="checkbox" className="mt-0.5" checked={picked.has(m.member_id)} onChange={() => toggle(m.member_id)}
                  aria-label={`Move ${m.member_name || "member"}`} />
              )}
              <span>
                <span className="font-medium">{m.member_name || "Member"}</span>
                {m.member_number ? <span className="text-muted-foreground"> #{m.member_number}</span> : null}
                {" "}will be {m.age_at_renewal} at renewal on {niceDate(m.renewal_date)}: {m.from_category} → <span className="font-medium">{m.to_category}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <p className="text-muted-foreground">
        Nothing changes until approved. Approving only changes the fee category, so the next renewal is raised at the new rate; existing charges and payments stay as they are.
      </p>
      {canApprove && (
        <Button size="sm" className="h-7 text-xs" disabled={busy || picked.size === 0} onClick={approve}>
          {busy ? "Saving…" : `Approve ${picked.size} change${picked.size !== 1 ? "s" : ""}`}
        </Button>
      )}
    </div>
  );
}
