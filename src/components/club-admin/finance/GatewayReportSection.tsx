import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { toast } from "sonner";
import { RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { fromExt, rpcExt } from "@/lib/supabase-ext";
import { useIsSuperAdmin } from "@/hooks/use-club";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { feeShortfall, unmatchedFeeEstimates, type GatewayJournal, type GatewayReportItem } from "@/lib/finance/gateway-payouts";

const money = (n: number) => `R ${Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const when = (iso: string) => format(new Date(iso), "dd MMM HH:mm");

export type AccountGroup = { heading: string; options: { value: string; label: string }[] };
type Sync = { last_synced_at: string; balance: number | null };
type Pending =
  | { mode: "allocate" | "ignore" | "unpost"; item: GatewayReportItem }
  | { mode: "estimate"; journal: GatewayJournal };

/** What the gateway itself reported for this club, as last fetched. Shares its cache with the ledger. */
export function useGatewayReport(clubId: string) {
  const { data = { items: [] as GatewayReportItem[], sync: null as Sync | null } } = useQuery({
    queryKey: ["club-journal-entries", clubId, "gateway-report"],
    queryFn: async () => {
      const items: GatewayReportItem[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await fromExt("club_gateway_report_items")
          .select("id, kind, fee_type, amount, occurred_at, reference, payer_name, state, matched_source, matched_journal_ref, recorded_amount, posted_journal_ref, note, actor_name")
          .eq("club_id", clubId).eq("provider", "stitch").order("occurred_at", { ascending: false }).order("id").range(from, from + 999);
        if (error) throw error;
        items.push(...((data || []) as any[]).map((r) => ({ ...r, amount: Number(r.amount), recorded_amount: r.recorded_amount == null ? null : Number(r.recorded_amount) })));
        if (!data || data.length < 1000) break;
      }
      const { data: sync, error } = await fromExt("club_gateway_report_syncs")
        .select("last_synced_at, balance").eq("club_id", clubId).eq("provider", "stitch").maybeSingle();
      if (error) throw error;
      return { items, sync: (sync as Sync | null) ?? null };
    },
    enabled: !!clubId,
  });
  return data;
}

function describe(item: GatewayReportItem): { title: string; detail: string; action: string | null } {
  if (item.kind === "payment") {
    return {
      title: `Payment${item.payer_name ? ` · ${item.payer_name}` : ""}${item.reference ? ` · ${item.reference}` : ""}`,
      detail: "Stitch received this payment, but it is not in the books.",
      action: "Allocate",
    };
  }
  const payout = item.fee_type === "WITHDRAWAL";
  const short = feeShortfall(item);
  if (item.recorded_amount == null) {
    return {
      title: payout ? "Payout fee" : "Payment fee",
      detail: payout ? "Stitch charged this payout fee; it is not in the books yet." : "Stitch charged this fee; no matching fee is in the books.",
      action: `Post ${money(short)}`,
    };
  }
  return {
    title: payout ? "Payout fee" : "Payment fee",
    detail: `Stitch charged ${money(item.amount)}; the books show ${money(item.recorded_amount)}.`,
    action: short > 0 ? `Post the extra ${money(short)}` : `Take back ${money(-short)}`,
  };
}

export function GatewayReportSection({ clubId, canChange, journals, accountGroups }: {
  clubId: string; canChange: boolean; journals: GatewayJournal[]; accountGroups: AccountGroup[];
}) {
  const qc = useQueryClient();
  const { items, sync } = useGatewayReport(clubId);
  // Pilot: a club's first fetch is started by SquashHub; once fetched, its Treasurer can refresh it.
  const isSuperAdmin = useIsSuperAdmin();
  const canFetch = canChange && (isSuperAdmin || !!sync);
  const [fetching, setFetching] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [account, setAccount] = useState("");
  const [note, setNote] = useState("");
  const [showDone, setShowDone] = useState(false);

  const todo = useMemo(() => items.filter((i) => i.state === "new"), [items]);
  const done = useMemo(() => items.filter((i) => i.state !== "new"), [items]);
  const matched = useMemo(() => items.filter((i) => i.state === "matched"), [items]);
  const estimates = useMemo(() => (sync ? unmatchedFeeEstimates(journals, items, "stitch") : []), [sync, journals, items]);
  const refresh = () => qc.invalidateQueries({ queryKey: ["club-journal-entries", clubId] });
  const open = (p: Pending) => { setPending(p); setAccount(""); setNote(""); };

  const fetchReport = async () => {
    setFetching(true);
    try {
      const { data, error } = await supabase.functions.invoke("gateway-report-sync", { body: { club_id: clubId } });
      if (error) {
        const body = await (error as any).context?.json?.().catch(() => null);
        throw new Error(body?.error || error.message);
      }
      if ((data as any)?.error) throw new Error((data as any).error);
      toast.success(`Fetched ${(data as any).payments} payments and ${(data as any).fees} fees from Stitch`);
      refresh();
      qc.invalidateQueries({ queryKey: ["club-gateway-report-fetched", clubId] });
    } catch (e: any) {
      toast.error(e.message || "Could not fetch the Stitch report");
    } finally {
      setFetching(false);
    }
  };

  const postFee = async (item: GatewayReportItem) => {
    setBusy(true);
    try {
      const { error } = await rpcExt("admin_post_gateway_report_item", {
        _item_id: item.id, _account: null, _custom_account_id: null, _note: null, _request_id: crypto.randomUUID(),
      });
      if (error) throw error;
      toast.success("Fee posted at the amount Stitch charged");
      refresh();
    } catch (e: any) {
      toast.error(e.message || "Could not post the fee");
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    if (!pending) return;
    setBusy(true);
    try {
      if (pending.mode === "estimate") {
        const { error } = await rpcExt("admin_remove_estimated_payout_fee", { _club_id: clubId, _journal_ref: pending.journal.journal_ref, _note: note.trim() || null });
        if (error) throw error;
        toast.success("Estimated payout fee removed");
      } else if (pending.mode === "allocate") {
        const customId = account.startsWith("custom:") ? account.slice(7) : null;
        const { error } = await rpcExt("admin_post_gateway_report_item", {
          _item_id: pending.item.id, _account: customId ? null : account, _custom_account_id: customId,
          _note: note.trim(), _request_id: crypto.randomUUID(),
        });
        if (error) throw error;
        toast.success("Payment posted to the chosen account");
      } else {
        const { error } = await rpcExt("admin_resolve_gateway_report_item", { _item_id: pending.item.id, _action: pending.mode, _note: note.trim() || null });
        if (error) throw error;
        toast.success(pending.mode === "ignore" ? "Set aside" : "Posting undone");
      }
      setPending(null);
      refresh();
    } catch (e: any) {
      toast.error(e.message || "Could not save");
    } finally {
      setBusy(false);
    }
  };

  const restore = async (item: GatewayReportItem) => {
    setBusy(true);
    try {
      const { error } = await rpcExt("admin_resolve_gateway_report_item", { _item_id: item.id, _action: "restore", _note: null });
      if (error) throw error;
      refresh();
    } catch (e: any) {
      toast.error(e.message || "Could not bring it back");
    } finally {
      setBusy(false);
    }
  };

  const canSubmit = !pending ? false
    : pending.mode === "allocate" ? !!account && note.trim().length > 0
    : pending.mode === "ignore" ? note.trim().length > 0
    : true;

  return (
    <div className="border rounded-md p-2 space-y-1.5 text-xs" data-testid="gateway-report">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="font-semibold flex-1 sm:flex-none">Stitch's own report</span>
        <span className="text-[10px] text-muted-foreground order-last basis-full sm:order-none sm:basis-auto sm:flex-1 min-w-0">
          {sync
            ? <>Fetched {format(new Date(sync.last_synced_at), "dd MMM yyyy HH:mm")}{sync.balance != null && <> · Stitch holds <strong className="tabular-nums text-foreground">{money(Number(sync.balance))}</strong> now</>}</>
            : canFetch ? "Not fetched yet. Fetching only reads from Stitch; nothing is posted." : "Real fees from Stitch are not switched on for this club yet."}
        </span>
        {canFetch && (
          <Button type="button" size="sm" variant="outline" className="h-6 text-[11px] gap-1" disabled={fetching} onClick={fetchReport}>
            <RefreshCw className={`w-3 h-3 ${fetching ? "animate-spin" : ""}`} /> {fetching ? "Fetching…" : "Fetch from Stitch"}
          </Button>
        )}
      </div>

      {sync && (
        <p className="text-[10px] text-muted-foreground" data-testid="gateway-report-summary">
          {matched.filter((i) => i.kind === "payment").length} payments and {matched.filter((i) => i.kind === "fee").length} fees are already in the books and matched.
          {todo.length + estimates.length === 0 ? " Nothing needs the Treasurer." : ` ${todo.length + estimates.length} need the Treasurer.`}
        </p>
      )}

      {sync && (
        <div className="flex gap-2 flex-wrap">
          <Button type="button" size="sm" className="h-6 text-[11px]" variant={!showDone ? "default" : "outline"} onClick={() => setShowDone(false)}>Stitch to check ({todo.length + estimates.length})</Button>
          <Button type="button" size="sm" className="h-6 text-[11px]" variant={showDone ? "default" : "outline"} onClick={() => setShowDone(true)}>Stitch matched / posted ({done.length})</Button>
        </div>
      )}
      {!showDone && sync && todo.length + estimates.length === 0 && <p className="text-[10px] text-muted-foreground">No Stitch items waiting for allocation or fee correction.</p>}
      {!showDone && (todo.length > 0 || estimates.length > 0) && (
        <div className="divide-y border rounded-md" data-testid="gateway-report-todo">
          {todo.map((item) => {
            const d = describe(item);
            return (
              <div key={item.id} className="px-2 py-1.5 flex items-center gap-2 flex-wrap">
                <span className="text-muted-foreground w-[74px] shrink-0 text-[11px]">{when(item.occurred_at)}</span>
                <div className="flex-1 min-w-[140px]">
                  <p className="font-medium truncate">{d.title}</p>
                  <p className="text-[10px] text-amber-600">{d.detail}</p>
                </div>
                <span className="tabular-nums font-medium">{money(item.amount)}</span>
                {canChange && (
                  <span className="flex gap-1">
                    <Button type="button" size="sm" variant="outline" className="h-6 text-[11px]" disabled={busy}
                      onClick={() => (item.kind === "payment" ? open({ mode: "allocate", item }) : postFee(item))}>{d.action}</Button>
                    <Button type="button" size="sm" variant="ghost" className="h-6 text-[11px]" disabled={busy} onClick={() => open({ mode: "ignore", item })}>Set aside</Button>
                  </span>
                )}
              </div>
            );
          })}
          {estimates.map((j) => (
            <div key={j.journal_ref} className="px-2 py-1.5 flex items-center gap-2 flex-wrap">
              <span className="text-muted-foreground w-[74px] shrink-0 text-[11px]">{format(new Date(j.created_at), "dd MMM yyyy")}</span>
              <div className="flex-1 min-w-[140px]">
                <p className="font-medium truncate">Estimated payout fee</p>
                <p className="text-[10px] text-amber-600">Booked from the calendar; Stitch reports no payout fee near this date.</p>
              </div>
              <span className="tabular-nums font-medium">{money(-Number(j.net_bank))}</span>
              {canChange && <Button type="button" size="sm" variant="outline" className="h-6 text-[11px]" disabled={busy} onClick={() => open({ mode: "estimate", journal: j })}>Remove</Button>}
            </div>
          ))}
        </div>
      )}

      {showDone && (
        <div>
          <p className="text-[10px] text-muted-foreground">Matched means Stitch agrees with an entry already in the books; posted means an item was added from this report. Neither replaces checking the bank deposit. Set-aside items remain labelled below.</p>
          {done.length === 0 && <p className="text-[10px] text-muted-foreground">No matched, posted or set-aside Stitch items yet.</p>}
            <div className="mt-1 space-y-0.5 max-h-64 overflow-y-auto" data-testid="gateway-report-done">
              {done.map((item) => (
                <div key={item.id} className="flex items-center gap-2 text-[11px] flex-wrap">
                  <span className="text-muted-foreground w-[74px] shrink-0">{when(item.occurred_at)}</span>
                  <span className="flex-1 min-w-[120px] truncate">
                    {describe(item).title} · {item.state === "matched" ? "matched to the books" : item.state === "posted" ? "posted" : "set aside"}{item.actor_name ? ` by ${item.actor_name}` : ""}{item.note ? ` · ${item.note}` : ""}
                  </span>
                  <span className="tabular-nums">{money(item.amount)}</span>
                  {canChange && item.state !== "matched" && (item.state === "posted"
                    ? <Button type="button" size="sm" variant="ghost" className="h-6 text-[11px]" disabled={busy} onClick={() => open({ mode: "unpost", item })}>Undo</Button>
                    : <Button type="button" size="sm" variant="ghost" className="h-6 text-[11px]" disabled={busy} onClick={() => restore(item)}>Bring back</Button>)}
                </div>
              ))}
            </div>
        </div>
      )}

      {pending && (
        <Dialog open onOpenChange={(o) => { if (!o && !busy) setPending(null); }}>
          <DialogContent className="max-w-md w-[calc(100vw-1rem)]">
            <DialogHeader>
              <DialogTitle className="text-base">
                {pending.mode === "allocate" ? "Allocate this payment" : pending.mode === "ignore" ? "Set this item aside" : pending.mode === "unpost" ? "Undo this posting" : "Remove the estimated payout fee"}
              </DialogTitle>
              <DialogDescription>
                {pending.mode === "estimate"
                  ? `${format(new Date(pending.journal.created_at), "dd MMM yyyy")} · ${money(-Number(pending.journal.net_bank))}. The removal is kept in the ledger history.`
                  : `${when(pending.item.occurred_at)} · ${describe(pending.item).title} · ${money(pending.item.amount)}.`}
                {pending.mode === "allocate" && " The money goes into Bank and the account you choose, once. No member account is changed."}
                {pending.mode === "ignore" && " Nothing is posted."}
                {pending.mode === "unpost" && " The entry posted from this list is removed and the item returns to the list."}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              {pending.mode === "allocate" && (
                <div>
                  <Label className="text-[10px] text-muted-foreground">Account</Label>
                  <Select value={account} onValueChange={setAccount}>
                    <SelectTrigger className="h-8 text-xs" aria-label="Account for this payment"><SelectValue placeholder="Choose an account" /></SelectTrigger>
                    <SelectContent className="max-h-72">
                      {accountGroups.filter((g) => g.options.length > 0).map((g) => (
                        <SelectGroup key={g.heading}>
                          <SelectLabel className="text-[10px]">{g.heading}</SelectLabel>
                          {g.options.filter((o) => o.value !== "member_credits").map((o) => <SelectItem key={o.value} value={o.value} className="text-xs">{o.label}</SelectItem>)}
                        </SelectGroup>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div>
                <Label htmlFor="gateway-report-note" className="text-[10px] text-muted-foreground">
                  {pending.mode === "allocate" ? "What was this payment for? (required)" : pending.mode === "ignore" ? "Why is it set aside? (required)" : "Note (optional)"}
                </Label>
                <Input id="gateway-report-note" className="h-8 text-xs" value={note} onChange={(e) => setNote(e.target.value)} />
              </div>
            </div>
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" disabled={busy} onClick={() => setPending(null)}>Cancel</Button>
              <Button type="button" disabled={busy || !canSubmit} onClick={submit}>
                {busy ? "Saving…" : pending.mode === "allocate" ? "Post payment" : pending.mode === "ignore" ? "Set aside" : pending.mode === "unpost" ? "Undo posting" : "Remove estimate"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
