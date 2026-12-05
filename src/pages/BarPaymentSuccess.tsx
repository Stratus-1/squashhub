/** Plain confirmation screen for Scan-to-Pay card checkouts. */
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { SEO } from "@/components/SEO";
import { AlertTriangle, CheckCircle2, Loader2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { paymentOutcome } from "@/lib/shop/order-payment";

const PENDING_SALE_KEY = "sh.scanpay.pendingSale";

interface PendingSale {
  saleId: string;
  code: string;
  /** Member open-tab key to clear once the card payment is confirmed. */
  openTabKey?: string | null;
  /** Made-to-order shop item: the order exists only once this payment is confirmed. */
  shopOrder?: { itemName: string; count: number; amount: string } | null;
}

type Status = "verifying" | "paid" | "failed" | "unconfirmed" | "no-sale";

export default function BarPaymentSuccess() {
  const { code = "" } = useParams();

  const [status, setStatus] = useState<Status>("verifying");
  const [shopOrder, setShopOrder] = useState<PendingSale["shopOrder"]>(null);
  // Read the pending sale from local storage and poll until the bank confirms.
  useEffect(() => {
    const raw = typeof window !== "undefined" ? localStorage.getItem(PENDING_SALE_KEY) : null;
    if (!raw) {
      setStatus("no-sale");
      return;
    }

    let parsed: PendingSale | null = null;
    try {
      parsed = JSON.parse(raw);
    } catch {
      localStorage.removeItem(PENDING_SALE_KEY);
      setStatus("no-sale");
      return;
    }

    if (!parsed?.saleId || parsed.code !== code) {
      setStatus("no-sale");
      return;
    }
    setShopOrder(parsed.shopOrder ?? null);

    let cancelled = false;
    const poll = async (attempt = 0) => {
      if (cancelled) return;
      const { data: res } = await supabase.functions.invoke("bar-card-verify", {
        body: { sale_id: parsed.saleId },
      });
      if (cancelled) return;
      const outcome = paymentOutcome((res as { status?: string } | null)?.status, attempt >= 60);
      if (outcome === "verifying") {
        setTimeout(() => poll(attempt + 1), 2000);
        return;
      }
      localStorage.removeItem(PENDING_SALE_KEY);
      if (outcome === "paid" && parsed.openTabKey?.startsWith("sh.bar.openTab.")) localStorage.removeItem(parsed.openTabKey);
      setStatus(outcome);
    };
    poll();

    return () => {
      cancelled = true;
    };
  }, [code]);

  const orderLine = shopOrder ? `${shopOrder.count} × ${shopOrder.itemName} · ${shopOrder.amount}` : null;
  const back = (
    <Button asChild variant="outline" className="w-full">
      <Link to={`/s/${code}`}>Back to the menu</Link>
    </Button>
  );

  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-6 text-center">
      <SEO
        title="Payment"
        description="Payment confirmation"
        path={`/s/${code}/success`}
        noIndex
      />
      <main className="w-full max-w-sm space-y-4">
        {status === "verifying" ? (
          <>
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground mx-auto" />
            <p className="text-sm text-muted-foreground">
              {shopOrder ? "Confirming your payment — please keep this page open. Your order is placed once it is confirmed." : "Completing your payment…"}
            </p>
          </>
        ) : status === "failed" ? (
          <>
            <XCircle className="h-10 w-10 mx-auto text-destructive" />
            <h1 className="text-xl font-semibold">{shopOrder ? "Payment not completed — your order was NOT placed." : "Card payment didn't go through."}</h1>
            <p className="text-sm text-muted-foreground">
              {shopOrder
                ? "Nothing was charged and nothing was ordered. Please go back to the menu and order again."
                : "It was cancelled and nothing was charged. Please go back to your tab and try again, or choose another way to pay."}
            </p>
            {back}
          </>
        ) : status === "unconfirmed" ? (
          <>
            <AlertTriangle className="h-10 w-10 mx-auto text-amber-500" />
            <h1 className="text-xl font-semibold">We could not confirm your payment yet.</h1>
            <p className="text-sm text-muted-foreground">
              {shopOrder
                ? "Your order is not placed until the payment is confirmed. If money left your account, please do not pay again — ask the club to check before ordering again."
                : "If money left your account, please do not pay again — ask at the bar to check your payment."}
            </p>
            {back}
          </>
        ) : status === "paid" && shopOrder ? (
          <>
            <CheckCircle2 className="h-12 w-12 mx-auto text-emerald-600" />
            <h1 className="text-xl font-semibold">Payment confirmed — your order is placed.</h1>
            <p className="text-base font-medium">{orderLine}</p>
            <p className="text-sm text-muted-foreground">Paid by card. The club has your order and will let you know when it is ready for collection.</p>
            {back}
          </>
        ) : status === "paid" ? (
          <>
            <CheckCircle2 className="h-12 w-12 mx-auto text-emerald-600" />
            <h1 className="text-xl font-semibold">Payment confirmed. Thank you.</h1>
            <p className="text-base text-muted-foreground">Enjoy your squash. Bye.</p>
          </>
        ) : (
          <>
            <h1 className="text-xl font-semibold">Thank you for your payment.</h1>
            <p className="text-base text-muted-foreground">Enjoy your squash. Bye.</p>
          </>
        )}
      </main>
    </div>
  );
}
