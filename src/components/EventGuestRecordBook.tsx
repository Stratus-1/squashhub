import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { toast } from "sonner";
import { ChevronDown, ChevronRight, Link2, MessageCircle, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useClubCurrency } from "@/hooks/use-currency";
import { GUEST_PAYMENT_METHODS, guestBalanceLabel, guestBookRunning, guestBookSummary, guestPayUrl, guestPaymentMethodLabel, type GuestBookLine } from "@/lib/events/guest-record-book";

const rpc = (name: string, args: Record<string, unknown>) => (supabase.rpc as any)(name, args);

interface BookPlayer { guest_member_id: string; name: string; club_name: string; paid_by_name?: string | null; lines: GuestBookLine[] }
interface Book { organiser: boolean; can_edit: boolean; players: BookPlayer[] }

const day = (d: string) => format(new Date(`${d}T12:00:00`), "EEE d MMM yyyy");
const today = () => format(new Date(), "yyyy-MM-dd");

/** Event page, organiser only (Super Admin may view): what each visiting player paid the organiser and used in light fees. */
export function EventGuestRecordBook({ eventId }: { eventId: string | undefined }) {
  const { format: fmtMoney } = useClubCurrency();
  const money = (n: number) => fmtMoney(n, 2);
  const queryClient = useQueryClient();
  const [open, setOpen] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [paidOn, setPaidOn] = useState(today());
  const [method, setMethod] = useState<"cash" | "eft" | "other">("cash");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const { data: book } = useQuery({
    queryKey: ["event-guest-record-book", eventId],
    queryFn: async () => {
      const { data, error } = await rpc("event_guest_ledger", { _event_id: eventId });
      if (error) return null;
      return data as Book;
    },
    enabled: !!eventId,
  });

  if (!book?.organiser || book.players.length === 0) return null;
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["event-guest-record-book", eventId] });

  function toggle(id: string) {
    setOpen(open === id ? null : id);
    setAmount(""); setNote(""); setPaidOn(today()); setMethod("cash");
  }

  async function addPayment(p: BookPlayer) {
    const value = Number(amount.replace(",", "."));
    if (!(value > 0)) { toast.error("Enter an amount above zero"); return; }
    setBusy(true);
    try {
      const { error } = await rpc("event_guest_payment_add", {
        _event_id: eventId, _guest_member_id: p.guest_member_id, _amount: value, _paid_on: paidOn || today(), _method: method, _note: note || null,
      });
      if (error) throw error;
      toast.success(`${money(value)} recorded for ${p.name}`);
      setAmount(""); setNote("");
      refresh();
    } catch (e: any) {
      toast.error(e?.message || "The payment could not be recorded");
    } finally {
      setBusy(false);
    }
  }

  /** The player's private page: his balance and a button to pay online into the organiser's account. */
  async function payLink(p: BookPlayer, how: "copy" | "whatsapp") {
    const { data, error } = await rpc("event_guest_pay_link", { _event_id: eventId, _guest_member_id: p.guest_member_id });
    if (error || !data?.token) { toast.error(error?.message || "The payment link could not be created"); return; }
    const url = guestPayUrl(data.subdomain, data.token);
    if (how === "whatsapp") {
      const text = `Hi ${p.name.split(" ")[0]}, here is your light-fee balance for our squash events. You can see it and pay online here: ${url}`;
      window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
      return;
    }
    try { await navigator.clipboard.writeText(url); toast.success(`Payment link for ${p.name} copied`); }
    catch { window.prompt("Copy this payment link", url); }
  }

  async function removePayment(id: string) {
    if (!window.confirm("Remove this payment from the record?")) return;
    const { error } = await rpc("event_guest_payment_remove", { _payment_id: id });
    if (error) { toast.error(error.message || "The payment could not be removed"); return; }
    refresh();
  }

  return (
    <Card className="p-4" data-testid="event-guest-record-book">
      <p className="text-sm font-semibold font-heading">Visiting players' record book</p>
      <p className="text-[11px] text-muted-foreground mt-0.5">
        Your own record of what visiting players paid you and used in light fees, across all your events. Only you can see it. Payments you type in change no member account or club books; an online payment from a player's link lands on your own member account.
        {!book.can_edit ? " You are viewing the organiser's record as Super Admin." : ""}
      </p>
      <div className="mt-2 divide-y">
        {book.players.map((p) => {
          const sum = guestBookSummary(p.lines);
          const isOpen = open === p.guest_member_id;
          return (
            <div key={p.guest_member_id} className="py-1.5">
              <button type="button" className="w-full flex items-center justify-between gap-2 text-left text-xs" onClick={() => toggle(p.guest_member_id)} aria-expanded={isOpen}>
                <span className="min-w-0 break-words flex items-center gap-1">
                  {isOpen ? <ChevronDown className="w-3.5 h-3.5 shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 shrink-0" />}
                  <span>{p.name} <span className="text-muted-foreground">– {p.club_name}{p.paid_by_name ? ` · light fees paid by ${p.paid_by_name}` : ""}</span></span>
                </span>
                <span className={`shrink-0 font-medium ${sum.balance < 0 ? "text-destructive" : ""}`} data-testid="guest-book-balance">{guestBalanceLabel(sum.balance, money)}</span>
              </button>
              {isOpen && (
                <div className="mt-2 ml-4 space-y-2">
                  {p.lines.length === 0 ? (
                    <p className="text-[11px] text-muted-foreground">Nothing recorded yet.</p>
                  ) : (
                    <div className="rounded-lg bg-muted/50 p-2 space-y-1">
                      {guestBookRunning(p.lines).map((l) => (
                        <div key={`${l.kind}-${l.id}`} className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="min-w-0 break-words">
                            {day(l.date)} · {l.kind === "payment"
                              ? `Paid (${guestPaymentMethodLabel(l.method)})${l.note && l.method !== "card" ? ` – ${l.note}` : ""}`
                              : `Light fees – ${l.label || "Event"}`}
                          </span>
                          <span className="shrink-0 flex items-center gap-2">
                            <span className="font-medium">{l.kind === "payment" ? "+" : "−"}{money(l.amount)}</span>
                            <span className="text-muted-foreground w-20 text-right">{money(l.balance)}</span>
                            {l.kind === "payment" && l.method !== "card" && book.can_edit ? (
                              <button type="button" aria-label="Remove payment" className="rounded p-0.5 hover:bg-background" onClick={() => removePayment(l.id)}>
                                <Trash2 className="w-3 h-3" />
                              </button>
                            ) : null}
                          </span>
                        </div>
                      ))}
                      <p className="text-[11px] text-muted-foreground pt-1 border-t">Paid {money(sum.paid)} · Used {money(sum.used)} · Balance {money(sum.balance)}</p>
                    </div>
                  )}
                  {book.can_edit && (
                    <div className="flex flex-wrap items-center gap-2">
                      <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={() => payLink(p, "whatsapp")}>
                        <MessageCircle className="w-3 h-3 mr-1" />Send payment link by WhatsApp
                      </Button>
                      <Button type="button" size="sm" variant="ghost" className="h-7 text-xs" onClick={() => payLink(p, "copy")}>
                        <Link2 className="w-3 h-3 mr-1" />Copy payment link
                      </Button>
                      <span className="text-[11px] text-muted-foreground basis-full">The link shows this player his balance and lets him pay by card into your member account. No login needed.</span>
                    </div>
                  )}
                  {book.can_edit && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 items-end">
                      <div>
                        <Label className="text-[11px]" htmlFor={`gb-amount-${p.guest_member_id}`}>Amount received</Label>
                        <Input id={`gb-amount-${p.guest_member_id}`} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="100" className="h-7 text-xs" />
                      </div>
                      <div>
                        <Label className="text-[11px]" htmlFor={`gb-date-${p.guest_member_id}`}>Date</Label>
                        <Input id={`gb-date-${p.guest_member_id}`} type="date" value={paidOn} max={today()} onChange={(e) => setPaidOn(e.target.value)} className="h-7 text-xs" />
                      </div>
                      <div>
                        <Label className="text-[11px]" htmlFor={`gb-method-${p.guest_member_id}`}>Paid by</Label>
                        <select id={`gb-method-${p.guest_member_id}`} value={method} onChange={(e) => setMethod(e.target.value as any)} className="h-7 w-full rounded-md border border-input bg-background px-2 text-xs">
                          {GUEST_PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                        </select>
                      </div>
                      <Button size="sm" className="h-7" disabled={busy} onClick={() => addPayment(p)}>Record payment</Button>
                      <div className="col-span-2 sm:col-span-4">
                        <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="Note (optional)" aria-label="Note" className="h-7 text-xs" />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Card>
  );
}
