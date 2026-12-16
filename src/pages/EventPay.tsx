import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SEO } from "@/components/SEO";
import { supabase } from "@/integrations/supabase/client";
import {
  guestBalanceLabel, guestBookRunning, guestBookSummary, guestPayAmount, guestPaymentMethodLabel,
  suggestedGuestPayAmount, type GuestBookLine,
} from "@/lib/events/guest-record-book";

type View = {
  state: "ok" | "invalid"; guest_name?: string; home_club_name?: string; club_name?: string; organiser_name?: string;
  can_pay?: boolean; min_amount?: number; max_amount?: number; lines?: GuestBookLine[];
};

const money = (n: number) => `R${(Number(n) || 0).toFixed(2)}`;
const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-ZA", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Johannesburg" });

/** Private page for a visiting event player (no login): his light-fee balance with the organiser and online payment. */
export default function EventPay() {
  const { token = "" } = useParams();
  const [view, setView] = useState<View | null>(null);
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const touched = useRef(false);

  useEffect(() => {
    let cancelled = false;
    let tries = 0;
    let timer: number | undefined;
    const load = () => (supabase.rpc as any)("event_guest_pay_view", { p_token: token }).then(({ data, error }: any) => {
      if (cancelled) return;
      setView(error ? { state: "invalid" } : (data as View));
      // An online payment is confirmed in the background; refresh a few times so it appears after returning.
      if (!error && data?.state === "ok" && ++tries < 8) timer = window.setTimeout(load, 8000);
    });
    load();
    return () => { cancelled = true; if (timer) window.clearTimeout(timer); };
  }, [token]);

  const lines = useMemo(() => view?.lines ?? [], [view]);
  const sum = useMemo(() => guestBookSummary(lines), [lines]);
  useEffect(() => {
    if (view?.state === "ok" && !touched.current) setAmount(suggestedGuestPayAmount(sum.balance, view.min_amount ?? 10).toFixed(2));
  }, [view, sum.balance]);

  async function pay() {
    const value = guestPayAmount(amount);
    if (value === null) { setError(`Enter an amount between ${money(view?.min_amount ?? 10)} and ${money(view?.max_amount ?? 2000)}.`); return; }
    setBusy(true); setError("");
    const { data, error } = await supabase.functions.invoke("stitch-create-payment", {
      body: { guest_pay_token: token, amount: value, method: "card", return_url: window.location.href.split("?")[0] },
    });
    if (error || !data?.redirect_url) {
      setBusy(false);
      setError(/not configured/i.test(String(data?.error || ""))
        ? "Online payment is not set up at this club. Please pay the organiser directly."
        : String(data?.error || "The secure payment page could not be opened. Please try again in a moment."));
      return;
    }
    window.location.assign(String(data.redirect_url));
  }

  return <main className="min-h-screen bg-background text-foreground px-4 py-12">
    <SEO title="Event light fees" noIndex />
    <div className="max-w-xl mx-auto space-y-6">
      {!view ? <Loader2 aria-label="Loading" className="w-6 h-6 animate-spin text-primary" /> : view.state !== "ok" ? <>
        <h1 className="text-xl font-semibold">This link is no longer available</h1>
        <p className="text-sm text-muted-foreground">Please ask the event organiser for a new link.</p>
      </> : <>
        <header className="space-y-1">
          <p className="text-sm font-semibold text-primary">{view.club_name}</p>
          <h1 className="text-2xl font-semibold">{view.guest_name}</h1>
          <p className="text-sm text-muted-foreground">Your court light fees for events organised by {view.organiser_name || "the organiser"}.</p>
        </header>
        <p className={`text-xl font-semibold ${sum.balance < 0 ? "text-destructive" : ""}`} data-testid="event-pay-balance">{guestBalanceLabel(sum.balance, money)}</p>
        {lines.length === 0 ? <p className="text-sm text-muted-foreground">Nothing recorded yet.</p> : (
          <div className="rounded-lg bg-muted/50 p-3 space-y-1.5">
            {guestBookRunning(lines).map((l) => (
              <div key={`${l.kind}-${l.id}`} className="flex items-center justify-between gap-3 text-sm">
                <span className="min-w-0 break-words">{day(l.date)} · {l.kind === "payment" ? `Paid (${guestPaymentMethodLabel(l.method)})` : `Light fees – ${l.label || "Event"}`}</span>
                <span className="shrink-0 font-medium">{l.kind === "payment" ? "+" : "−"}{money(l.amount)}</span>
              </div>
            ))}
            <p className="text-xs text-muted-foreground pt-1.5 border-t">Paid {money(sum.paid)} · Used {money(sum.used)} · Balance {money(sum.balance)}</p>
          </div>
        )}
        {view.can_pay ? (
          <div className="space-y-2">
            <Label htmlFor="event-pay-amount">Amount to pay</Label>
            <div className="flex flex-wrap gap-3">
              <Input id="event-pay-amount" inputMode="decimal" className="w-36" value={amount}
                onChange={(e) => { touched.current = true; setAmount(e.target.value); }} />
              <Button disabled={busy} onClick={pay}>{busy ? "Opening…" : "Pay by card"}</Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Your payment goes to {view.club_name} and is credited to {view.organiser_name || "the organiser"}'s account there. It shows here once the bank confirms it, usually within a few minutes. You may pay more than you owe to keep credit for later events.
            </p>
          </div>
        ) : <p className="text-sm text-muted-foreground">Online payment is not available for this organiser. Please pay the organiser directly.</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </>}
    </div>
  </main>;
}
