import { functionErrorMessage } from "@/lib/function-error";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Loader2, CreditCard, ShieldCheck, X } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useAskFirst } from "@/components/AskFirst";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { buildStitchReturnUrl, openStitchCheckout, openStitchMandateWindow, closeStitchMandateWindow } from "@/lib/stitch-checkout";
import { useClubCurrency } from "@/hooks/use-currency";
import { toast } from "sonner";
import {
  allowedPeriods, arrearsOfferOpen, clubRecurringAvailable, monthlyInstalment, recurringYearTotal,
  hasMonthlyMembershipFee, firstDebitDay, needsReapprovalToIncrease, nextDebitDate, useClubRecurringSettings,
  membershipPaidInFull, MEMBERSHIP_FEE_TYPES,
} from "@/lib/recurring-payments";
import { todayJohannesburg } from "@/lib/invoices/invoice-date";

type Mandate = {
  id: string;
  rail: string;
  gateway?: string | null;
  mandate_type: "card_consent" | "subscription";
  max_amount_cents: number;
  debit_day: number | null;
  status: "pending" | "active" | "cancelled" | "failed";
  auth_url: string | null;
  authorised_at: string | null;
  fee_category_id: string | null;
  next_charge_date?: string | null;
  months_total?: number | null;
  months_charged?: number | null;
  last_failure_reason?: string | null;
};

type FeeCategory = {
  id: string;
  name: string;
  annual_fee: number;
  monthly_fee?: number | null;
  debit_order_eligible: boolean;
  debit_order_rail: "debicheck" | "eft" | "either";
};

interface Props {
  clubId: string;
  clubMemberId: string;
  paymentGateway: string | null | undefined;
  memberFeeCategoryId?: string | null;
  /**
   * The member design: what is to pay, and paying it all at once. This card then puts "Monthly by card" next to it, where the club offers that.
   * `byMonth`: a monthly payment already runs, so a fee that is not due yet is not asked for again.
   */
  due?: (byMonth: boolean) => { lines: ReactNode; once: ReactNode; /** Nothing to pay now: only shown to choose between the two ways. */ idle?: boolean } | null;
}

export default function PaymentMethodsCard({ clubId, clubMemberId, paymentGateway, memberFeeCategoryId, due: dueFor }: Props) {
  const [byMonth, setByMonth] = useState(() => window.location.hash === "#recurring-payments");
  const qc = useQueryClient();
  const { format: fmtMoney } = useClubCurrency();
  const money = (n: number) => fmtMoney(n, 2);
  const [ask, askWindow] = useAskFirst();
  const [setupOpen, setSetupOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<FeeCategory | null>(null);
  
  const [months, setMonths] = useState("6");
  const [amount, setAmount] = useState("");
  const [amountTouched, setAmountTouched] = useState(false);
  const [debitDay, setDebitDay] = useState("1");
  const [submitting, setSubmitting] = useState(false);
  // Stitch parks payers on its own "complete" page and never redirects back,
  // so we keep this tab open and watch the mandate until it activates.
  const [awaitingId, setAwaitingId] = useState<string | null>(null);
  const [awaitingUrl, setAwaitingUrl] = useState<string | null>(null);
  const [awaitingDone, setAwaitingDone] = useState(false);
  // Outstanding-balance mode: the setup dialog pays off the unpaid balance.
  const [arrearsMode, setArrearsMode] = useState(false);
  const [addMonths, setAddMonths] = useState("");
  const [addBusy, setAddBusy] = useState(false);

  const { data: recurring, isLoading: recurringLoading } = useClubRecurringSettings(clubId);
  // Uncovered debt only: excludes charges already covered by a fee-structure
  // plan or an existing outstanding-balance plan, after the club's floating-balance rule.
  const { data: breakdown } = useQuery({
    queryKey: ["member-outstanding", clubMemberId],
    enabled: !!clubMemberId,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("member_outstanding_breakdown", { p_club_member_id: clubMemberId });
      if (error) throw error;
      return data as { uncovered: number; fee_plan_covered: number; has_fee_plan: boolean } | null;
    },
  });
  const outstanding = Number(breakdown?.uncovered || 0);
  const feePlanCovered = Number(breakdown?.fee_plan_covered || 0);
  const { data: arrearsPlans = [] } = useQuery({
    queryKey: ["arrears-plans", clubMemberId],
    enabled: !!clubMemberId,
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from("mandate_arrears_plans").select("*")
        .eq("club_member_id", clubMemberId).eq("status", "active");
      return (data || []) as Array<{ id: string; mandate_id: string; total_amount: number; monthly_extra: number; months_total: number; months_charged: number; amount_collected: number; ends_on: string }>;
    },
  });

  const { data: mandates = [], isLoading: mandatesLoading } = useQuery({
    queryKey: ["stitch-mandates", clubMemberId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("stitch_mandates")
        .select("*")
        .eq("club_member_id", clubMemberId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data || []) as Mandate[];
    },
    enabled: !!clubMemberId,
  });

  const { data: categories = [] } = useQuery({
    queryKey: ["debit-order-fee-categories", clubId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("member_fee_categories")
        .select("id, name, annual_fee, monthly_fee, debit_order_eligible, debit_order_rail")
        .eq("club_id", clubId)
        .eq("debit_order_eligible", true);
      if (error) throw error;
      return (data || []) as unknown as FeeCategory[];
    },
    enabled: !!clubId,
  });

  // The member's OWN fee category, whether or not the club flagged it
  // debit-order eligible. This is the only category that should ever be
  // offered for a monthly payment — a member never pays another category's fee.
  const { data: myCategory = null, isLoading: myCategoryLoading } = useQuery({
    queryKey: ["my-fee-category", memberFeeCategoryId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("member_fee_categories")
        .select("id, name, annual_fee, monthly_fee, debit_order_eligible, debit_order_rail")
        .eq("id", memberFeeCategoryId!)
        .maybeSingle();
      if (error) throw error;
      return (data as unknown as FeeCategory) || null;
    },
    enabled: !!memberFeeCategoryId,
  });



  // The member's own membership fee rows: once the fee is paid in full there is nothing to pay monthly.
  const { data: membershipFees, isLoading: membershipFeesLoading } = useQuery({
    // Under the fees' own key, so that every payment that refreshes them refreshes this too.
    queryKey: ["club-member-fee-payments", "membership", clubMemberId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("club_member_fee_payments")
        .select("fee_type, amount, paid, season_year, invoice_renewal_date")
        .eq("club_member_id", clubMemberId)
        .in("fee_type", MEMBERSHIP_FEE_TYPES);
      if (error) throw error;
      return data || [];
    },
    enabled: !!clubMemberId,
  });
  const paidInFull = membershipPaidInFull(membershipFees as any, todayJohannesburg());

  // Fallback annual amount: the member's own fee category (even if it isn't
  // flagged debit-order eligible) and, failing that, their outstanding fees.
  const { data: fallbackAnnual = 0 } = useQuery({
    queryKey: ["debit-order-fallback-annual", clubMemberId, memberFeeCategoryId],
    queryFn: async () => {
      if (memberFeeCategoryId) {
        const { data } = await supabase
          .from("member_fee_categories")
          .select("annual_fee")
          .eq("id", memberFeeCategoryId)
          .maybeSingle();
        const annual = Number((data as any)?.annual_fee || 0);
        if (annual > 0) return annual;
      }
      const { data: fees } = await supabase
        .from("club_member_fee_payments")
        .select("amount")
        .eq("club_member_id", clubMemberId)
        .eq("paid", false);
      return (fees || []).reduce((s: number, f: any) => s + Number(f.amount || 0), 0);
    },
    enabled: !!clubMemberId,
  });

  // Family primaries: total season fees (own package + each linked family
  // member's additional fee). Used to detect when the active monthly amount no
  // longer covers the family and offer a one-tap increase.
  const { data: familyTotalAnnual = 0 } = useQuery({
    queryKey: ["family-mandate-annual", clubMemberId, memberFeeCategoryId],
    queryFn: async () => {
      if (!memberFeeCategoryId) return 0;
      const { data: cat } = await supabase
        .from("member_fee_categories")
        .select("annual_fee, family_role, family_additional_category_id")
        .eq("id", memberFeeCategoryId)
        .maybeSingle();
      if (!cat || (cat as any).family_role !== "primary") return 0;
      const ownAnnual = Number((cat as any).annual_fee || 0);
      const addCatId = (cat as any).family_additional_category_id as string | null;
      if (!addCatId) return ownAnnual;
      const { data: group } = await (supabase as any)
        .from("club_family_groups")
        .select("id")
        .eq("primary_member_id", clubMemberId)
        .eq("status", "active")
        .maybeSingle();
      if (!group) return ownAnnual;
      // Count only the ADDITIONAL people — the primary's own row sits in the same
      // group and is already covered by the package fee.
      const { count } = await (supabase as any)
        .from("club_family_members")
        .select("id", { count: "exact", head: true })
        .eq("family_group_id", group.id)
        .neq("status", "removed")
        .neq("club_member_id", clubMemberId);
      const n = count ?? 0;
      if (!n) return ownAnnual;
      const { data: addCat } = await supabase
        .from("member_fee_categories")
        .select("annual_fee")
        .eq("id", addCatId)
        .maybeSingle();
      return ownAnnual + Number((addCat as any)?.annual_fee || 0) * n;
    },
    enabled: !!clubMemberId && !!memberFeeCategoryId,
  });

  // A member with payable fees can use monthly payments even if their category
  // isn't flagged debit-order eligible. Zero-fee memberships are excluded below.
  const GENERAL_CATEGORY: FeeCategory = {
    id: "__general__",
    name: "Monthly club fees",
    annual_fee: 0,
    debit_order_eligible: true,
    debit_order_rail: "either",
  };

  // Annual amount to split for a category — never 0 when we can infer one.
  const annualFor = (cat: FeeCategory | null) => {
    // Paid monthly, a year costs the category's monthly fee x 12 (annual fee when none is entered).
    const own = recurringYearTotal(cat?.annual_fee, cat?.monthly_fee);
    return own > 0 ? own : Number(fallbackAnnual || 0);
  };

  const visibleCategories = useMemo(() => {
    // Only ever offer the fee that actually applies to this member. If the club
    // hasn't assigned them a category, fall back to the generic monthly row —
    // never list every category in the club's fee structure.
    if (paidInFull || !hasMonthlyMembershipFee(myCategory, fallbackAnnual)) return [];
    if (myCategory) return [myCategory];
    return [GENERAL_CATEGORY];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myCategory, fallbackAnnual, paidInFull]);



  const activeMandates = useMemo(
    () => mandates.filter((m) => m.status === "active" || m.status === "pending"),
    [mandates],
  );

  // Refresh a single pending mandate against Stitch (webhook may have missed it)
  async function refreshMandate(mandateId: string, silent = false) {
    try {
      const { data, error } = await supabase.functions.invoke("stitch-refresh-mandate", {
        body: { mandate_id: mandateId },
      });
      if (error) throw error;
      const payload = (data as any) || {};
      // MANDATE_NOT_FOUND is a soft error — the edge function has already
      // marked the local row as failed, so just refresh the list.
      if (payload.error === "MANDATE_NOT_FOUND") {
        qc.invalidateQueries({ queryKey: ["stitch-mandates", clubMemberId] });
        if (!silent) {
          toast.error("Authorisation was not completed at Stitch. Please start again.");
        }
        return;
      }
      if (payload.error) throw new Error(payload.error);
      qc.invalidateQueries({ queryKey: ["stitch-mandates", clubMemberId] });
      if (!silent) {
        const s = payload.status;
        if (s === "active") toast.success("Card payment is now active");
        else if (s === "pending") toast.info("Still awaiting authorisation on Stitch");
        else toast.info(`Status: ${s}`);
      }
    } catch (e: any) {
      if (!silent) toast.error(e?.message || "Could not refresh status");
    }
  }


  // On return from Stitch, refresh
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("mandate")) {
      qc.invalidateQueries({ queryKey: ["stitch-mandates", clubMemberId] });
      url.searchParams.delete("mandate");
      window.history.replaceState({}, "", url.toString());
    }
  }, [clubMemberId, qc]);

  // Auto-sync any pending mandates on mount (covers missed webhooks).
  // PayFast arrangements are activated by their own notification, so they are
  // never refreshed through Stitch.
  useEffect(() => {
    const pending = mandates.filter((m) => m.status === "pending" && m.gateway !== "payfast");
    pending.forEach((m) => refreshMandate(m.id, true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mandates.length]);

  // While a setup is pending, keep polling in the background for ~3 minutes.
  // Stitch webhooks can be delayed, and members were re-starting the whole
  // setup (creating duplicate mandates) because nothing changed on screen.
  useEffect(() => {
    const pendingIds = mandates
      .filter((m) => m.status === "pending" && m.gateway !== "payfast")
      .map((m) => m.id);
    if (!pendingIds.length) return;
    let ticks = 0;
    const t = setInterval(() => {
      ticks++;
      pendingIds.forEach((id) => refreshMandate(id, true));
      if (ticks >= 18) clearInterval(t);
    }, 10000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mandates.map((m) => `${m.id}:${m.status}`).join(",")]);

  // Active watch while the payer is authorising in the Stitch tab. Stitch's
  // hosted card-consent / subscribe pages ignore merchantRedirectUrl and leave
  // the payer on express.stitch.money/card-consent/complete, so the app tab
  // does the returning instead: poll every 4s for up to ~8 minutes.
  useEffect(() => {
    if (!awaitingId || awaitingDone) return;
    let stopped = false;
    let ticks = 0;
    const tick = async () => {
      ticks++;
      try {
        const { data } = await supabase.functions.invoke("stitch-refresh-mandate", {
          body: { mandate_id: awaitingId },
        });
        const status = String((data as any)?.status || "");
        if (stopped) return;
        if (status === "active") {
          setAwaitingDone(true);
          void closeStitchMandateWindow();
          qc.invalidateQueries({ queryKey: ["stitch-mandates", clubMemberId] });
          qc.invalidateQueries({ queryKey: ["member-credit-transactions"] });
          toast.success("Recurring card payment activated");
          return;
        }
        if (["failed", "cancelled"].includes(status)) {
          setAwaitingDone(true);
          qc.invalidateQueries({ queryKey: ["stitch-mandates", clubMemberId] });
          return;
        }
      } catch { /* keep waiting */ }
      if (!stopped && ticks < 120) setTimeout(tick, 4000);
    };
    void tick();
    return () => { stopped = true; };
  }, [awaitingId, awaitingDone, clubMemberId, qc]);

  // Re-check as soon as the member switches back to the app tab.
  useEffect(() => {
    if (!awaitingId || awaitingDone) return;
    const onFocus = () => { void refreshMandate(awaitingId, true); };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [awaitingId, awaitingDone]);


  // Auto-recalculate monthly amount when months changes (unless user typed an override)
  // MUST be declared before any conditional early-return to satisfy Rules of Hooks.
  useEffect(() => {
    if (arrearsMode) {
      setAmount(monthlyInstalment(outstanding, Number(months)).toFixed(2));
      return;
    }
    if (!selectedCategory || amountTouched) return;
    const n = Number(months);
    const annual = annualFor(selectedCategory);
    if (n > 0 && annual > 0) setAmount((annual / n).toFixed(2));
  }, [months, selectedCategory, amountTouched, fallbackAnnual, arrearsMode, outstanding]);

  const isPayfast = paymentGateway === "payfast";
  const due = dueFor?.(mandatesLoading || activeMandates.length > 0);
  // No monthly payment to offer: only what there is to pay.
  const onlyDue = due && !due.idle ? <section className="member-due"><h2>To pay</h2>{due.lines}<div className="member-due-how">{due.once}</div></section> : null;
  // Shown only when the club's gateway supports recurring AND the club allows it.
  if (recurringLoading || (memberFeeCategoryId && myCategoryLoading)
    || !clubRecurringAvailable(paymentGateway, recurring)
    || !hasMonthlyMembershipFee(myCategory, fallbackAnnual)) return onlyDue;
  const periods = allowedPeriods(recurring, arrearsMode);
  const arrearsOpen = arrearsOfferOpen(recurring, outstanding);
  // Membership fee paid in full: nothing to set up. A running or unfinished monthly payment and
  // the club's outstanding-balance offer still show.
  if (membershipFeesLoading || mandatesLoading) return onlyDue;
  if (paidInFull && mandates.every((m) => m.status !== "active" && m.status !== "pending") && !arrearsOpen) return onlyDue;
  const arrearsPeriods = allowedPeriods(recurring, true);


  const pendingMandate = mandates.find((m) => m.status === "pending") || null;

  // Re-open the existing authorisation link instead of creating another mandate.
  async function resumeSetup(m: Mandate) {
    if (!m.auth_url) {
      toast.error("This setup has no link left — cancel it and start again.");
      return;
    }
    if (m.gateway === "payfast") {
      // PayFast hosts the card page in the same tab.
      window.location.assign(m.auth_url);
      return;
    }
    await refreshMandate(m.id, true);
    setAwaitingDone(false);
    setAwaitingUrl(normalizeAuthUrl(m.auth_url));
    setAwaitingId(m.id);
    await openStitchMandateWindow(normalizeAuthUrl(m.auth_url));
  }

  function openSetup(cat: FeeCategory) {
    // Guard: one setup at a time. Retrying with a new mandate is what caused
    // members to end up with several half-finished authorisations.
    if (pendingMandate) {
      toast.info("You already have a setup waiting for authorisation — finishing that one instead.");
      resumeSetup(pendingMandate);
      return;
    }
    setSelectedCategory(cat);
    setArrearsMode(false);
    const choices = allowedPeriods(recurring);
    const defaultMonths = choices.includes(6) ? 6 : choices[choices.length - 1] || 6;
    setMonths(String(defaultMonths));
    const annual = annualFor(cat);
    setAmount(annual > 0 ? (annual / defaultMonths).toFixed(2) : "");

    setAmountTouched(false);
    setDebitDay(String(firstDebitDay(paymentGateway)));
    setSetupOpen(true);
  }


  function openArrearsSetup() {
    if (pendingMandate) { resumeSetup(pendingMandate); return; }
    const m = arrearsPeriods[arrearsPeriods.length - 1] || 1;
    setSelectedCategory({ ...GENERAL_CATEGORY, name: "Outstanding balance" });
    setArrearsMode(true);
    setMonths(String(m));
    setAmount(monthlyInstalment(outstanding, m).toFixed(2));
    setAmountTouched(true);
    setDebitDay(String(firstDebitDay(paymentGateway)));
    setSetupOpen(true);
  }

  async function addArrearsToMandate(m: Mandate) {
    const n = Number(addMonths);
    if (!n) { toast.error("Choose a period"); return; }
    setAddBusy(true);
    try {
      const { data, error } = await (supabase as any).rpc("start_arrears_plan", { p_mandate_id: m.id, p_months: n });
      if (error) throw error;
      if (data?.status === "needs_reauth") {
        // Bank-capped rail: the combined monthly total must be re-approved.
        toast.info(`New monthly total ${money(Number(data.new_total))} (${money(Number(data.fee_plan_monthly))} membership + ${money(Number(data.monthly_instalment))} outstanding balance). Please approve the higher amount.`);
        openSetup(categories.find((c) => c.id === m.fee_category_id) || GENERAL_CATEGORY);
        setMonths(String(n));
        setAmount(Number(data.new_total).toFixed(2));
        setAmountTouched(true);
        return;
      }
      toast.success(`Monthly payment now ${money(Number(data.new_total))}: ${money(Number(data.fee_plan_monthly))} membership + ${money(Number(data.monthly_instalment))} outstanding balance for ${n} months`);
      qc.invalidateQueries({ queryKey: ["arrears-plans", clubMemberId] });
      setAddMonths("");
    } catch (e: any) {
      toast.error(e?.message || "Could not start the outstanding-balance plan");
    } finally {
      setAddBusy(false);
    }
  }

  async function cancelArrears(planId: string) {
    if (!await ask({ title: "Stop the outstanding-balance part?", text: "Your membership payment continues unchanged.", yes: "Stop it" })) return;
    const { error } = await (supabase as any).rpc("cancel_arrears_plan", { p_plan_id: planId });
    if (error) { toast.error(error.message); return; }
    qc.invalidateQueries({ queryKey: ["arrears-plans", clubMemberId] });
  }

  async function submitSetup() {
    if (!selectedCategory) return;
    if (pendingMandate) {
      setSetupOpen(false);
      toast.info("Finishing your existing setup instead of starting a new one.");
      resumeSetup(pendingMandate);
      return;
    }
    const amt = Number(amount);
    if (!periods.includes(Number(months))) {
      toast.error("Choose one of the periods your club allows");
      return;
    }
    if (!(amt > 0)) {
      toast.error("Enter a valid amount");
      return;
    }
    setSubmitting(true);

    try {
      if (isPayfast) {
        const { data, error } = await supabase.functions.invoke("payfast-create-mandate", {
          body: {
            club_id: clubId,
            club_member_id: clubMemberId,
            fee_category_id: selectedCategory.id === "__general__" ? null : selectedCategory.id,
            monthly_amount: amt,
            debit_day: Number(debitDay) || 1,
            months_total: Number(months) || null,
            return_url: `${window.location.origin}/my-account?mandate=pending`,
          },
        });
        if (error) throw new Error(await functionErrorMessage(error, "Failed to set up recurring card payment"));
        if ((data as any)?.error) throw new Error((data as any).error);
        if ((data as any)?.redirect_url) {
          setSetupOpen(false);
          window.location.assign((data as any).redirect_url);
          return;
        }
        throw new Error("PayFast did not return a card page");
      }

      const returnUrl = buildStitchReturnUrl("/my-account?mandate=pending");
      const { data, error } = await supabase.functions.invoke("stitch-create-mandate", {
        body: {
          club_id: clubId,
          club_member_id: clubMemberId,
          fee_category_id: selectedCategory.id === "__general__" ? null : selectedCategory.id,
          mandate_type: "subscription",
          max_amount: amt,
          debit_day: Number(debitDay) || 1,
          return_url: returnUrl,
        },
      });
      if (error) throw new Error(await functionErrorMessage(error, "Failed to set up recurring card payment"));
      if (data?.auth_url) {
        setSetupOpen(false);
        setAwaitingDone(false);
        setAwaitingUrl(data.auth_url);
        setAwaitingId(data.mandate_id || null);
        await openStitchMandateWindow(data.auth_url);
        return;
      }
      toast.success("Mandate created — awaiting authorisation");
      qc.invalidateQueries({ queryKey: ["stitch-mandates", clubMemberId] });
      setSetupOpen(false);
    } catch (e: any) {
      toast.error(e?.message || "Failed to set up recurring card payment");
    } finally {
      setSubmitting(false);
    }
  }

  async function cancelMandate(mandateId: string) {
    if (!await ask({ title: "Cancel this recurring card payment?", text: "You can set it up again later.", yes: "Cancel payment" })) return;
    try {
      const mandate = mandates.find((m) => m.id === mandateId);
      const fn = mandate?.gateway === "payfast" ? "payfast-cancel-mandate" : "stitch-cancel-mandate";
      const { error } = await supabase.functions.invoke(fn, {
        body: { mandate_id: mandateId },
      });
      if (error) throw error;
      toast.success("Recurring card payment cancelled");
      qc.invalidateQueries({ queryKey: ["stitch-mandates", clubMemberId] });
    } catch (e: any) {
      toast.error(e?.message || "Failed to cancel");
    }
  }

  function normalizeAuthUrl(raw: string) {
    try {
      const url = new URL(raw);
      const redirect = url.searchParams.get("redirect_uri") || url.searchParams.get("redirect_url");
      if (redirect) {
        const returnUrl = new URL(redirect);
        if (returnUrl.pathname === "/account") {
          returnUrl.pathname = "/my-account";
          url.searchParams.set(url.searchParams.has("redirect_uri") ? "redirect_uri" : "redirect_url", returnUrl.toString());
        }
      }
      return url.toString();
    } catch {
      return raw;
    }
  }

  function formatDate(d: Date): string {
    return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  }

  const railLabel = (_r: string) => "Monthly recurring card";

  const statusBadge = (s: string) => {
    const map: Record<string, string> = {
      active: "bg-green-500/10 text-green-700 border-green-500/20",
      pending: "bg-amber-500/10 text-amber-700 border-amber-500/20",
      failed: "bg-destructive/10 text-destructive border-destructive/20",
      cancelled: "bg-muted text-muted-foreground border-border",
    };
    return map[s] || map.cancelled;
  };

  // Nothing set up yet: the two ways to pay stand next to each other.
  const pick = !!due && !mandatesLoading && activeMandates.length === 0;
  const longest = Math.max(...allowedPeriods(recurring)); // not `periods`: those follow the window that was open last

  return (
    <motion.div
      className="px-4 mt-4"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.1 }}
    >
      {due && (
        <section className="member-due">
          <h2>{due.idle ? "Your club fee" : "To pay"}</h2>
          {due.lines}
          <div className="member-due-how">
            {pick && (
              <div role="group" aria-label="How to pay" className="member-due-ways">
                <button type="button" aria-pressed={!byMonth} onClick={() => setByMonth(false)}>All at once</button>
                <button type="button" aria-pressed={byMonth} onClick={() => setByMonth(true)}>Monthly by card</button>
              </div>
            )}
            {pick && byMonth ? (
              <>
                {arrearsOpen && (
                  <div>
                    <p>Spread the {money(outstanding)} you owe over at most {Math.max(...arrearsPeriods)} months{recurring?.arrears_until ? `. You can start this until ${formatDate(new Date(`${recurring.arrears_until}T00:00:00`))}` : ""}.</p>
                    <button type="button" className="member-due-pay" onClick={openArrearsSetup}>Pay what I owe monthly</button>
                  </div>
                )}
                {visibleCategories.map((cat) => (
                  <div key={cat.id}>
                    <p>{annualFor(cat) > 0 ? <><b>{cat.id === GENERAL_CATEGORY.id ? "Your fees" : cat.name}: from {money(annualFor(cat) / longest)} a month, over {longest} months.</b> The first payment is now. You choose the months and the day.</> : "You choose the amount, the months and the day. The first payment is now."}</p>
                    <button type="button" className="member-due-pay" onClick={() => openSetup(cat)}>Set up monthly</button>
                  </div>
                ))}
              </>
            ) : due.once}
          </div>
        </section>
      )}
      {!pick && <>
      <h2 className="text-sm font-semibold font-heading mb-2 flex items-center gap-2">
        <CreditCard className="w-4 h-4" /> Monthly payments
      </h2>

      <Card className="p-3 space-y-3">
        {mandatesLoading ? (
          <div className="flex justify-center py-4">
            <Loader2 className="w-5 h-5 animate-spin text-primary" />
          </div>
        ) : activeMandates.length > 0 ? (
          <div className="space-y-2">
            {activeMandates.map((m) => (
              <div key={m.id} className="flex items-center justify-between gap-2 p-2 border rounded-md bg-muted/40">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <ShieldCheck className="w-3.5 h-3.5 text-green-600" />
                    <span className="text-xs font-medium">{railLabel(m.rail)} payment</span>
                    <Badge variant="outline" className={`text-[10px] py-0 px-1.5 ${statusBadge(m.status)}`}>
                      {m.status}
                    </Badge>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    Up to {money(m.max_amount_cents / 100)} charged to your card each month
                    {m.debit_day ? ` · monthly charge day ${m.debit_day}` : ""}
                    {m.status === "active" && m.next_charge_date
                      ? ` · next ${formatDate(new Date(`${m.next_charge_date}T00:00:00`))}`
                      : ""}
                    {m.months_total
                      ? ` · instalment ${Math.min(Number(m.months_charged || 0) + 1, m.months_total)} of ${m.months_total}`
                      : ""}
                  </p>

                  {m.status === "pending" && (
                    <div className="mt-1 space-y-1">
                      <p className="text-[11px] text-amber-700 leading-snug">
                        Waiting for you to finish the card authorisation
                        {m.gateway === "payfast" ? " at PayFast" : " at Stitch"}. Your first monthly
                        instalment is charged there and credited to your club account.
                        Don't start a new setup — reopen this one.
                      </p>
                      <div className="flex items-center gap-2 flex-wrap">
                        {m.auth_url && (
                          <Button size="sm" className="h-6 text-[11px] px-2" onClick={() => resumeSetup(m)}>
                            Finish authorisation
                          </Button>
                        )}
                        {m.gateway !== "payfast" && (
                        <button
                          type="button"
                          onClick={() => refreshMandate(m.id)}
                          className="text-[11px] text-muted-foreground underline"
                        >
                          Check status
                        </button>
                        )}
                      </div>
                    </div>
                  )}

                  {m.status === "active" && familyTotalAnnual > 0 && (() => {
                    const needed = Math.round((familyTotalAnnual / 12) * 100) / 100;
                    const current = m.max_amount_cents / 100;
                    if (needed <= current + 0.01) return null;
                    return (
                      <div className="mt-1 space-y-1">
                        <p className="text-[11px] text-amber-700 leading-snug">
                          Your family fees grew — {money(familyTotalAnnual)} for the season needs{" "}
                          {money(needed)} per month, but this payment is capped at {money(current)}.
                        </p>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-6 text-[11px] px-2"
                          onClick={() => {
                            const cat =
                              categories.find((c) => c.id === memberFeeCategoryId) || GENERAL_CATEGORY;
                            openSetup(cat);
                            setMonths("12");
                            setAmount(needed.toFixed(2));
                            setAmountTouched(true);
                          }}
                        >
                          Increase to {money(needed)} / month
                        </Button>
                      </div>
                    );
                  })()}

                  {m.status === "active" && (() => {
                    const plan = arrearsPlans.find((p) => p.mandate_id === m.id);
                    if (plan) {
                      return (
                        <div className="mt-1 flex items-center gap-2 flex-wrap">
                          <p className="text-[11px] text-primary leading-snug">
                            Monthly total {money(m.max_amount_cents / 100 + Number(plan.monthly_extra))} = {money(m.max_amount_cents / 100)} membership + {money(Number(plan.monthly_extra))} outstanding balance
                            ({money(Math.max(0, Number(plan.total_amount) - Number(plan.amount_collected)))} left · {plan.months_charged} of {plan.months_total} paid, ends {formatDate(new Date(`${plan.ends_on}T00:00:00`))}; then back to {money(m.max_amount_cents / 100)}).
                          </p>
                          <button type="button" className="text-[11px] text-muted-foreground underline" onClick={() => cancelArrears(plan.id)}>Stop</button>
                        </div>
                      );
                    }
                    if (!arrearsOpen) return null;
                    const n = Number(addMonths);
                    const extra = n ? monthlyInstalment(outstanding, n) : 0;
                    const base = m.max_amount_cents / 100;
                    return (
                      <div className="mt-2 space-y-1 rounded-md border p-2">
                        <p className="text-[11px] font-medium">Add your {money(outstanding)} outstanding balance to this monthly payment</p>
                        {feePlanCovered > 0 && (
                          <p className="text-[10px] text-muted-foreground">{money(feePlanCovered)} in membership fees is already covered by your fee payment and isn't included.</p>
                        )}
                        <div className="flex items-center gap-2 flex-wrap">
                          <Select value={addMonths} onValueChange={setAddMonths}>
                            <SelectTrigger className="h-7 w-32 text-xs"><SelectValue placeholder="Months" /></SelectTrigger>
                            <SelectContent>
                              {arrearsPeriods.map((p) => (
                                <SelectItem key={p} value={String(p)}>{p} months</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <Button size="sm" className="h-7 text-[11px]" disabled={!n || addBusy} onClick={() => addArrearsToMandate(m)}>
                            {addBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : "Add to my monthly payment"}
                          </Button>
                        </div>
                        {n > 0 && (
                          <p className="text-[11px] text-muted-foreground">
                            {money(base)} membership + {money(extra)} outstanding balance = <strong>{money(base + extra)}</strong> per month for {n} months, then back to {money(base)}.
                            {needsReapprovalToIncrease(m.gateway) ? " You'll be asked to approve the higher amount." : ""}
                          </p>
                        )}
                      </div>
                    );
                  })()}

                </div>
                <Button size="sm" variant="ghost" onClick={() => cancelMandate(m.id)} className="h-7 px-2">
                  <X className="w-3.5 h-3.5" />
                </Button>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            {paidInFull
              ? "Your membership fee is paid in full."
              : "No recurring card payment set up yet. Choose a fee category below to pay automatically from your card each month."}
          </p>
        )}

        {!paidInFull && !dueFor && (
          <p className="text-xs text-muted-foreground">
            If you want to pay your membership fee once-off, just select Top-up above and make the payment.
          </p>
        )}

        {activeMandates.filter((m) => m.status === "active").length === 0 && arrearsOpen && (
          <div className="border-t pt-2 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-medium">Pay your {money(outstanding)} outstanding monthly</p>
              <p className="text-[10px] text-muted-foreground">
                Spread it over {arrearsPeriods.join(" / ")} months
                {recurring?.arrears_until ? ` · offer open until ${formatDate(new Date(`${recurring.arrears_until}T00:00:00`))}` : ""}
              </p>
            </div>
            <Button size="sm" className="h-7 text-xs" onClick={openArrearsSetup}>Pay monthly</Button>
          </div>
        )}

        {visibleCategories.length > 0 && (
          <div className="border-t pt-2 space-y-1.5">
            <p className="text-[11px] font-semibold uppercase text-muted-foreground tracking-wide">
              Set up monthly card payment
            </p>
            {visibleCategories.map((cat) => {
              const existing = activeMandates.find((m) => m.fee_category_id === cat.id
                || (cat.id === "__general__" && !m.fee_category_id));
              const isActive = existing?.status === "active";
              const isPending = !!pendingMandate;
              return (
                <div key={cat.id} className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-medium truncate">{cat.name}</p>
                    <p className="text-[10px] text-muted-foreground">
                      {annualFor(cat) > 0
                        ? `${money(annualFor(cat))} / year`
                        : "You choose the monthly amount"}
                    </p>

                  </div>
                  <Button
                    size="sm"
                    variant={isActive ? "outline" : isPending ? "secondary" : "default"}
                    disabled={isActive}
                    onClick={() => (isPending ? resumeSetup(pendingMandate!) : openSetup(cat))}
                    className="h-7 text-xs"
                  >
                    {isActive ? "Active" : isPending ? "Finish setup" : "Set up"}
                  </Button>
                </div>
              );
            })}

          </div>
        )}
      </Card>
      </>}

      <Dialog open={setupOpen} onOpenChange={setSetupOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{arrearsMode ? "Pay outstanding balance monthly" : "Set up monthly payment"}</DialogTitle>
            <DialogDescription>{selectedCategory?.name}. You approve your card once, and then it pays by itself each month.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="monthly-months">{arrearsMode ? `Spread ${money(outstanding)} over` : annualFor(selectedCategory) > 0 ? `Spread ${money(annualFor(selectedCategory))} a year over` : "Spread over"}</Label>
              <Select value={months} onValueChange={(v) => { setMonths(v); setAmountTouched(false); }}>
                <SelectTrigger id="monthly-months" className="h-12">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {periods.map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {n} months {arrearsMode ? `· ${money(monthlyInstalment(outstanding, n))} a month` : annualFor(selectedCategory) > 0 ? `· ${money(annualFor(selectedCategory) / n)} a month` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {/* The club's fee setup gives the amount; it is only typed in when the club has no fee to work from. */}
              {!arrearsMode && !(annualFor(selectedCategory) > 0) && (
                <div className="space-y-1.5">
                  <Label htmlFor="monthly-amount">Amount a month (R)</Label>
                  <Input id="monthly-amount" type="number" min="1" step="0.01" value={amount} onChange={(e) => { setAmount(e.target.value); setAmountTouched(true); }} className="h-12" />
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="monthly-day">Day of the month</Label>
                <Input id="monthly-day" type="number" min="1" max="31" value={debitDay} onChange={(e) => setDebitDay(e.target.value)} className="h-12" />
              </div>
            </div>

            <ul className="member-lines border-t">
              <li><span><b>Now</b><small>When you approve your card</small></span><strong>{money(Number(amount) || 0)}</strong></li>
              <li><span><b>Then every month</b><small>From {formatDate(nextDebitDate(Number(debitDay) || 1))}</small></span><strong>{money(Number(amount) || 0)}</strong></li>
            </ul>
            <p className="text-sm text-muted-foreground">
              The first payment is not an extra cost, and there is no separate verification fee. It goes into your account straight away and pays your oldest open fees.
              {annualFor(selectedCategory) > 0 && !arrearsMode && ` The club sets the amount: ${Number(selectedCategory?.monthly_fee) > 0 ? `${money(Number(selectedCategory?.monthly_fee))} a month × 12` : `${money(annualFor(selectedCategory))} a year`} ÷ ${months}.`}
              {" "}You can stop it on this page at any time.
            </p>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setSetupOpen(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button onClick={submitSetup} disabled={submitting}>
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : "Continue"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {askWindow}
    </motion.div>
  );
}
