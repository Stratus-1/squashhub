import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import { Loader2, RefreshCw, Send, Search, Eye, Trash2, Upload, Archive } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { InvoicePreviewDialog } from "./InvoicePreviewDialog";
import { GenerateInvoicesDialog } from "./GenerateInvoicesDialog";
import { ImportLeagueFeesDialog } from "./ImportLeagueFeesDialog";
import { chunkInvoiceIds, deletableRenewalInvoiceIds, splitRenewalInvoiceBatches } from "@/lib/finance/renewal-invoice-batches";

interface Props { clubId: string }

type Filter = "all" | "pending" | "sent" | "paid";
type InvoiceSection = "new" | "archive";

export function RenewalInvoicesTab({ clubId }: Props) {
  const qc = useQueryClient();
  const [section, setSection] = useState<InvoiceSection>("new");
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [genOpen, setGenOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["renewal-invoices", clubId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("club_member_fee_payments")
        .select(`
          id, fee_label, amount, paid, season_year,
          invoice_number, invoice_due_date, invoice_send_date,
          invoice_issued_at, invoice_email_sent_at, invoice_email_status,
          invoice_batch_id,
          club_members!club_member_fee_payments_club_member_id_fkey!inner ( id, name, club_id )
        `)
        .eq("fee_type", "renewal")
        .eq("club_members.club_id", clubId)
        .not("invoice_number", "is", null)
        .order("invoice_due_date", { ascending: true })
        .limit(2000);
      if (error) throw error;
      return data || [];
    },
  });

  const { data: latestBatch = null, isLoading: batchLoading } = useQuery({
    queryKey: ["renewal-invoice-latest-batch", clubId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("club_renewal_invoice_batches")
        .select("id, created_at")
        .eq("club_id", clubId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const { newInvoices, archivedInvoices } = useMemo(
    () => splitRenewalInvoiceBatches(rows as any[], latestBatch?.id || null),
    [rows, latestBatch?.id],
  );
  const sectionRows = section === "new" ? newInvoices : archivedInvoices;
  const deletableIds = useMemo(() => deletableRenewalInvoiceIds(newInvoices), [newInvoices]);
  const sendableIds = useMemo(() => deletableRenewalInvoiceIds(sectionRows), [sectionRows]);

  const invalidateInvoices = () => {
    qc.invalidateQueries({ queryKey: ["renewal-invoices", clubId] });
    qc.invalidateQueries({ queryKey: ["renewal-invoice-latest-batch", clubId] });
  };

  const generate = useMutation({
    mutationFn: async (sel: { categoryIds: string[]; leagueAssocIds: string[]; nationalBodyIds: string[] }) => {
      const { data, error } = await supabase.rpc("generate_member_renewal_invoices", {
        p_club_id: clubId,
        p_category_ids: sel.categoryIds.length > 0 ? sel.categoryIds : null,
        p_league_assoc_ids: sel.leagueAssocIds.length > 0 ? sel.leagueAssocIds : null,
        p_national_body_ids: sel.nationalBodyIds.length > 0 ? sel.nationalBodyIds : null,
      } as any);
      if (error) throw error;
      return data as { created: number; updated: number; skipped_paid: number; skipped_sent: number; batch_id: string | null };
    },
    onSuccess: (d) => {
      toast.success(`Invoices: ${d.created} created, ${d.updated} updated, ${d.skipped_paid} paid, ${d.skipped_sent} already sent`);
      setSection("new");
      invalidateInvoices();
      setGenOpen(false);
    },
    onError: (e: any) => toast.error(e.message || "Failed to generate invoices"),
  });

  const deleteBatch = useMutation({
    mutationFn: async () => {
      if (!latestBatch?.id) throw new Error("There is no new invoice batch to delete");
      const { data, error } = await supabase.rpc("delete_renewal_invoice_batch", {
        p_batch_id: latestBatch.id,
      });
      if (error) throw error;
      return data as { deleted: number; kept: number };
    },
    onSuccess: (d) => {
      toast.success(
        `Deleted ${d.deleted} new invoice${d.deleted === 1 ? "" : "s"}` +
        (d.kept ? `; ${d.kept} sent or paid invoice${d.kept === 1 ? " was" : "s were"} kept` : ""),
      );
      invalidateInvoices();
    },
    onError: (e: any) => toast.error(e.message || "Failed to delete new invoices"),
  });

  const sendNow = async (id: string) => {
    setSendingId(id);
    try {
      const { data, error } = await supabase.functions.invoke("send-renewal-invoices", { body: { ids: [id] } });
      if (error) throw error;
      const r = data as any;
      if (r.sent) toast.success("Invoice email sent");
      else if (r.failed) toast.error("Failed to send invoice");
      else toast.message("Nothing to send");
      qc.invalidateQueries({ queryKey: ["renewal-invoices", clubId] });
    } catch (e: any) {
      toast.error(e.message || "Send failed");
    } finally {
      setSendingId(null);
    }
  };

  const [sendingAll, setSendingAll] = useState(false);
  const [sendProgress, setSendProgress] = useState<{ done: number; total: number } | null>(null);
  const sendAll = async () => {
    const ids = sendableIds;
    if (!ids.length) return;
    setSendingAll(true);
    setSendProgress({ done: 0, total: ids.length });
    let sent = 0, failed = 0, skipped = 0, stopped = 0, waiting = 0;
    // Small groups keep each request short; a group that fails is tried once more
    // and never stops the rest of the run. Already-sent invoices are skipped by the sender.
    const groups = chunkInvoiceIds(ids);
    try {
      for (const group of groups) {
        let r: any = null;
        for (let attempt = 0; attempt < 2 && !r; attempt++) {
          try {
            const { data, error } = await supabase.functions.invoke("send-renewal-invoices", { body: { ids: group } });
            if (error) throw error;
            r = data;
          } catch {
            if (attempt === 0) await new Promise((res) => setTimeout(res, 4000));
          }
        }
        if (r) { sent += r.sent || 0; failed += r.failed || 0; skipped += r.skipped || 0; waiting += r.waiting || 0; }
        else stopped += group.length;
        setSendProgress((p) => (p ? { ...p, done: Math.min(p.total, p.done + group.length) } : p));
      }
      const summary = `Sent ${sent}${failed ? `, ${failed} failed` : ""}${waiting ? `, ${waiting} waiting for the club's hourly email limit – they go out automatically over the next hours` : ""}${skipped ? `, ${skipped} skipped (no email)` : ""}${stopped ? `, ${stopped} not confirmed – check the list and send again` : ""}`;
      if (failed || stopped) toast.warning(summary); else toast.success(summary);
    } finally {
      setSendingAll(false);
      setSendProgress(null);
      qc.invalidateQueries({ queryKey: ["renewal-invoices", clubId] });
    }
  };

  const sendTest = async (id: string) => {
    const email = window.prompt("Send a test copy of this invoice to which email? (The member is not charged or emailed.)");
    if (!email) return;
    const { data, error } = await supabase.functions.invoke("send-renewal-invoices", { body: { ids: [id], test_email: email } });
    if (error || !(data as any)?.sent) toast.error("Test email failed");
    else toast.success(`Test invoice sent to ${email}`);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sectionRows.filter((r: any) => {
      if (filter === "paid" && !r.paid) return false;
      if (filter === "sent" && !r.invoice_email_sent_at) return false;
      if (filter === "pending" && (r.paid || r.invoice_email_sent_at)) return false;
      if (q) {
        const name = r.club_members?.name?.toLowerCase() || "";
        const inv = r.invoice_number?.toLowerCase() || "";
        const lab = r.fee_label?.toLowerCase() || "";
        if (!name.includes(q) && !inv.includes(q) && !lab.includes(q)) return false;
      }
      return true;
    });
  }, [sectionRows, filter, search]);

  const stats = useMemo(() => ({
    total: sectionRows.length,
    pending: sendableIds.length,
    sent: sectionRows.filter((r: any) => r.invoice_email_sent_at || (r.paid && r.invoice_issued_at)).length,
    paid: sectionRows.filter((r: any) => r.paid).length,
  }), [sectionRows, sendableIds]);

  const fmtAmt = (n: number) => `R ${Number(n || 0).toFixed(2)}`;
  const fmtDate = (d: string | null) => d ? new Date(d).toLocaleDateString("en-ZA", { day: "2-digit", month: "short", year: "numeric" }) : "—";
  const fmtDateTime = (d: string) => new Date(d).toLocaleString("en-ZA", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

  return (
    <div className="space-y-3 mt-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <h3 className="text-sm font-semibold">Annual Renewals</h3>
          <p className="text-[11px] text-muted-foreground">
            Generate next-cycle membership invoices. The newest run stays separate so it can be reviewed or deleted safely.
          </p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" className="gap-1.5 h-8" onClick={() => setImportOpen(true)}>
            <Upload className="w-3.5 h-3.5" /> Import league fees
          </Button>
          <Button size="sm" onClick={() => setGenOpen(true)} disabled={generate.isPending} className="gap-1.5 h-8">
            {generate.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            Generate / Regenerate Invoices
          </Button>
        </div>
      </div>

      <div className="flex gap-1 border-b">
        <Button size="sm" variant={section === "new" ? "default" : "ghost"} className="h-8 text-[11px] rounded-b-none"
          onClick={() => setSection("new")}>
          New invoices ({newInvoices.length})
        </Button>
        <Button size="sm" variant={section === "archive" ? "default" : "ghost"} className="h-8 text-[11px] rounded-b-none gap-1.5"
          onClick={() => setSection("archive")}>
          <Archive className="w-3 h-3" /> Archive ({archivedInvoices.length})
        </Button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        <StatChip label={section === "new" ? "New invoices" : "Archived invoices"} value={stats.total} />
        <StatChip label="Pending send" value={stats.pending} />
        <StatChip label="Sent" value={stats.sent} />
        <StatChip label="Paid" value={stats.paid} />
      </div>

      <Card className="p-3 space-y-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="text-[11px] text-muted-foreground">
            {section === "new" ? (
              latestBatch
                ? <>Latest generation: <strong className="text-foreground">{fmtDateTime(latestBatch.created_at)}</strong>. Older invoices are in Archive.</>
                : "No generated batch yet. Existing invoices are safely kept in Archive."
            ) : (
              "Older invoice batches and all invoices from before batching are kept here."
            )}
          </div>
          <div className="flex gap-2">
            {section === "new" && (
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button size="sm" variant="outline" className="gap-1.5 h-8 text-destructive hover:text-destructive"
                    disabled={deleteBatch.isPending || deletableIds.length === 0}>
                    {deleteBatch.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                    Delete new invoices ({deletableIds.length})
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Delete the newest unsent invoices?</AlertDialogTitle>
                    <AlertDialogDescription>
                      This permanently deletes <strong>{deletableIds.length}</strong> unsent, unpaid invoice{deletableIds.length === 1 ? "" : "s"} from the latest generation only.
                      Paid and already-sent invoices are kept, and every invoice in Archive is untouched.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                      onClick={() => deleteBatch.mutate()}>
                      Delete {deletableIds.length} new invoice{deletableIds.length === 1 ? "" : "s"}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            )}
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button size="sm" variant="outline" className="gap-1.5 h-8" disabled={sendingAll || sendableIds.length === 0}>
                  {sendingAll ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  {sendProgress ? `Sending ${sendProgress.done} of ${sendProgress.total}…` : `Send all ${section === "new" ? "new" : "archived"} (${sendableIds.length})`}
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Send all {section === "new" ? "new" : "archived"} pending invoices?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This emails <strong>{sendableIds.length}</strong> invoice{sendableIds.length === 1 ? "" : "s"} from {section === "new" ? "the latest generation" : "Archive"} and adds each amount to the member's account. Members without an email address are skipped.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={sendAll}>Send all</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 flex-wrap border-t pt-2">
          <div className="flex gap-1">
            {(["all", "pending", "sent", "paid"] as Filter[]).map((f) => (
              <Button key={f} size="sm" variant={filter === f ? "default" : "outline"} className="h-7 text-[11px] capitalize"
                onClick={() => setFilter(f)}>
                {f === "pending" ? "Pending send" : f}
              </Button>
            ))}
          </div>
          <div className="relative">
            <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-muted-foreground" />
            <Input className="h-7 text-xs pl-7 w-56" placeholder="Search member / invoice…"
              value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
        </div>

        {isLoading || batchLoading ? (
          <div className="flex justify-center p-6"><Loader2 className="w-5 h-5 animate-spin" /></div>
        ) : filtered.length === 0 ? (
          <p className="text-xs text-muted-foreground text-center py-8">
            {section === "new"
              ? <>No newly generated invoices. Click <strong>Generate / Regenerate Invoices</strong> to create a new batch.</>
              : "No archived invoices match this view."}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-[11px]">Member</TableHead>
                  <TableHead className="text-[11px]">Item</TableHead>
                  <TableHead className="text-[11px] text-right">Amount</TableHead>
                  <TableHead className="text-[11px]">Invoice #</TableHead>
                  <TableHead className="text-[11px]">Send</TableHead>
                  <TableHead className="text-[11px]">Due</TableHead>
                  <TableHead className="text-[11px]">Status</TableHead>
                  <TableHead className="text-[11px] text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((r: any) => {
                  const status = r.paid ? "Paid" : r.invoice_email_sent_at ? "Sent" : r.invoice_email_status === "failed" ? "Failed" : "Pending";
                  const variant: any = r.paid ? "default" : status === "Sent" ? "secondary" : status === "Failed" ? "destructive" : "outline";
                  return (
                    <TableRow key={r.id}>
                      <TableCell className="text-xs">{r.club_members?.name || "—"}</TableCell>
                      <TableCell className="text-xs">{r.fee_label}</TableCell>
                      <TableCell className="text-xs text-right font-mono">{fmtAmt(r.amount)}</TableCell>
                      <TableCell className="text-xs font-mono">{r.invoice_number}</TableCell>
                      <TableCell className="text-xs">{fmtDate(r.invoice_send_date)}</TableCell>
                      <TableCell className="text-xs">{fmtDate(r.invoice_due_date)}</TableCell>
                      <TableCell><Badge variant={variant} className="text-[10px]">{status}</Badge></TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button size="sm" variant="ghost" className="h-7 text-[11px] gap-1"
                            onClick={() => setPreviewId(r.id)}>
                            <Eye className="w-3 h-3" /> Preview
                          </Button>
                          {!r.paid && !r.invoice_email_sent_at && (
                            <Button size="sm" variant="ghost" className="h-7 text-[11px]" onClick={() => sendTest(r.id)}>
                              Send test
                            </Button>
                          )}
                          {!r.paid && !r.invoice_email_sent_at && (
                            <Button size="sm" variant="outline" className="h-7 text-[11px] gap-1"
                              disabled={sendingId === r.id} onClick={() => sendNow(r.id)}>
                              {sendingId === r.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3" />}
                              Send now
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>

      <InvoicePreviewDialog invoiceId={previewId} onClose={() => setPreviewId(null)} />
      <ImportLeagueFeesDialog open={importOpen} clubId={clubId} onClose={() => setImportOpen(false)}
        onDone={() => { setSection("archive"); invalidateInvoices(); }} />
      <GenerateInvoicesDialog
        open={genOpen}
        clubId={clubId}
        onClose={() => setGenOpen(false)}
        onConfirm={(sel) => generate.mutate(sel)}
        isPending={generate.isPending}
      />
    </div>
  );
}

function StatChip({ label, value }: { label: string; value: number }) {
  return (
    <Card className="p-2.5">
      <p className="text-[10px] text-muted-foreground uppercase tracking-wide">{label}</p>
      <p className="text-lg font-semibold">{value}</p>
    </Card>
  );
}
