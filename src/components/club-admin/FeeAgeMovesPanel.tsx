import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { useFeeCategories } from "@/hooks/use-club";

type Ignored = { member_id: string; member_name: string | null; member_number: string | null; from_category: string };

type Move = {
  member_id: string;
  member_name: string | null;
  member_number: string | null;
  from_category_id: string;
  from_category: string;
  to_category_id: string | null;
  to_category: string | null;
  trigger_age: number;
  age_at_renewal: number;
  renewal_date: string;
};

const niceDate = (d: string) =>
  new Date(`${d}T00:00:00`).toLocaleDateString("en-ZA", { day: "numeric", month: "long", year: "numeric" });

/**
 * Renewal age run: from one month before a fee category's renewal date, lists
 * members who will have reached an age limit, each with a suggested new rate
 * the admin can change. Nothing changes until approved.
 */
export function FeeAgeMovesPanel({ clubId, canApprove }: { clubId: string; canApprove: boolean }) {
  const qc = useQueryClient();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [targets, setTargets] = useState<Record<string, string>>({});
  const { data: categories = [] } = useFeeCategories(clubId);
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

  const { data: ignored = [] } = useQuery({
    queryKey: ["club-fee-age-moves-ignored", clubId],
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("club_fee_age_moves_ignored", { p_club_id: clubId });
      if (error) return [] as Ignored[];
      return (data || []) as Ignored[];
    },
    enabled: !!clubId,
    staleTime: 60_000,
  });
  const [showIgnored, setShowIgnored] = useState(false);

  const idsKey = moves.map(m => m.member_id).join(",");
  useEffect(() => {
    setPicked(new Set(moves.filter(m => m.to_category_id).map(m => m.member_id)));
    setTargets(Object.fromEntries(moves.map(m => [m.member_id, m.to_category_id || ""])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey]);

  if (moves.length === 0 && ignored.length === 0) return null;

  /** Ignore in future: the member stays on the current rate and is not proposed again until "Suggest again". */
  const setIgnored = async (memberId: string, value: boolean, name: string | null) => {
    setBusy(true);
    const { error } = await (supabase as any).rpc("club_fee_age_move_set_ignored", {
      p_club_id: clubId, p_member_id: memberId, p_ignored: value,
    });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success(value ? `${name || "Member"} stays on the current rate and will not be suggested again` : `${name || "Member"} will be suggested again`);
    qc.invalidateQueries({ queryKey: ["club-fee-age-moves"] });
    qc.invalidateQueries({ queryKey: ["club-fee-age-moves-ignored"] });
  };

  const toggle = (id: string) => setPicked(p => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; });

  /** Rates this member may move to: active, not a visitor pass, not their current one, and within its age limits. */
  const choicesFor = (m: Move) => (categories as any[]).filter(c =>
    c.active !== false && !c.visitor_pass_kind && c.id !== m.from_category_id
    && (c.qualifying_min_age == null || m.age_at_renewal >= c.qualifying_min_age)
    && (c.qualifying_under_age == null || m.age_at_renewal < c.qualifying_under_age));
  const ready = moves.filter(m => picked.has(m.member_id) && targets[m.member_id]);

  const approve = async () => {
    if (ready.length === 0) return;
    setBusy(true);
    const { data, error } = await (supabase as any).rpc("club_fee_age_moves_approve_targets", {
      p_club_id: clubId,
      p_moves: ready.map(m => ({ member_id: m.member_id, to_category_id: targets[m.member_id] })),
    });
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
        {moves.length > 0
          ? <>Fee category changes for renewal: {moves.length} member{moves.length !== 1 ? "s" : ""} reach the age limit</>
          : <>Fee category changes for renewal: none to approve</>}
      </div>
      <ul className="space-y-1">
        {moves.map(m => (
          <li key={m.member_id}>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <label className="flex items-start gap-2">
              {canApprove && (
                <input type="checkbox" className="mt-0.5" checked={picked.has(m.member_id)} onChange={() => toggle(m.member_id)}
                  aria-label={`Move ${m.member_name || "member"}`} />
              )}
              <span>
                <span className="font-medium">{m.member_name || "Member"}</span>
                {m.member_number ? <span className="text-muted-foreground"> #{m.member_number}</span> : null}
                {" "}will be {m.age_at_renewal} at renewal on {niceDate(m.renewal_date)}: {m.from_category} →
                {!canApprove && <span className="font-medium"> {m.to_category || "rate to be chosen"}</span>}
              </span>
            </label>
            {canApprove && (
              <select value={targets[m.member_id] || ""} aria-label={`New fee category for ${m.member_name || "member"}`}
                onChange={e => setTargets(t => ({ ...t, [m.member_id]: e.target.value }))}
                className="h-7 rounded-md border border-input bg-background px-2 text-xs">
                <option value="">Choose a rate…</option>
                {choicesFor(m).map(c => (
                  <option key={c.id} value={c.id}>{c.name}{c.id === m.to_category_id ? " (suggested)" : ""}</option>
                ))}
              </select>
            )}
            {canApprove && (
              <button type="button" disabled={busy} onClick={() => setIgnored(m.member_id, true, m.member_name)}
                className="underline decoration-dotted underline-offset-2 text-muted-foreground hover:text-foreground disabled:opacity-50"
                title="Keep this member on the current rate and do not suggest this change again">
                Ignore in future
              </button>
            )}
            </div>
          </li>
        ))}
      </ul>
      <p className="text-muted-foreground">
        The suggested rate can be changed for each member. Untick a member to leave them out this time only; they are suggested again at the next renewal. "Ignore in future" keeps a member on the current rate and stops the suggestion. Nothing changes until approved. Approving only changes the fee category, so the next renewal is raised at the new rate; existing charges and payments stay as they are.
      </p>
      {canApprove && moves.length > 0 && (
        <Button size="sm" className="h-7 text-xs" disabled={busy || ready.length === 0} onClick={approve}>
          {busy ? "Saving…" : `Approve ${ready.length} change${ready.length !== 1 ? "s" : ""}`}
        </Button>
      )}
      {ignored.length > 0 && (
        <div className="space-y-1" data-testid="fee-age-moves-ignored">
          <button type="button" className="underline decoration-dotted underline-offset-2 text-muted-foreground hover:text-foreground"
            onClick={() => setShowIgnored(v => !v)}>
            {showIgnored ? "Hide" : "Show"} {ignored.length} ignored member{ignored.length !== 1 ? "s" : ""}
          </button>
          {showIgnored && (
            <ul className="space-y-1">
              {ignored.map(i => (
                <li key={i.member_id} className="flex flex-wrap items-center gap-x-2">
                  <span>
                    <span className="font-medium">{i.member_name || "Member"}</span>
                    {i.member_number ? <span className="text-muted-foreground"> #{i.member_number}</span> : null}
                    {" "}stays on {i.from_category}
                  </span>
                  {canApprove && (
                    <button type="button" disabled={busy} onClick={() => setIgnored(i.member_id, false, i.member_name)}
                      className="underline decoration-dotted underline-offset-2 text-muted-foreground hover:text-foreground disabled:opacity-50">
                      Suggest again
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
