import { PageHeader } from "@/components/PageHeader";
import { longDate, notYetDueInvoices, renewalInvoiceDate, todayJohannesburg } from "@/lib/invoices/invoice-date";
import { accountDue, invoiceDate, invoicesUnchanged, shortDate, type DueLine } from "@/lib/account-due";
import { MemberCreditTransfersCard, SendCreditButton } from "@/components/finance/MemberCreditTransfersCard";
import { GoBookBalance } from "@/components/GoBookBalance";
import { BackToDashboard } from "@/components/BackToDashboard";
import { SEO } from "@/components/SEO";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Loader2, Wallet, CreditCard, Building2, CheckCircle2, XCircle, Copy, ChevronRight, Upload } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { useMemberContext } from "@/contexts/MemberContext";
import { useMyClub, CLUB_MEMBER_COLUMNS } from "@/hooks/use-club";
import { useClubCurrency } from "@/hooks/use-currency";
import { useClubSecrets } from "@/hooks/use-club-secrets";
import { fromExt } from "@/lib/supabase-ext";
import { supabase } from "@/integrations/supabase/client";
import { directBarStatementLines } from "@/lib/finance/direct-bar-lines";
import { filterStatementPeriod, monthKey, statementPeriod } from "@/lib/statement-period";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, useEffect, useRef, useMemo } from "react";
import { toast } from "sonner";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { isRiversideMemberPilot } from "@/lib/member-pilot";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { VisitorPassCard } from "@/components/VisitorPassCard";


import { checkoutGateways, gatewayLabel } from "@/lib/club-gateways";
import { buildYocoReturnUrl, clearPendingYocoSession, getPendingYocoSession, openYocoCheckout, rememberPendingYocoSession } from "@/lib/yoco-native-checkout";
import {
  isSupportedGateway, readReturnSession, clearReturnParams,
  clearPendingClubSession, startClubCheckout, verifyClubCheckout, pollStitchPayment,
  type GatewayId,
} from "@/lib/club-payments";

import { SharedAccessCard } from "@/components/SharedAccessCard";
import { AlwaysSharingCard } from "@/components/LightShare";
import { MyFamilyCard } from "@/components/family/MyFamilyCard";
import { FamilyFeesCard } from "@/components/family/FamilyFeesCard";
import { checkBookingBalance } from "@/lib/booking-balance-gate";
import { FamilyInviteCard } from "@/components/family/FamilyInviteCard";
import { MemberFreeLightsNotice } from "@/components/club-admin/FreeLightsControls";
import { MemberCreditControl } from "@/components/club-admin/MemberCreditControl";

import PaymentMethodsCard from "@/components/PaymentMethodsCard";
import { recurringGatewayFor } from "@/lib/recurring-payments";

export default function MyAccount() {
  const { activeMember, isViewingAs, isLoading: memberContextLoading } = useMemberContext();
  const { data: clubData, isLoading: clubLoading } = useMyClub();
  const queryClient = useQueryClient();
  const club = clubData?.club as any;
  const memberPilot = isRiversideMemberPilot(club);
  const { format: fmtMoney } = useClubCurrency();
  const money = (n: number) => fmtMoney(n, 2);
  const { data: clubSecrets } = useClubSecrets(club?.id);

  // SELF identity (the logged-in user's active member). Used for self-only widgets
  // (GoBook creds, Shared-Access management, "Paid by …" attribution).
  const selfMemberId = activeMember?.id || null;
  const selfName = activeMember?.name || "Me";

  // Delegations the user has accepted — accounts they can view & pay for.
  const { data: managedDelegations } = useQuery({
    queryKey: ["managed-delegations", selfMemberId],
    queryFn: async () => {
      const { data, error } = await fromExt("member_account_delegations")
        .select("id, grantor_member_id, club_id, status")
        .eq("delegate_member_id", selfMemberId!)
        .eq("status", "active");
      if (error) throw error;
      return data || [];
    },
    enabled: !!selfMemberId,
  });

  const [viewAsMemberId, setViewAsMemberId] = useState<string | null>(null);
  const isPayingForOther = !!viewAsMemberId && viewAsMemberId !== selfMemberId;

  // True while a once-off Stitch payment is open in another tab and we're polling for it.
  const [awaitingPayment, setAwaitingPayment] = useState(false);


  // Names for the dropdown
  const managedIds = (managedDelegations || []).map((d: any) => d.grantor_member_id);
  const { data: managedMembers } = useQuery({
    queryKey: ["managed-members", managedIds.sort().join(",")],
    queryFn: async () => {
      if (managedIds.length === 0) return [] as any[];
      const { data, error } = await fromExt("club_members")
        .select("id, name, club_member_number, club_id")
        .in("id", managedIds);
      if (error) throw error;
      return data || [];
    },
    enabled: managedIds.length > 0,
  });

  const viewedMember = isPayingForOther
    ? (managedMembers || []).find((m: any) => m.id === viewAsMemberId)
    : null;

  const { data: activeClubMember, isLoading: activeClubMemberLoading } = useQuery({
    queryKey: ["account-club-member", club?.id, viewAsMemberId || activeMember?.id],
    queryFn: async () => {
      const targetId = viewAsMemberId || activeMember!.id;
      const targetClubId = (viewedMember as any)?.club_id || club.id;
      const { data, error } = await fromExt("club_members")
        .select(`${CLUB_MEMBER_COLUMNS}, fee_category:fee_category_id(id, name, annual_fee)`)
        .eq("id", targetId)
        .eq("club_id", targetClubId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: !!club?.id && !!(viewAsMemberId || activeMember?.id),
  });

  const clubMemberId = viewAsMemberId || activeMember?.id || (activeClubMember as any)?.id || null;
  const clubId = (viewedMember as any)?.club_id || club?.id || (activeClubMember as any)?.club_id || null;
  const feeCategoryId = (activeClubMember as any)?.fee_category_id;
  const playsLeague = !!(activeClubMember as any)?.plays_league;
  const memberNo = (activeClubMember as any)?.club_member_number || activeMember?.club_member_number || "N/A";
  const accountName = (activeClubMember as any)?.name || activeMember?.name || "Unknown member";


  const [topUpOpen, setTopUpOpen] = useState(false);
  const [topUpAmount, setTopUpAmount] = useState("100");
  const [topUpFromGate, setTopUpFromGate] = useState(false);
  const [payingDue, setPayingDue] = useState(false);
  /** Invoices that are not due yet, paid as themselves instead of by a top-up. */
  const [payInvoices, setPayInvoices] = useState<DueLine[]>([]);
  /** The family member those invoices belong to, when they are not your own. */
  const [payChild, setPayChild] = useState<{ id: string; name: string } | null>(null);
  const [topUpMethod, setTopUpMethod] = useState<"eft" | "card">("eft");
  const [topUpProof, setTopUpProof] = useState<File | null>(null);
  const proofRef = useRef<HTMLInputElement>(null);
  // However the window closes, the next one starts clean: a top-up must never pay an invoice.
  useEffect(() => {
    if (!topUpOpen) { setTopUpFromGate(false); setPayingDue(false); setPayInvoices([]); setPayChild(null); }
  }, [topUpOpen]);
  const [payFeeId, setPayFeeId] = useState<string | null>(null);
  const [selectedFeeIds, setSelectedFeeIds] = useState<string[]>([]);
  const [payMethod, setPayMethod] = useState<"eft" | "card" | "credit">("credit");
  useEffect(() => {
    if (isPayingForOther && payMethod === "credit") setPayMethod("card");
  }, [isPayingForOther, payMethod]);
  const [payMode, setPayMode] = useState<"full" | "partial">("full");
  const [partialAmount, setPartialAmount] = useState("");

  // URL params (used for Yoco return verification)
  const [searchParams, setSearchParams] = useSearchParams();

  // If arrived from the booking gate with a required top-up amount, open the
  // top-up dialog pre-filled with that amount so the user pays enough to
  // clear their owing PLUS the booking buffer — not just the current owing.
  useEffect(() => {
    const raw = searchParams.get("topup");
    if (!raw) return;
    const n = Number(raw);
    if (Number.isFinite(n) && n > 0) {
      setTopUpAmount(n.toFixed(2));
      setTopUpMethod("card");
      setTopUpFromGate(true);
      setTopUpOpen(true);
    }
    const next = new URLSearchParams(searchParams);
    next.delete("topup");
    setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Credit transactions scoped by club_member_id (primary identity for all transactions)
  const { data: transactions, isLoading: txLoading, isError: txFailed, refetch: refetchTx } = useQuery({
    queryKey: ["credit-transactions", clubMemberId, clubId],
    queryFn: async () => {
      const { data, error } = await fromExt("member_credit_transactions")
        .select("*")
        .eq("club_member_id", clubMemberId!)
        .eq("club_id", clubId!)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data || [];
    },
    enabled: !!clubMemberId && !!clubId,
  });

  // Member-facing account ledger from the GL. This is the accounting truth used
  // by admin Finance → All GL Entries / Member Balances, limited to member
  // control accounts so income/bank double-entry legs are not double-counted.
  const { data: journalEntries, isLoading: journalLoading, isError: journalFailed, refetch: refetchJournal } = useQuery({
    queryKey: ["member-journal-entries", clubMemberId, clubId],
    queryFn: async () => {
      const { data, error } = await fromExt("club_journal_entries")
        .select("*")
        .eq("club_member_id", clubMemberId!)
        .eq("club_id", clubId!)
        .in("account", ["debtors", "member_credits"])
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data || [];
    },
    enabled: !!clubMemberId && !!clubId,
  });

  // Bar purchases paid directly (card / cash / online). These never touch the
  // member's account balance, so they are not GL entries — but the member (and
  // an admin viewing the account) must still see the full record of what was
  // bought and how it was paid. Shown as informational statement lines.
  const { data: directPurchases } = useQuery({
    queryKey: ["my-bar-purchases", clubId, clubMemberId],
    enabled: !!clubId && !!clubMemberId,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("my_bar_purchases", {
        _club_id: clubId,
        _club_member_id: clubMemberId,
      });
      if (error) throw error;
      return ((data as any[]) ?? []).filter((p: any) => p.method !== "account");
    },
  });

  // Fees raised against OTHER members that this member is the recorded payer
  // for (family package). They stay booked on the other member's account for
  // accounting, but the payer must see and be able to settle them here.
  const { data: payerFees, isError: payerFailed, refetch: refetchPayer } = useQuery({
    queryKey: ["family-payer-fees", clubMemberId],
    enabled: !!clubMemberId,
    queryFn: async () => {
      const { data: rows, error } = await fromExt("club_member_fee_payments")
        .select("*")
        .eq("paid_by_member_id", clubMemberId!)
        .neq("club_member_id", clubMemberId!);
      if (error) throw error;
      const list = (rows || []) as any[];
      if (!list.length) return [] as any[];
      const memberIds = Array.from(new Set(list.map((r) => r.club_member_id)));
      const { data: people } = await fromExt("club_members").select("id, name").in("id", memberIds);
      const nameOf = (id: string) => (people || []).find((p: any) => p.id === id)?.name || "Family member";
      return list.map((r) => ({
        ...r,
        billed_for_name: nameOf(r.club_member_id),
        fee_label: `${nameOf(r.club_member_id)} — ${r.fee_label}`,
      }));
    },
  });

  const { data: fees, isLoading: feesLoading, isError: feesFailed, refetch: refetchFees } = useQuery({
    queryKey: ["club-member-fee-payments", clubMemberId],
    queryFn: async () => {
      const { data, error } = await fromExt("club_member_fee_payments")
        .select("*")
        .eq("club_member_id", clubMemberId!)
        // Exclude "fees payable by the club" — those are the club's onward
        // obligations to NSA/SSA, not the member's own dues.
        .not("fee_type", "in", "(club_payable_assoc,club_payable_national)")
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data || [];
    },
    enabled: !!clubMemberId,
  });

  // Light sessions no longer needed separately — light fees come through member_credit_transactions

  // What this member is actually asked to settle: their own fees, minus any of
  // their own fees another person is the recorded payer for, plus the family
  // fees they themselves pay for. Each fee is therefore demanded exactly once.
  const feesBilledElsewhere = new Set(
    ((fees || []) as any[])
      .filter((f: any) => f.paid_by_member_id && f.paid_by_member_id !== clubMemberId)
      .map((f: any) => f.id),
  );
  const combinedFees: any[] = [
    ...((fees || []) as any[]).filter((f: any) => !feesBilledElsewhere.has(f.id)),
    ...((payerFees || []) as any[]),
  ];
  // Family members' own invoices this member may pay as the family's main member. They stay on
  // each member's account, so they never count in this member's balance or statement; paying goes
  // through the existing "pay for someone else" view of that member's account.
  const { data: familyFees = [], refetch: refetchFamily } = useQuery({
    queryKey: ["my-family-fees", clubMemberId],
    enabled: !!clubMemberId && !isPayingForOther,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("my_family_fees", { _club_member_id: clubMemberId });
      if (error) throw error;
      return (data as any[]) || [];
    },
  });
  // Invoices that were sent but are not due yet do not affect the account until their due date.
  // Show issued invoices immediately, independently of emailing or the statement
  // period, without including future-due amounts in the spendable balance.
  const futureDueInvoices = notYetDueInvoices(combinedFees, todayJohannesburg());
  const notYetDueIds = new Set(futureDueInvoices.map((f: any) => f.id));


  // Build statement lines from the GL control accounts.
  // Running balance is computed chronologically (oldest → newest), then the list is
  // reversed for display so the newest transaction appears first.
  // Balance: debits − credits. Positive = member owes, negative = member in credit.
  type StatementLine = { id: string; date: string; description: string; debit: number; credit: number; balance: number; status: string; paidLabel?: string };
  const statementLinesChrono: StatementLine[] = (() => {
    const lines: Omit<StatementLine, "balance">[] = [];

    for (const entry of (journalEntries || [])) {
      // A fee somebody else is recorded as paying belongs on THEIR statement.
      if ((entry as any).fee_payment_id && feesBilledElsewhere.has((entry as any).fee_payment_id)) continue;
      if ((entry as any).fee_payment_id && notYetDueIds.has((entry as any).fee_payment_id)) continue;
      const debit = Math.abs(Number((entry as any).debit || 0));
      const credit = Math.abs(Number((entry as any).credit || 0));
      if (debit <= 0 && credit <= 0) continue;
      lines.push({
        id: `gl-${(entry as any).id}`,
        date: (entry as any).created_at,
        description: (entry as any).description || "Account transaction",
        debit,
        credit,
        status: "confirmed",
      });
    }

    // Family fees this member pays for. Once settled the fee is cleared on the
    // family member's account, so only what is still owing shows here.
    for (const fee of ((payerFees || []) as any[])) {
      const amount = Number(fee.amount || 0);
      if (fee.paid || amount <= 0 || notYetDueIds.has(fee.id)) continue;
      lines.push({
        id: `famfee-${fee.id}`,
        date: fee.created_at,
        description: `Fee raised: ${fee.fee_label}`,
        debit: amount,
        credit: 0,
        status: "confirmed",
      });
    }



    // Directly-paid bar purchases (card / cash / online) — shared with the admin
    // Member Statement so both show exactly the same lines.
    for (const l of directBarStatementLines(directPurchases as any)) {
      lines.push({ ...l, status: "confirmed" });
    }

    // Sort oldest first so the running balance accumulates correctly
    lines.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    // Running balance: debits − credits. Positive = owes money, negative = in credit.
    let balance = 0;
    return lines.map((line) => {
      if (line.status === "confirmed" || line.status === "outstanding") {
        balance = balance + line.debit - line.credit;
      }
      return { ...line, balance };
    });
  })();

  // Newest first for display
  const statementLines: StatementLine[] = [...statementLinesChrono].reverse();
  const selectedStatementPeriod = statementPeriod(searchParams.get("statement"));
  const visibleStatementLines = filterStatementPeriod(statementLines, selectedStatementPeriod);

  // `creditBalance` name kept for downstream code. Semantics: positive = in credit,
  // negative = owes money — the inverse of the debit/credit running balance above.
  const netOwing = (() => {
    if (statementLinesChrono.length === 0) return 0;
    return statementLinesChrono[statementLinesChrono.length - 1]?.balance || 0;
  })();

  const creditBalance = -netOwing;
  // Without all four the balance would be a wrong amount, such as R0,00 for somebody who owes. Old data stays when a refresh fails.
  const balanceKnown = !clubMemberId || !!(transactions && journalEntries && fees && payerFees);
  const balanceFailed = !balanceKnown && (txFailed || journalFailed || feesFailed || payerFailed);

  // Minimum top-up needed before this member may book a court (club float +
  // allowed arrears under a recurring arrangement). Shown right under the balance.
  const { data: bookingGate } = useQuery({
    queryKey: ["account-booking-gate", clubMemberId, clubId, netOwing],
    enabled: !!clubMemberId && !!clubId,
    staleTime: 30_000,
    queryFn: async () =>
      await checkBookingBalance({
        clubMemberId: clubMemberId!,
        clubId: clubId!,
        minBookingBalance: (club as any)?.min_booking_balance ?? null,
      }),
  });

  // Registration completion lands here with `onboarding=payment`. Once the
  // newly-created account charges have loaded, open the SAME normal top-up
  // dialog used by the Top Up / Pay Account buttons. Never route onboarding
  // through PaymentMethodsCard: that card creates a recurring Stitch mandate,
  // which is a separate, optional flow.
  const onboardingPaymentOpened = useRef(false);
  useEffect(() => {
    if (searchParams.get("onboarding") !== "payment") return;
    // Disabled React Query queries report `isLoading=false`, so identity must
    // exist before treating the account data as ready. Otherwise the marker is
    // consumed during the brief MemberContext hydration gap with a R0 balance.
    if (
      onboardingPaymentOpened.current ||
      memberContextLoading || clubLoading || activeClubMemberLoading ||
      !clubId || !clubMemberId ||
      txLoading || journalLoading || feesLoading
    ) return;

    onboardingPaymentOpened.current = true;
    const amountOwing = Math.abs(Math.min(creditBalance, 0));
    if (amountOwing > 0) {
      setTopUpAmount(amountOwing.toFixed(2));
      setTopUpMethod("card");
      setTopUpOpen(true);
    } else {
      toast.success("Registration complete — your account has no amount owing yet.");
    }

    const next = new URLSearchParams(searchParams);
    next.delete("onboarding");
    setSearchParams(next, { replace: true });
  }, [
    searchParams, setSearchParams,
    memberContextLoading, clubLoading, activeClubMemberLoading,
    clubId, clubMemberId,
    txLoading, journalLoading, feesLoading, creditBalance,
  ]);

  // Available "cash" in wallet (top-ups minus confirmed account charges),
  // i.e. how much can still be spent paying outstanding fees via credit.
  const unpaidFeesTotal = combinedFees
    .filter((f: any) => !f.paid && !notYetDueIds.has(f.id))
    .reduce((s: number, f: any) => s + Number(f.amount), 0);
  const availableCash = creditBalance + unpaidFeesTotal;

  // Verify Yoco / Stitch checkout when redirected back from the gateway
  const verifiedRef = useRef<string | null>(null);
  useEffect(() => {
    const found = readReturnSession(searchParams, "/my-account");
    if (!found) return;
    const { gateway, sid, statusHint, cancelled } = found;
    if (verifiedRef.current === sid) return;
    verifiedRef.current = sid;
    (async () => {
      try {
        let status = "";
        let isTest = false;
        for (let attempt = 0; attempt < 12; attempt += 1) {
          const { data, error } = await verifyClubCheckout(gateway, sid);
          if (error) throw error;
          status = (data as any)?.status || "";
          isTest = !!(data as any)?.test;
          if (status === "completed") break;
          if (["failed", "expired", "cancelled"].includes(status) && statusHint !== "failure") break;
          await new Promise((resolve) => setTimeout(resolve, 1500));
        }
        if (status === "completed" && isTest) {
          clearPendingClubSession(gateway, sid);
          toast.info("TEST payment succeeded — nothing was recorded on your account or in the club's books.", { duration: 10000 });
        } else if (status === "completed") {
          clearPendingClubSession(gateway, sid);
          toast.success("Payment received — thank you!");
          queryClient.invalidateQueries({ queryKey: ["light-shares"] }); // enough credit now to share the lights of a game
          queryClient.invalidateQueries({ queryKey: ["credit-transactions"] });
          queryClient.invalidateQueries({ queryKey: ["club-member-fee-payments"] });
          queryClient.invalidateQueries({ queryKey: ["family-payer-fees"] }); queryClient.invalidateQueries({ queryKey: ["my-family-fees"] });
          queryClient.invalidateQueries({ queryKey: ["member-journal-entries"] });
        } else if (status === "failed") {
          clearPendingClubSession(gateway, sid);
          toast.error(
            gateway === "yoco"
              ? "Your bank declined this card payment. Open your banking app and enable Online / Internet Purchases (FNB: My Cards → Card Limits; Absa: Manage Cards), then try again — or use Google Pay / EFT. No charge was made."
              : "The payment did not go through. No money was taken — please try again.",
            { duration: 12000 },
          );
        } else if (status === "expired") {
          clearPendingClubSession(gateway, sid);
          toast.error("Payment expired. No charge was made.");
        } else if (status === "cancelled") {
          clearPendingClubSession(gateway, sid);
          toast.info("Payment cancelled.");
        } else if (cancelled) {
          toast.info("Payment returned without a final result yet. I'll keep checking when you open this page again.");
        } else if (statusHint === "failure") {
          toast.info("Gateway returned before final confirmation. I'll keep checking this payment in the background.");
        } else {
          toast.info("Payment still processing. I'll keep checking when you open this page again.");
        }
      } catch (e: any) {
        toast.error(e.message || "Could not verify payment");
      } finally {
        setSearchParams(clearReturnParams(searchParams), { replace: true });
      }
    })();
  }, [searchParams]);

  useEffect(() => {
    if (!clubMemberId || !clubId) return;
    const gateways = checkoutGateways(club as any);
    if (gateways.length === 0) return;
    let stopped = false;
    let runs = 0;
    const reconcile = async () => {
      while (!stopped && runs < 12) {
        runs += 1;
        for (const gw of gateways) {
          try {
            const { data } = await verifyClubCheckout(gw as GatewayId, null);
            if ((data as any)?.status === "completed") {
              clearPendingClubSession(gw as GatewayId);
              if ((data as any)?.test) {
                toast.info("TEST payment succeeded — nothing was recorded on your account or in the club's books.", { duration: 10000 });
                return;
              }
              toast.success("Payment received — thank you!");
              queryClient.invalidateQueries({ queryKey: ["light-shares"] }); // enough credit now to share the lights of a game
              queryClient.invalidateQueries({ queryKey: ["credit-transactions"] });
              queryClient.invalidateQueries({ queryKey: ["club-member-fee-payments"] });
              queryClient.invalidateQueries({ queryKey: ["family-payer-fees"] }); queryClient.invalidateQueries({ queryKey: ["my-family-fees"] }); queryClient.invalidateQueries({ queryKey: ["my-family-fees"] });
              queryClient.invalidateQueries({ queryKey: ["member-journal-entries"] });
              return;
            }
          } catch {
            // No recent pending session for this gateway.
          }
        }
        await new Promise((resolve) => setTimeout(resolve, 10000));
      }
    };
    void reconcile();
    return () => {
      stopped = true;
    };
  }, [clubMemberId, clubId, queryClient, club?.payment_gateway, (club as any)?.payment_gateways?.join(",")]);


  const pendingTopUps = (transactions || []).filter(
    (tx: any) => tx.type === "debit" && tx.method === "eft" && tx.status === "pending"
  );

  // Launch the configured club gateway for fee payment or account top-up.
  // Clubs may offer more than one gateway (e.g. Paynow and EcoCash) — let the member pick.
  const availableGateways = useMemo(() => checkoutGateways(club as any), [club]);
  const [payGateway, setPayGateway] = useState<string | undefined>(undefined);
  useEffect(() => {
    setPayGateway(prev => (prev && availableGateways.includes(prev as any) ? prev : availableGateways[0]));
  }, [availableGateways.join(",")]);

  const GatewayPicker = () =>
    availableGateways.length > 1 ? (
      <div className="space-y-1">
        <p className="text-xs font-medium">Pay with</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {availableGateways.map(g => (
            <button
              key={g}
              type="button"
              onClick={() => setPayGateway(g)}
              className={`rounded-md border p-2 text-left text-xs transition ${payGateway === g ? "border-primary bg-primary/10 font-medium" : "border-border hover:bg-muted/50"}`}
            >
              {gatewayLabel(g)}
            </button>
          ))}
        </div>
      </div>
    ) : null;

  const startOnlineCheckout = async (opts: {
    amount: number;
    purpose: "fee" | "topup";
    fee_ids?: string[];
    description?: string;
    /** Whose fee it is, when it is not the account on this page. */
    memberId?: string;
  }) => {
    if (!clubId || !clubMemberId) throw new Error("No club membership found.");
    const gw = payGateway;
    if (!isSupportedGateway(gw)) {
      throw new Error("No supported online payment gateway is configured for this club.");
    }
    const res = await startClubCheckout(gw as GatewayId, {
      clubId, clubMemberId: opts.memberId || clubMemberId,
      amount: opts.amount, purpose: opts.purpose,
      fee_ids: opts.fee_ids, description: opts.description,
      // Stitch online: hosted page offers card / Capitec Pay / instant EFT as enabled on the club's account.
      ...(gw === "stitch" ? { method: "paybybank" } : {}),
      returnPath: "/my-account",
    });

    // Stitch parks the payer on its own completion page and never redirects
    // back, so this tab stays open and polls for the result instead.
    if (gw === "stitch" && (res as any)?.keptOpen && res.session_id) {
      setAwaitingPayment(true);
      const status = await pollStitchPayment(res.session_id);
      setAwaitingPayment(false);
      if (status === "completed") {
        clearPendingClubSession("stitch", res.session_id);
        toast.success("Payment received — thank you!");
        queryClient.invalidateQueries({ queryKey: ["light-shares"] }); // enough credit now to share the lights of a game
        queryClient.invalidateQueries({ queryKey: ["credit-transactions"] });
        queryClient.invalidateQueries({ queryKey: ["club-member-fee-payments"] });
        queryClient.invalidateQueries({ queryKey: ["family-payer-fees"] }); queryClient.invalidateQueries({ queryKey: ["my-family-fees"] });
        queryClient.invalidateQueries({ queryKey: ["member-journal-entries"] });
      } else if (status === "failed") {
        clearPendingClubSession("stitch", res.session_id);
        toast.error("The payment did not go through. No money was taken — please try again.", { duration: 10000 });
      } else if (status === "expired") {
        clearPendingClubSession("stitch", res.session_id);
        toast.error("Payment expired. No charge was made.");
      } else if (status === "cancelled") {
        clearPendingClubSession("stitch", res.session_id);
        toast.info("Payment cancelled.");
      } else {
        toast.info("Payment still processing. I'll keep checking in the background.");
      }
    }
  };



  // Top-up mutation
  const topUpMutation = useMutation({
    mutationFn: async ({ amount, method }: { amount: number; method: string }) => {
      if (!clubId || !clubMemberId) throw new Error("No club membership found for this account.");
      const paidByTag = isPayingForOther ? ` (Paid by ${selfName})` : "";
      if (payInvoices.length) {
        // Somebody else can have paid it, or the club changed it, while this window was open. Without an answer nothing is paid.
        const { data: now, error } = await (payChild ? refetchFamily() : refetchFees());
        if (error) throw new Error("We can't check the invoice now. Try again.");
        if (!invoicesUnchanged(payInvoices, now || [])) throw new Error("This invoice has changed. Close this window and look at your account again.");
        await startOnlineCheckout({ amount, purpose: "fee", fee_ids: payInvoices.map((line) => line.id), memberId: payChild?.id, description: `Card payment: ${payInvoices.map((line) => line.label).join(", ")}${payChild ? ` (Paid by ${selfName})` : paidByTag}` });
        return;
      }
      if (isPayingForOther && (method === "eft" || method === "card")) {
        // A delegate paying for someone else: still allowed via Card/EFT, but never
        // top up the other person's wallet — the payment must settle outstanding
        // fees only. Block bare top-ups when no fees are owing.
        const owing = creditBalance < 0 ? Math.abs(creditBalance) : 0;
        if (owing <= 0) {
          throw new Error("No outstanding fees on this account. A delegate cannot top up another member's wallet.");
        }
        if (amount > owing) {
          throw new Error(`As a delegate you can only pay up to the outstanding balance (R${owing.toFixed(2)}).`);
        }
      }

      if (method === "card") {
        await startOnlineCheckout({
          amount,
          purpose: "topup",
          description: `Wallet top-up of R${amount.toFixed(2)}${paidByTag}`,
        });
        return;
      }
      // EFT: the member pays from their own bank; proof of payment is required.
      let proofPath: string | null = null;
      if (method === "eft") {
        if (!topUpProof) throw new Error("Please attach your proof of payment first.");
        if (topUpProof.size > 10 * 1024 * 1024) throw new Error("Proof of payment must be smaller than 10 MB.");
        const ext = (topUpProof.name.split(".").pop() || "pdf").toLowerCase().replace(/[^a-z0-9]/g, "") || "pdf";
        proofPath = `${clubId}/${clubMemberId}/topup-${Date.now()}.${ext}`;
        const { error: upErr } = await supabase.storage.from("payment-proofs")
          .upload(proofPath, topUpProof, { contentType: topUpProof.type || undefined, upsert: false });
        if (upErr) throw new Error("Could not upload your proof of payment. Please try again.");
      }
      const { data: inserted, error } = await fromExt("member_credit_transactions").insert({
        club_id: clubId,
        club_member_id: clubMemberId,
        amount,
        type: "debit",
        method,
        description: `Top-up via ${method.toUpperCase()}${paidByTag}`,
        status: "pending",
        proof_url: proofPath,
      }).select("id").single();
      if (error) throw error;

      // Notify finance/treasurer recipients about the pending EFT top-up.
      // Best-effort — do not block the user if the notification fails.
      if (method === "eft" && inserted?.id) {
        supabase.functions
          .invoke("notify-pending-topup", { body: { transactionId: inserted.id } })
          .catch((e) => console.warn("[notify-pending-topup] failed", e));
      }
    },

    onSuccess: (_, { method }) => {
      if (method === "card") return;
      queryClient.invalidateQueries({ queryKey: ["credit-transactions"] });
      queryClient.invalidateQueries({ queryKey: ["member-journal-entries"] });
      toast.success("EFT top-up submitted with proof of payment. The club will confirm it once the money arrives.");
      setTopUpProof(null);
      setTopUpOpen(false);
    },
    onError: (e: any) => toast.error(e.message || "Failed to submit top-up"),
  });

  // Pay fee mutation
  const payFeeMutation = useMutation({
    mutationFn: async ({ feeIds, method, customAmount }: { feeIds: string[]; method: string; customAmount?: number }) => {
      if (!clubId || !clubMemberId) throw new Error("No club membership found for this account.");
      const selectedFees = combinedFees.filter((f: any) => feeIds.includes(f.id));
      if (!selectedFees.length) throw new Error("No fees selected");
      const totalOwed = selectedFees.reduce((s: number, f: any) => s + Number(f.amount), 0);
      const payAmount = customAmount != null ? customAmount : totalOwed;
      if (payAmount <= 0) throw new Error("Payment amount must be greater than zero");
      if (payAmount > totalOwed) throw new Error("Payment amount exceeds outstanding balance");
      const isPartial = payAmount < totalOwed;

      // GL journal entries are posted automatically by database triggers
      // (journal_fee_assessment on insert, journal_fee_payment_received on paid=true).
      // We just record the member_credit_transactions row and flip the fee to paid.

      const feeDescription = selectedFees.map((f: any) => f.fee_label).join(", ");
      const paidByTag = isPayingForOther ? ` (Paid by ${selfName})` : "";
      const txDescription = (isPartial
        ? `Partial payment: ${feeDescription}`
        : `Fee payment: ${feeDescription}`) + paidByTag;

      if (method === "credit") {
        if (isPayingForOther) {
          throw new Error("When paying for another member, please use Card or EFT — their credit balance cannot be used by a delegate.");
        }
        if (availableCash < payAmount) {
          throw new Error("Insufficient credit balance. Please top up first.");
        }
        const { data: txData, error: txErr } = await fromExt("member_credit_transactions").insert({
          club_id: clubId,
          club_member_id: clubMemberId,
          amount: payAmount,
          type: "debit",
          method: "credit",
          description: txDescription,
          status: "confirmed",
        }).select("id").single();
        if (txErr) throw txErr;

        if (isPartial) {
          // Reduce the fee amount by the partial payment (distribute across selected fees)
          let remaining = payAmount;
          for (const fee of selectedFees) {
            const feeAmt = Number(fee.amount);
            const deduction = Math.min(remaining, feeAmt);
            remaining -= deduction;
            const newAmount = feeAmt - deduction;
            if (newAmount <= 0) {
              await fromExt("club_member_fee_payments").update({ paid: true, paid_at: new Date().toISOString(), amount: 0, settled_from_wallet: true }).eq("id", fee.id);
            } else {
              await fromExt("club_member_fee_payments").update({ amount: newAmount }).eq("id", fee.id);
            }
          }
        } else {
          for (const fee of selectedFees) {
            await fromExt("club_member_fee_payments").update({ paid: true, paid_at: new Date().toISOString(), settled_from_wallet: true }).eq("id", fee.id);
          }
        }
      } else if (method === "card") {
        // Route through Yoco — payment + fee marking happens after verify-return
        await startOnlineCheckout({
          amount: payAmount,
          purpose: "fee",
          fee_ids: selectedFees.map((f: any) => f.id),
          description: txDescription.replace("Fee payment", "Card payment").replace("Partial payment", "Partial card payment"),
        });
        return;
      } else {
        const { error: txErr } = await fromExt("member_credit_transactions").insert({
          club_id: clubId,
          club_member_id: clubMemberId,
          amount: payAmount,
          type: "debit",
          method: "eft",
          description: `EFT payment: ${feeDescription}${paidByTag}`,
          reference: `${memberNo} - Fees`,
          status: "pending",
        });
        if (txErr) throw txErr;
      }
    },

    onSuccess: (_, vars) => {
      if (vars.method === "card") return;
      queryClient.invalidateQueries({ queryKey: ["credit-transactions"] });
      queryClient.invalidateQueries({ queryKey: ["club-member-fee-payments"] });
      queryClient.invalidateQueries({ queryKey: ["family-payer-fees"] });
      queryClient.invalidateQueries({ queryKey: ["my-family-fees"] });
      queryClient.invalidateQueries({ queryKey: ["member-journal-entries"] });
      if (vars.method === "eft") {
        toast.success("EFT payment recorded. Your secretary/admin will confirm receipt.");
      } else {
        toast.success("Payment recorded successfully!");
      }
      setPayFeeId(null);
      setSelectedFeeIds([]);
      setPayMode("full");
      setPartialAmount("");
    },
    onError: (e: any) => toast.error(e.message || "Payment failed"),
  });

  // (Removed payBarMutation and applyCreditMutation: bar tab now flows into the
  // unified account statement as a charge; payments come through top-ups only.)

  const copyBankDetails = () => {
    const details = [
      clubSecrets?.bank_name && `Bank: ${clubSecrets?.bank_name}`,
      clubSecrets?.bank_account_name && `Account: ${clubSecrets?.bank_account_name}`,
      clubSecrets?.bank_account_number && `Number: ${clubSecrets?.bank_account_number}`,
      clubSecrets?.bank_branch_code && `Branch: ${clubSecrets?.bank_branch_code}`,
      `Reference: ${memberNo} - Top-up`,
    ]
      .filter(Boolean)
      .join("\n");
    if (details) {
      navigator.clipboard.writeText(details);
      toast.success("Bank details copied!");
    }
  };

  // Without the club's bank details there is only the card.
  const byCard = topUpMethod === "card" || !clubSecrets?.bank_name || payInvoices.length > 0;
  const payingFee = combinedFees.find((f: any) => f.id === payFeeId);

  const unpaidFees = combinedFees.filter((f: any) => !f.paid);
  const paidFees = combinedFees.filter((f: any) => f.paid);
  // An invoice that is not due yet can only be paid as itself, on the page of the member it is for: by card, through a gateway whose settlement books it once (Yoco and
  // Paynow book it twice). Money put in the account does not settle it on its last day to pay, so a top-up or EFT may not be called paying it.
  const notDue = unpaidFees.filter((f: any) => notYetDueIds.has(f.id));
  const booksInvoices = ["payfast", "stitch"].includes(String(payGateway));
  const payableEarly = booksInvoices ? notDue.filter((f: any) => f.club_member_id === clubMemberId) : [];
  const dueWith = (early: boolean) => accountDue(creditBalance, unpaidFees.filter((f: any) => !notYetDueIds.has(f.id)), early ? payableEarly : []);
  // "Pay for Kim" pays Kim's invoices from here. Their own page can't be read by somebody else once they have their own login, so it would show R0,00.
  // It opens that page only where the club's gateway can't pay an invoice as itself.
  const payForFamily = async (memberId: string) => {
    const theirs = (familyFees as any[]).filter((f) => f.club_member_id === memberId);
    // Looked up now and not from a cache: a monthly payment goes on after the invoice is paid, so it would be paid twice.
    const { data: monthly, error } = await supabase.from("stitch_mandates").select("id").eq("club_member_id", memberId).in("status", ["active", "pending"]).limit(1);
    if (error) { toast.error("Could not check for a monthly payment. Please try again."); return; }
    if (monthly.length) { toast.info(`A monthly payment for ${theirs[0].member_name.split(" ")[0]} is already set up.`); return; }
    if (!booksInvoices) { setViewAsMemberId(memberId); window.scrollTo({ top: 0, behavior: "smooth" }); return; }
    const lines: DueLine[] = theirs.map((f) => ({ id: f.id, label: f.fee_label, amount: Number(f.amount) }));
    setPayChild({ id: memberId, name: theirs[0].member_name });
    setPayInvoices(lines);
    setTopUpAmount(lines.reduce((sum, line) => sum + line.amount, 0).toFixed(2));
    setTopUpOpen(true);
  };
  const isAccountPayment = payingDue || (creditBalance < 0 && Number(topUpAmount) === Math.abs(creditBalance));
  const selectedFeeTotal = unpaidFees
    .filter((f: any) => selectedFeeIds.includes(f.id))
    .reduce((s: number, f: any) => s + Number(f.amount), 0);
  const actualPayAmount = payMode === "partial" && partialAmount ? Number(partialAmount) : selectedFeeTotal;

  if (memberContextLoading || clubLoading || activeClubMemberLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  const payFor = (
    <>
      {/* Pay-for switcher — accounts the user has been granted delegate access to */}
      {(managedDelegations || []).length > 0 && (
        <div className="px-4 mt-3">
          <Card className={cn("p-3", isPayingForOther && "border-primary/50 bg-primary/5")}>
            <div className="flex items-center justify-between gap-2 mb-2">
              <p className="text-[11px] uppercase tracking-wide font-semibold text-muted-foreground">
                {isPayingForOther ? "Viewing as" : "Pay for someone else"}
              </p>
              {isPayingForOther && (
                <Button size="sm" variant="ghost" className="h-6 text-[11px]" onClick={() => setViewAsMemberId(null)}>
                  Back to my account
                </Button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                onClick={() => setViewAsMemberId(null)}
                className={cn(
                  "px-2.5 py-1 rounded-full text-[11px] border transition-colors",
                  !isPayingForOther ? "bg-primary text-primary-foreground border-primary" : "bg-background hover:bg-muted"
                )}
              >
                Me ({selfName})
              </button>
              {(managedMembers || []).map((m: any) => (
                <button
                  key={m.id}
                  onClick={() => setViewAsMemberId(m.id)}
                  className={cn(
                    "px-2.5 py-1 rounded-full text-[11px] border transition-colors",
                    viewAsMemberId === m.id ? "bg-primary text-primary-foreground border-primary" : "bg-background hover:bg-muted"
                  )}
                >
                  {m.name} {m.club_member_number ? `· #${m.club_member_number}` : ""}
                </button>
              ))}
            </div>
            {isPayingForOther && (
              <p className="text-[10px] text-muted-foreground mt-2">
                Card / EFT payments will be tagged "Paid by {selfName}". Their wallet credit can't be used by a delegate.
              </p>
            )}
          </Card>
        </div>
      )}
    </>
  );
  const visitorPass = (
    <>
      {/* Independent visitor: their pass (buy / status / valid until) */}
      {!isPayingForOther && clubId && clubMemberId &&
        String((activeClubMember as any)?.role || (activeMember as any)?.role || "").toLowerCase() === "visitor" && (
        <div className="px-4 mt-3">
          <VisitorPassCard
            clubId={clubId}
            clubMemberId={clubMemberId}
            requiresApproval={!!(club as any)?.visitor_pass_requires_approval}
          />
        </div>
      )}
    </>
  );
  const waiting = (
    <>
      {awaitingPayment && (
        <div className="px-4 mt-3">
          <Card className="p-3 flex items-start gap-2 border-primary/30 bg-primary/5">
            <Loader2 className="w-4 h-4 animate-spin text-primary mt-0.5 shrink-0" />
            <div className="text-xs">
              <p className="font-medium">Waiting for your payment…</p>
              <p className="text-muted-foreground">
                Finish paying in the payment tab. Once it's done you can close that tab — this page
                updates on its own, even if the payment page doesn't send you back.
              </p>
            </div>
          </Card>
        </div>
      )}
    </>
  );
  const dialogs = (
    <>
      {/* Top Up Dialog */}
      <Dialog open={topUpOpen} onOpenChange={setTopUpOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{payChild ? `Pay for ${payChild.name.split(" ")[0]}` : payInvoices.length ? "Pay your invoice" : isAccountPayment ? "Pay your account" : "Top up"}</DialogTitle>
            <DialogDescription>{payInvoices.length ? `${payChild ? `${payChild.name}: ` : ""}${payInvoices.map((line) => line.label).join(", ")}` : isAccountPayment ? "This is what you owe. You can pay another amount too." : "Add money to your account."}</DialogDescription>
          </DialogHeader>

          <div className="space-y-4 mt-2">
            <div className="space-y-1.5">
              <Label htmlFor="topup-amount">Amount (R)</Label>
              <Input
                id="topup-amount"
                className="h-12"
                type="number"
                min="10"
                value={topUpAmount}
                readOnly={payInvoices.length > 0}
                onChange={(e) => setTopUpAmount(e.target.value)}
              />
              <p className="text-sm text-muted-foreground">
                {payInvoices.length ? `${payInvoices.length > 1 ? `These ${payInvoices.length} invoices are` : "The whole invoice. It is"} paid straight away.` : topUpFromGate ? "This is the least you need for your booking. With more, for example R100 or R200, you don't have to top up again soon." : isAccountPayment ? "Any amount from R10." : "Any amount from R10. With more, you pay less often."}
              </p>
            </div>

            {clubSecrets?.bank_name && !payInvoices.length && (
              <div role="group" aria-label="How do you want to pay?" className="member-due-ways">
                <button type="button" aria-pressed={!byCard} onClick={() => setTopUpMethod("eft")}>EFT, with proof</button>
                <button type="button" aria-pressed={byCard} onClick={() => setTopUpMethod("card")}>{payGateway === "stitch" ? "Card or instant EFT" : "Card"}</button>
              </div>
            )}

            {!byCard && (
              <>
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold">1. Pay from your own banking app</h3>
                    <Button variant="ghost" className="min-h-11 gap-2" onClick={copyBankDetails}><Copy className="h-4 w-4" />Copy</Button>
                  </div>
                  <dl className="member-bank">
                    {([["Bank", clubSecrets?.bank_name], ["Account", clubSecrets?.bank_account_name], ["Number", clubSecrets?.bank_account_number], ["Branch", clubSecrets?.bank_branch_code], ["Reference", `${memberNo} - Top-up`]] as const)
                      .filter(([, value]) => value).map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
                  </dl>
                </div>
                <div>
                  <h3 id="topup-proof-title" className="font-semibold">2. Add the proof of payment</h3>
                  <p className="mb-2 text-sm text-muted-foreground">This is required: a photo or a PDF. The club confirms it once the money arrives.</p>
                  <input ref={proofRef} id="topup-proof" type="file" accept="image/*,application/pdf" className="hidden" aria-labelledby="topup-proof-title" onChange={(e) => setTopUpProof(e.target.files?.[0] ?? null)} />
                  <Button variant="outline" className="h-auto min-h-12 w-full gap-2 whitespace-normal" onClick={() => proofRef.current?.click()}>
                    <Upload className="h-4 w-4 shrink-0" /><span className="min-w-0 break-all">{topUpProof ? topUpProof.name : "Choose a file"}</span>
                  </Button>
                </div>
              </>
            )}

            {byCard && (
              <>
                <p className="text-sm text-muted-foreground">You pay on the secure page of {gatewayLabel(payGateway)}{payGateway === "stitch" ? ", by card, Capitec Pay or instant EFT" : ""}. {payChild ? `${payChild.name.split(" ")[0]}'s` : "Your"} account updates by itself once the payment is confirmed.</p>
                {!payInvoices.length && <GatewayPicker />}
              </>
            )}

            <Button
              className="w-full"
              disabled={topUpMutation.isPending || !topUpAmount || Number(topUpAmount) < (payInvoices.length ? 0.01 : 10) || (!byCard && !topUpProof)}
              onClick={() => topUpMutation.mutate({ amount: Number(topUpAmount), method: byCard ? "card" : topUpMethod })}
            >
              {topUpMutation.isPending ? (
                <Loader2 className="w-4 h-4 animate-spin mr-2" />
              ) : null}
              {byCard ? "Go to the secure page" : "Send the proof"} · {money(Number(topUpAmount || 0))}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Pay Fee Dialog */}
      <Dialog open={!!payFeeId} onOpenChange={(open) => { if (!open) { setPayFeeId(null); setPayMode("full"); setPartialAmount(""); } }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Make Payment</DialogTitle>
            <DialogDescription>
              {selectedFeeIds.length} fee{selectedFeeIds.length !== 1 ? "s" : ""} — Outstanding {money(selectedFeeTotal)}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 mt-1">
            <div className="space-y-1">
              {unpaidFees.filter((f: any) => selectedFeeIds.includes(f.id)).map((f: any) => (
                <div key={f.id} className="flex justify-between text-xs">
                  <span className="truncate">{f.fee_label}</span>
                  <span className="font-medium shrink-0 ml-2">{money(Number(f.amount))}</span>
                </div>
              ))}
            </div>

            <Separator />

            {/* Pay Full / Pay Partial toggle */}
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant={payMode === "full" ? "default" : "outline"}
                className="h-10 text-xs"
                onClick={() => { setPayMode("full"); setPartialAmount(""); }}
              >
                Pay in Full
              </Button>
              <Button
                variant={payMode === "partial" ? "default" : "outline"}
                className="h-10 text-xs"
                onClick={() => { setPayMode("partial"); setPartialAmount(""); }}
              >
                Pay Partial
              </Button>
            </div>

            {payMode === "partial" && (
              <div className="space-y-1.5">
                <Label className="text-xs">Amount to pay</Label>
                <Input
                  type="number"
                  min="1"
                  max={selectedFeeTotal}
                  step="0.01"
                  placeholder={`Max ${money(selectedFeeTotal)}`}
                  value={partialAmount}
                  onChange={(e) => setPartialAmount(e.target.value)}
                />
                {Number(partialAmount) > selectedFeeTotal && (
                  <p className="text-[10px] text-destructive">Amount cannot exceed {money(selectedFeeTotal)}</p>
                )}
                {Number(partialAmount) > 0 && Number(partialAmount) < selectedFeeTotal && (
                  <p className="text-[10px] text-muted-foreground">
                    Remaining after payment: {money(selectedFeeTotal - Number(partialAmount))}
                  </p>
                )}
              </div>
            )}

            <Separator />

            {/* Payment method */}
            <div className={cn("grid gap-2", isPayingForOther ? "grid-cols-2" : "grid-cols-3")}>
              {!isPayingForOther && (
                <Button
                  variant={payMethod === "credit" ? "default" : "outline"}
                  className="gap-1.5 h-12 text-xs flex-col"
                  onClick={() => setPayMethod("credit")}
                  disabled={availableCash < actualPayAmount}
                >
                  <Wallet className="w-4 h-4" />
                  Credit
                </Button>
              )}

              <Button
                variant={payMethod === "eft" ? "default" : "outline"}
                className="gap-1.5 h-12 text-xs flex-col"
                onClick={() => setPayMethod("eft")}
              >
                <Building2 className="w-4 h-4" />
                EFT
              </Button>
              <Button
                variant={payMethod === "card" ? "default" : "outline"}
                className="gap-1.5 h-12 text-xs flex-col"
                onClick={() => setPayMethod("card")}
              >
                <CreditCard className="w-4 h-4" />
                Card
              </Button>
            </div>

            {payMethod === "credit" && (
              <Card className="p-3 bg-green-500/5 border-green-500/20">
                <p className="text-xs text-green-700 dark:text-green-400">
                  Pay from your available wallet of {money(availableCash)}
                </p>
              </Card>
            )}

            {payMethod === "eft" && clubSecrets?.bank_name && (
              <Card className="p-3 bg-muted/50 space-y-1">
                <div className="flex items-center justify-between mb-1">
                  <p className="text-[10px] uppercase tracking-wide font-semibold text-muted-foreground">Bank Details</p>
                  <Button size="sm" variant="ghost" className="h-6 text-[10px] gap-1" onClick={copyBankDetails}>
                    <Copy className="w-3 h-3" /> Copy
                  </Button>
                </div>
                {clubSecrets?.bank_name && <p className="text-xs"><span className="text-muted-foreground">Bank:</span> {clubSecrets?.bank_name}</p>}
                {clubSecrets?.bank_account_name && <p className="text-xs"><span className="text-muted-foreground">Account:</span> {clubSecrets?.bank_account_name}</p>}
                {clubSecrets?.bank_account_number && <p className="text-xs"><span className="text-muted-foreground">Number:</span> {clubSecrets?.bank_account_number}</p>}
                {clubSecrets?.bank_branch_code && <p className="text-xs"><span className="text-muted-foreground">Branch:</span> {clubSecrets?.bank_branch_code}</p>}
                <p className="text-xs font-semibold"><span className="text-muted-foreground">Reference:</span> {memberNo} - Fees</p>
              </Card>
            )}

            {payMethod === "eft" && (
              <Card className="p-2.5 bg-amber-500/5 border-amber-500/20">
                <p className="text-[11px] text-amber-700 dark:text-amber-400">
                  After making your EFT, your secretary/admin will confirm receipt and mark the fees as paid.
                </p>
              </Card>
            )}

            {payMethod === "card" && (
              <>
                <Card className="p-3 bg-muted/50">
                  <p className="text-xs text-muted-foreground">
                    Card payment via {gatewayLabel(payGateway)}. You will be redirected to complete the card payment before fees are marked as paid.
                  </p>
                </Card>
                <GatewayPicker />
              </>
            )}

            <Button
              className="w-full"
              disabled={payFeeMutation.isPending || selectedFeeIds.length === 0 || actualPayAmount <= 0 || (payMode === "partial" && Number(partialAmount) > selectedFeeTotal)}
              onClick={() => payFeeMutation.mutate({
                feeIds: selectedFeeIds,
                method: payMethod,
                customAmount: payMode === "partial" ? Number(partialAmount) : undefined,
              })}
            >
              {payFeeMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
              Pay {money(actualPayAmount)} via {payMethod === "credit" ? "Credit" : payMethod.toUpperCase()}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );

  if (memberPilot) {
    const known = String(memberNo) !== "N/A" ? ` · number ${memberNo}` : "";
    const topUp = (amount: number) => { setTopUpAmount(amount.toFixed(2)); setTopUpOpen(true); };
    const [year, month] = monthKey(new Date()).split("-").map(Number);
    const monthName = (back: number) => new Date(Date.UTC(year, month - 1 - back, 1)).toLocaleDateString("en-ZA", { month: "long", timeZone: "UTC" });
    // Invoices that were sent, but don't count in the balance until their last day to pay.
    const comingLines = selectedStatementPeriod === "previous-month" ? [] : futureDueInvoices;
    const once = ({ total, invoices, later }: ReturnType<typeof accountDue>) => (
      <>
        <p>By card{clubSecrets?.bank_name && !invoices.length ? " or EFT" : ""}. {!invoices.length ? "Bar, lights and fees are all paid from your account." : creditBalance > 0 ? `The ${money(creditBalance)} in ${isPayingForOther ? `${accountName}'s` : "your"} account stays there, for courts and the bar.` : "The invoice is paid straight away."}</p>
        <button type="button" className="member-due-pay" onClick={() => { setPayingDue(true); setPayInvoices(invoices); topUp(total); }}>Pay {money(total)}</button>
        {later.map((line) => <p key={line.id}>After this you can pay {line.label}, {money(line.amount)}, due by {shortDate(line.due)}.</p>)}
      </>
    );
    const dueLines = (lines: DueLine[]) => (
      <ul className="member-lines">
        {lines.map((line) => (
          <li key={line.id}><span><b>{line.label}</b>{line.due && (line.due.slice(0, 10) < todayJohannesburg() ? <small className="is-overdue">Overdue, was due by {shortDate(line.due)}</small> : <small>Due by {shortDate(line.due)}</small>)}{line.invoice && <small>Invoice {line.invoice}</small>}</span><strong>{line.amount < 0 ? "- " : ""}{money(Math.abs(line.amount))}</strong></li>
        ))}
      </ul>
    );
    if (!balanceKnown) return (
      <div className="bottom-nav-safe">
        <SEO title="My Account" description="Manage your credit balance and fee payments." path="/my-account" noIndex />
        <PageHeader title="Account" subtitle={isPayingForOther || isViewingAs ? accountName : undefined} />
        <div className="member-account"><div className="member-account-pay">
          {waiting}
          {balanceFailed ? (
            <p role="alert" className="member-account-note">
              <span><b>No connection.</b> We can't get the account now.</span>
              <button type="button" onClick={() => { void refetchTx(); void refetchJournal(); void refetchFees(); void refetchPayer(); }}>Try again</button>
            </p>
          ) : <p role="status" aria-label="Loading" className="member-account-empty"><Loader2 className="w-5 h-5 animate-spin" /></p>}
        </div></div>
        {dialogs}
      </div>
    );
    return (
      <div className="bottom-nav-safe">
        <SEO title="My Account" description="Manage your credit balance and fee payments." path="/my-account" noIndex />
        <PageHeader
          title={money(Math.abs(creditBalance))}
          subtitle={`${creditBalance < 0 ? (isPayingForOther || isViewingAs ? `${accountName} owes the club` : "You owe the club") : isPayingForOther || isViewingAs ? `In ${accountName}'s account` : "In your account"}${known}`}
          actions={(
            <div className="member-title-buttons">
              {/* Paying for somebody else settles what they owe; it never fills their account. */}
              {!isPayingForOther && <button type="button" onClick={() => topUp(100)}>Top up</button>}
              {isPayingForOther && !managedDelegations?.length && <button type="button" onClick={() => setViewAsMemberId(null)}>Back to my account</button>}
              {!isPayingForOther && !isViewingAs && clubId && clubMemberId && club?.tenant_type !== "association" && <SendCreditButton clubId={clubId} memberId={clubMemberId} memberName={accountName} money={money} />}
            </div>
          )}
        />
        {payFor}
        {visitorPass}
        <div className="member-account">
          <div className="member-account-pay">
            {waiting}
            {bookingGate && !bookingGate.allowed && bookingGate.shortfall > 0 && (
              <p className="member-account-note">
                <span>Top up at least <b>{money(bookingGate.shortfall)}</b> to book a court.</span>
                <button type="button" onClick={() => topUp(bookingGate.shortfall)}>Top up {money(bookingGate.shortfall)}</button>
              </p>
            )}
            {bookingGate?.allowed && creditBalance < 0 && bookingGate.requiredBuffer > 0 && <p className="member-account-note">You can still book: this is within your credit or payment arrangement.</p>}
            {pendingTopUps.length > 0 && <p className="member-account-note">{pendingTopUps.length === 1 ? "1 EFT is" : `${pendingTopUps.length} EFTs are`} waiting for the club to confirm.</p>}
            {/* Where it can't be paid as itself, a fee can be paid for somebody else once it counts in their balance: from its due date. */}
            {isPayingForOther && !payableEarly.length && futureDueInvoices.map((fee) => (
              <p key={fee.id} className="member-account-note"><span><b>{fee.fee_label}, {money(Number(fee.amount))}.</b> Not due yet: you can pay it for {accountName} from {shortDate(fee.invoice_due_date)}.</span></p>
            ))}
            {clubId && clubMemberId && (
              <div id="recurring-payments" ref={(el) => {
                if (el && window.location.hash === "#recurring-payments" && !(el as any)._scrolled) {
                  (el as any)._scrolled = true;
                  setTimeout(() => el.scrollIntoView({ behavior: "smooth", block: "start" }), 300);
                }
              }}>
                <PaymentMethodsCard clubId={clubId} clubMemberId={clubMemberId} paymentGateway={recurringGatewayFor(club as any)} memberFeeCategoryId={feeCategoryId} due={(byMonth) => {
                  const due = dueWith(!byMonth);
                  if (due.total > 0) return { lines: dueLines(due.lines), once: once(due) };
                  if (byMonth || isPayingForOther) return null;
                  const coming = accountDue(creditBalance, [], notDue).lines;
                  return { idle: true, lines: <><p>Nothing to pay now.</p>{coming.length > 0 && dueLines(coming)}</>, once: (
                    <>
                      <p>Put money in your account whenever you like. Your next fee is paid from it.</p>
                      <button type="button" className="member-due-pay" onClick={() => topUp(100)}>Top up</button>
                    </>
                  ) };
                }} />
              </div>
            )}
            {!isPayingForOther && <FamilyFeesCard familyFees={familyFees as any[]} money={money} onPayFor={payForFamily} />}
          </div>

          <section className="member-account-month" aria-labelledby="statement-title">
            <h2 id="statement-title">Statement</h2>
            <div role="group" aria-label="Which part" className="member-due-ways">
              {([["this-month", monthName(0)], ["previous-month", monthName(1)], ["full", "Everything"]] as const).map(([value, label]) => (
                <button key={value} type="button" aria-pressed={selectedStatementPeriod === value} onClick={() => setSearchParams((previous) => {
                  const next = new URLSearchParams(previous);
                  if (value === "this-month") next.delete("statement"); else next.set("statement", value);
                  return next;
                }, { replace: true })}>{label}</button>
              ))}
            </div>
            {journalLoading || txLoading || feesLoading ? <p className="member-account-empty"><Loader2 className="w-5 h-5 animate-spin" /></p>
              : !visibleStatementLines.length && !comingLines.length ? <p className="member-account-empty">{selectedStatementPeriod === "full" ? "Nothing on your account yet." : "Nothing in this month."}</p>
              : (
                <ul className="member-lines">
                  {comingLines.map((fee) => (
                    <li key={fee.id}>
                      <span><b>{fee.fee_label}</b><small>{invoiceDate(fee)}, due by {shortDate(fee.invoice_due_date)}</small></span>
                      <span><strong>{money(Number(fee.amount))}</strong><small>not due yet</small></span>
                    </li>
                  ))}
                  {visibleStatementLines.map((line) => (
                    <li key={line.id}>
                      <span><b>{line.description}</b><small>{new Date(line.date).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Johannesburg", ...(selectedStatementPeriod === "full" ? { year: "numeric" } : {}) })}{line.paidLabel ? `, ${line.paidLabel}` : ""}</small></span>
                      <span><strong className={line.credit > 0 ? "is-in" : ""}>{line.credit > 0 ? `+ ${money(line.credit)}` : `- ${money(line.debit)}`}</strong><small>{line.balance > 0 ? `owing ${money(line.balance)}` : `balance ${money(Math.abs(line.balance))}`}</small></span>
                    </li>
                  ))}
                </ul>
              )}
          </section>

          <div className="member-account-rest">
            {!isPayingForOther && <GoBookBalance clubId={club?.id} memberId={activeMember?.id} onStartTopUp={(amt, m) => { setTopUpAmount(amt.toFixed(2)); setTopUpMethod(m); setTopUpOpen(true); }} />}
            {!isPayingForOther && <FamilyInviteCard clubMemberId={selfMemberId} />}
            {!isPayingForOther && <MyFamilyCard clubMemberId={selfMemberId} clubId={club?.id || null} />}
            {!isPayingForOther && !isViewingAs && clubId && clubMemberId && club?.tenant_type !== "association" && <MemberCreditTransfersCard plain clubId={clubId} memberId={clubMemberId} memberName={accountName} money={money} />}
            {!isPayingForOther && <SharedAccessCard clubMemberId={selfMemberId} clubId={club?.id || null} memberName={selfName} />}
            {!isPayingForOther && !isViewingAs && selfMemberId && <AlwaysSharingCard memberId={selfMemberId} />}
            {clubId && clubMemberId && <div className="member-account-small"><MemberFreeLightsNotice memberId={clubMemberId} /><MemberCreditControl clubId={clubId} memberId={clubMemberId} readOnly /></div>}
          </div>
        </div>
        {dialogs}
      </div>
    );
  }

  return (
    <div className="bottom-nav-safe">
      <SEO title="My Account" description="Manage your credit balance and fee payments." path="/my-account" noIndex />
      <PageHeader
        title={isPayingForOther ? `Paying for ${accountName}` : (isViewingAs ? `${accountName}'s Account` : "My Account")}
        subtitle={`Active account: ${accountName}${memberNo !== "N/A" ? ` · #${memberNo}` : (club as any)?.tenant_type === "association" ? " · league number pending" : ""}`}
      />

      {!isPayingForOther && <GoBookBalance clubId={club?.id} memberId={activeMember?.id} onStartTopUp={(amt, m) => { setTopUpAmount(amt.toFixed(2)); setTopUpMethod(m); setTopUpOpen(true); }} />}

      {payFor}

      {visitorPass}





      {/* Credit Balance Card */}
      <motion.div
        className={"px-4 mt-3"}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <Card className="p-4 bg-gradient-to-br from-primary/5 via-background to-accent/5 border-primary/20">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-full bg-primary/10 flex items-center justify-center">
                <Wallet className="w-5 h-5 text-primary" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground font-medium uppercase tracking-wide">
                  {creditBalance >= 0 ? "Account Balance (Available)" : "Net Amount Owing"}
                </p>
                <p className={cn("text-2xl font-bold font-heading", creditBalance >= 0 ? "text-foreground" : "text-destructive")}>
                  {creditBalance < 0 ? "-" : ""}{money(Math.abs(creditBalance))}
                </p>
                <p className="text-[10px] text-muted-foreground mt-0.5">
                  Top-ups less outstanding fees & bar tab
                </p>
              </div>
            </div>
            <Button size="sm" variant="outline" onClick={() => { setTopUpAmount("100"); setTopUpOpen(true); }} className="gap-1.5">
              <Wallet className="w-3.5 h-3.5" />
              Top Up
            </Button>
          </div>

          {clubId && clubMemberId && <MemberCreditControl clubId={clubId} memberId={clubMemberId} readOnly />}
          {clubId && clubMemberId && <MemberFreeLightsNotice memberId={clubMemberId} />}

          {bookingGate && !bookingGate.allowed && bookingGate.shortfall > 0 && (
            <div className="mt-3 p-2.5 rounded-md bg-amber-500/10 border border-amber-500/20 flex items-center justify-between gap-2">
              <p className="text-xs text-amber-700 dark:text-amber-400">
                Top up at least <span className="font-semibold">{money(bookingGate.shortfall)}</span> to be able to book a court.
              </p>
              <Button
                size="sm"
                variant="outline"
                className="shrink-0 h-7 text-[11px]"
                onClick={() => { setTopUpAmount(bookingGate.shortfall.toFixed(2)); setTopUpOpen(true); }}
              >
                Top up {money(bookingGate.shortfall)}
              </Button>
            </div>
          )}

          {bookingGate && bookingGate.allowed && creditBalance < 0 && bookingGate.requiredBuffer > 0 && (
            <p className="mt-2 text-[10px] text-muted-foreground">
              Your balance is within your approved credit or payment arrangement — you can still book a court.
            </p>
          )}

          {pendingTopUps.length > 0 && (
            <div className="mt-3 p-2.5 rounded-md bg-amber-500/10 border border-amber-500/20">
              <p className="text-xs text-amber-700 dark:text-amber-400">
                {pendingTopUps.length} pending top-up{pendingTopUps.length > 1 ? "s" : ""} awaiting admin confirmation
              </p>
            </div>
          )}

          {/* Consolidated payment actions */}
          {(() => {
            const owing = creditBalance < 0 ? Math.abs(creditBalance) : 0;
            if (owing <= 0) return null;
            return (
              <div className="mt-3 space-y-2">
                <Button
                  className="w-full gap-2"
                  onClick={() => { setTopUpAmount(owing.toFixed(2)); setTopUpOpen(true); }}
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  Pay {money(owing)}
                </Button>
                <p className="text-[10px] text-muted-foreground text-center">
                  Pay your account balance — fees and bar items are charged automatically.
                </p>
              </div>
            );
          })()}
        </Card>
      </motion.div>

      {clubId && clubMemberId && (
        <div id="recurring-payments" ref={(el) => {
          if (el && window.location.hash === "#recurring-payments" && !(el as any)._scrolled) {
            (el as any)._scrolled = true;
            setTimeout(() => el.scrollIntoView({ behavior: "smooth", block: "start" }), 300);
          }
        }}>
        <PaymentMethodsCard
          clubId={clubId}
          clubMemberId={clubMemberId}
          paymentGateway={recurringGatewayFor(club as any)}
          memberFeeCategoryId={feeCategoryId}
        />
        </div>
      )}


      {!isPayingForOther && <FamilyInviteCard clubMemberId={selfMemberId} />}

      {!isPayingForOther && !isViewingAs && clubId && clubMemberId && (club as any)?.tenant_type !== "association" && (
        <div className="px-4 mt-4">
          <MemberCreditTransfersCard clubId={clubId} memberId={clubMemberId} memberName={accountName} money={money} />
        </div>
      )}

      {!isPayingForOther && (
        <>
          <MyFamilyCard clubMemberId={selfMemberId} clubId={club?.id || null} />
          <div className="px-4 mt-4">
            <FamilyFeesCard
              familyFees={familyFees as any[]}
              money={money}
              onPayFor={payForFamily}
            />
          </div>
        </>
      )}


      {!isPayingForOther && (
        <SharedAccessCard clubMemberId={selfMemberId} clubId={club?.id || null} memberName={selfName} />
      )}


      {/* Outstanding Fees & Paid sections removed — the wallet above shows the single
          combined net balance (all fees + bar tab − payments) and the Account Statement
          below itemises every line. Showing a separate "fees only" tile was confusing
          when a bar-tab balance was still owing. */}



      {waiting}

      {futureDueInvoices.length > 0 && (
        <section aria-labelledby="issued-invoices-heading" className="px-4 mt-4">
          <h2 id="issued-invoices-heading" className="text-sm font-semibold font-heading mb-2">Issued invoices</h2>
          <Card className="p-3 space-y-3">
            <p className="text-xs text-muted-foreground">
              These invoices are already issued. They do not reduce your available spending balance before their payment due date.
            </p>
            <div className="divide-y">
              {futureDueInvoices.map((invoice: any) => (
                <div key={invoice.id} className="py-2 first:pt-0 last:pb-0 space-y-1">
                  <div className="flex items-start justify-between gap-3 text-sm">
                    <p className="font-medium min-w-0 break-words">{invoice.fee_label}</p>
                    <span className="font-semibold tabular-nums shrink-0">{money(Number(invoice.amount))}</span>
                  </div>
                  {invoice.invoice_number && <p className="text-xs text-muted-foreground">{invoice.invoice_number}</p>}
                  <p className="text-xs text-muted-foreground">
                    Invoice date: {longDate(renewalInvoiceDate(invoice.invoice_issued_at, invoice.invoice_renewal_date))}
                  </p>
                  <p className="text-xs">Payment due: {longDate(invoice.invoice_due_date)}</p>
                </div>
              ))}
            </div>
          </Card>
        </section>
      )}

      {/* Account Statement */}

      <motion.div
        className={"px-4 mt-4 mb-4"}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.15 }}
      >
        <h2 className="text-sm font-semibold font-heading mb-2">Account Statement</h2>
        <div className="flex items-center gap-2 mb-2">
          <Label htmlFor="statement-period" className="text-xs">Show</Label>
          <select
            id="statement-period"
            className="h-9 min-w-0 flex-1 rounded-md border border-input bg-background px-3 text-xs"
            value={selectedStatementPeriod}
            onChange={(event) => {
              const value = event.target.value;
              setSearchParams(previous => {
                const next = new URLSearchParams(previous);
                if (value === "this-month") next.delete("statement");
                else next.set("statement", value);
                return next;
              }, { replace: true });
            }}
          >
            <option value="this-month">This month</option>
            <option value="previous-month">Previous month</option>
            <option value="full">Show full statement</option>
          </select>
        </div>
        {(journalLoading || txLoading || feesLoading) ? (
          <Card className="p-4 flex justify-center">
            <Loader2 className="w-5 h-5 animate-spin text-primary" />
          </Card>
        ) : visibleStatementLines.length > 0 ? (
          <Card className="overflow-hidden border">
            {/* Header */}
            <div className="grid grid-cols-[1fr_80px_80px_90px] gap-1 px-3 py-2 bg-muted/60 border-b text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              <span>Description</span>
              <span className="text-right">Debit</span>
              <span className="text-right">Credit</span>
              <span className="text-right">Balance</span>
            </div>
            {/* Rows */}
            <div className="divide-y">
              {visibleStatementLines.map((line) => (
                <div
                  key={line.id}
                  className={cn(
                    "grid grid-cols-[1fr_80px_80px_90px] gap-1 px-3 py-2 text-xs items-center",
                    line.status === "pending" && "opacity-60 bg-amber-500/5"
                  )}
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">{line.description}</p>
                    <p className="text-[10px] text-muted-foreground">
                      {new Date(line.date).toLocaleDateString("en-ZA", { day: "2-digit", month: "short", year: "numeric" })}
                      {line.status === "pending" && (
                        <Badge variant="secondary" className="ml-1.5 text-[8px] bg-amber-500/10 text-amber-600 py-0 px-1">pending</Badge>
                      )}
                      {line.paidLabel && (
                        <Badge variant="outline" className="ml-1.5 text-[8px] py-0 px-1 text-green-600 border-green-600/40">{line.paidLabel}</Badge>
                      )}
                    </p>
                  </div>
                  <span className={cn("text-right tabular-nums", line.debit > 0 && "text-destructive")}>
                    {line.debit > 0 ? money(line.debit) : ""}
                  </span>
                  <span className={cn("text-right tabular-nums", line.credit > 0 && "text-green-600")}>
                    {line.credit > 0 ? money(line.credit) : ""}
                  </span>
                  <span className={cn(
                    "text-right font-semibold tabular-nums",
                    line.balance < 0 ? "text-green-600" : line.balance > 0 ? "text-destructive" : ""
                  )}>
                    {line.balance < 0 ? "+" : line.balance > 0 ? "-" : ""}{money(Math.abs(line.balance))}
                  </span>
                </div>
              ))}
            </div>
          </Card>
        ) : (
          <Card className="p-3 text-center text-sm text-muted-foreground">
            {selectedStatementPeriod === "full" ? "No transactions yet" : selectedStatementPeriod === "previous-month" ? "No transactions for the previous month" : "No transactions this month"}
          </Card>
        )}
      </motion.div>

      {dialogs}

      {/* Pay Bar Tab Dialog removed — bar items now flow into the unified account
          statement as charges; payments are made via Top Up only. */}
      <BackToDashboard />
    </div>
  );
}
