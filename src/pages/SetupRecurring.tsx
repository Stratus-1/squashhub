import { useEffect, useMemo, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

type Choice = { months: number; monthly: number };
type Context = {
  member_name: string; club_name: string; fee_label: string; invoice_number: string | null;
  amount: number; recurring_total?: number; currency: string; gateway: string; choices: Choice[];
};

const money = (n: number) => `R${Number(n).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

async function failureText(error: unknown): Promise<string> {
  if (error instanceof FunctionsHttpError) {
    try { const j = await error.context.json(); if (j?.error) return String(j.error); } catch { /* fall through */ }
  }
  return "Something went wrong. Please try again in a moment.";
}

// Landing page for the invoice email's "Set up recurring payment" button. No sign-in:
// the private link identifies one invoice, and the server decides the member, the fee
// and the monthly amount. This page only collects the period and the day of the month.
export default function SetupRecurring() {
  const [params] = useSearchParams();
  const { pathname } = useLocation();
  const done = pathname.replace(/\/+$/, "").endsWith("/done");
  const link = useMemo(() => ({
    invoice_id: params.get("i") || "", invoice_exp: Number(params.get("e") || 0), invoice_token: params.get("t") || "",
  }), [params]);

  const [ctx, setCtx] = useState<Context | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [months, setMonths] = useState<number | null>(null);
  const [day, setDay] = useState("1");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (done) return;
    let cancelled = false;
    void (async () => {
      const { data, error } = await supabase.functions.invoke("invoice-recurring", { body: link });
      if (cancelled) return;
      if (error || !data?.choices) { setError(await failureText(error)); return; }
      setCtx(data as Context);
      const list = (data as Context).choices.map((c) => c.months);
      setMonths(list.includes(6) ? 6 : list[list.length - 1] ?? null);
    })();
    return () => { cancelled = true; };
  }, [done, link]);

  const chosen = ctx?.choices.find((c) => c.months === months) || null;

  async function submit() {
    if (!ctx || !chosen) return;
    const d = Math.round(Number(day));
    if (!(d >= 1 && d <= 31)) { setError("Choose a day of the month between 1 and 31."); return; }
    setBusy(true);
    setError(null);
    const fn = ctx.gateway === "payfast" ? "payfast-create-mandate" : "stitch-create-mandate";
    const { data, error } = await supabase.functions.invoke(fn, { body: { ...link, months: chosen.months, debit_day: d } });
    const url = (data as any)?.auth_url || (data as any)?.redirect_url;
    if (error || !url) {
      setError(error ? await failureText(error) : String((data as any)?.error || "The secure card page could not be opened. Please try again."));
      setBusy(false);
      return;
    }
    window.location.assign(url);
  }

  return (
    <main className="min-h-screen bg-background text-foreground flex items-center justify-center p-6">
      <div className="max-w-md w-full rounded-lg border border-border bg-card p-6 space-y-4">
        {done ? (
          <>
            <h1 className="text-xl font-semibold text-center">Thank you</h1>
            <p className="text-sm text-muted-foreground text-center">
              If you completed the card step, the monthly payment is being confirmed by the bank. It shows on the
              member's My Account in SquashHub once confirmed. You can close this page.
            </p>
          </>
        ) : !ctx ? (
          <>
            <h1 className="text-xl font-semibold text-center">Set up recurring payment</h1>
            <p className="text-sm text-muted-foreground text-center" role={error ? "alert" : undefined}>{error || "Loading your invoice…"}</p>
          </>
        ) : (
          <>
            <div className="space-y-1 text-center">
              <h1 className="text-xl font-semibold">Set up recurring payment</h1>
              <p className="text-sm text-muted-foreground">{ctx.club_name}</p>
            </div>
            <dl className="rounded-md border border-border p-3 text-sm space-y-1">
              <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Member</dt><dd className="font-medium text-right">{ctx.member_name}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Fee</dt><dd className="text-right">{ctx.fee_label}</dd></div>
              {ctx.invoice_number && <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Invoice</dt><dd className="text-right">{ctx.invoice_number}</dd></div>}
              <div className="flex justify-between gap-3"><dt className="text-muted-foreground">{ctx.recurring_total && ctx.recurring_total !== ctx.amount ? "Once-off amount" : "Amount"}</dt><dd className="font-medium text-right">{money(ctx.amount)}</dd></div>
              {ctx.recurring_total && ctx.recurring_total !== ctx.amount ? (
                <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Paid monthly, total for the year</dt><dd className="font-medium text-right">{money(ctx.recurring_total)}</dd></div>
              ) : null}
            </dl>

            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Pay over</legend>
              <div className="grid grid-cols-1 gap-2">
                {ctx.choices.map((c) => (
                  <label key={c.months} className={`flex items-center justify-between gap-3 rounded-md border p-2.5 text-sm cursor-pointer ${months === c.months ? "border-primary bg-primary/10" : "border-border"}`}>
                    <span className="flex items-center gap-2">
                      <input type="radio" name="months" checked={months === c.months} onChange={() => setMonths(c.months)} />
                      {c.months} months
                    </span>
                    <span className="font-medium">{money(c.monthly)} / month</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="space-y-1">
              <Label htmlFor="debit-day" className="text-sm">Day of the month to charge the card</Label>
              <input id="debit-day" type="number" min={1} max={31} value={day} onChange={(e) => setDay(e.target.value)}
                className="h-9 w-24 rounded-md border border-input bg-background px-3 text-sm" />
            </div>

            {chosen && (
              <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs leading-snug">
                The first instalment of <strong>{money(chosen.monthly)}</strong> is charged when you approve the card.
                After that {money(chosen.monthly)} is charged on day {day || "1"} of each month. The payment goes to{" "}
                {ctx.member_name}'s account at {ctx.club_name}.
              </p>
            )}
            {error && <p className="text-sm text-destructive" role="alert">{error}</p>}

            <Button className="w-full" onClick={submit} disabled={busy || !chosen}>
              {busy ? "Opening secure card page…" : "Continue to secure card page"}
            </Button>
            <p className="text-xs text-muted-foreground text-center">
              You enter the card details on the bank's secure page, never here. The arrangement can be cancelled
              from My Account or by the club.
            </p>
          </>
        )}
      </div>
    </main>
  );
}
