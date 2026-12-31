import { shownGroupLabel } from "@/lib/tournament-formats/group-labels";
import { ReportPaymentButton } from "@/components/tournaments/ReportPaymentDialog";
import { entryDueCents, tierSummary } from "@/lib/tournaments/entry-fee";
import { useChampFeeTiers } from "@/hooks/use-champ-fee-tiers";
import { PartnerFeeOptions, type PartnerPayScope } from "@/components/tournaments/PartnerFeeOptions";
import { useState, useEffect, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { fromExt } from "@/lib/supabase-ext";
import { supabase } from "@/integrations/supabase/client";
import { deriveEntryFeeState, canReportPayment, canChoosePayment } from "@/lib/tournaments/entry-fee-state";
import { useClubMembers } from "@/hooks/use-club";
import { useClubCurrency } from "@/hooks/use-currency";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Trophy, Loader2, CreditCard, Check, Landmark, Copy, Search } from "lucide-react";
import { toast } from "sonner";
import { EftPaymentPanel } from "@/components/payments/EftPaymentPanel";
import { acceptsAccountCharge, accountChargeLabel } from "@/lib/tournaments/payment-methods";
import { GroupEntryCard } from "@/components/tournaments/GroupEntryCard";
import { isAdminEnteredRegistration } from "@/lib/tournaments/admin-entry";
import { entrantStatusLabel } from "@/lib/tournaments/entrant-status";
import { isPlayerEligibleForCategory, validatePairComposition, type CompetitionCategory } from "@/lib/leagues/category";

import {
  isSupportedGateway, readReturnSession, clearReturnParams,
  clearPendingClubSession, startClubCheckout, verifyClubCheckout, pollStitchPayment,
  type GatewayId,
} from "@/lib/club-payments";

interface Props {
  champ: any;
  clubId: string;
  memberId: string;
  paymentGateway: string | null;
  allowSelfSignup?: boolean;
}

const GENDER_LABELS: Record<string, string> = { men: "Men's", ladies: "Ladies'", mixed: "Mixed" };

export function TournamentRegisterCard({ champ, clubId, memberId, paymentGateway, allowSelfSignup }: Props) {
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: members = [] } = useClubMembers(clubId);
  const { format: fmtMoney } = useClubCurrency();
  const money = (n: number) => fmtMoney(n, 2);
  const [partnerId, setPartnerId] = useState<string>("");
  const [partnerOpen, setPartnerOpen] = useState(false);
  const [showEft, setShowEft] = useState(false);

  const { data: bankDetails } = useQuery({
    queryKey: ["club-bank-details", clubId],
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("get_club_bank_details", { _club_id: clubId });
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      return (row || null) as null | {
        bank_name: string | null;
        bank_account_name: string | null;
        bank_account_number: string | null;
        bank_branch_code: string | null;
        bank_reference: string | null;
      };
    },
    enabled: !!clubId && showEft,
  });

  const markPendingEft = useMutation({
    mutationFn: async (regId: string) => {
      const { error } = await fromExt("club_champs_registrations")
        .update({ status: "pending_eft" })
        .eq("id", regId);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Marked as paying by EFT — admin will confirm once received.");
      qc.invalidateQueries({ queryKey: ["my-champ-reg", champ.id, memberId] });
      qc.invalidateQueries({ queryKey: ["tournament-registrations", champ.id] });
    },
    onError: (e: any) => toast.error(e.message || "Could not update payment method"),
  });

  const chargeToAccount = useMutation({
    mutationFn: async (regId: string) => {
      const { data, error } = await (supabase as any).rpc("charge_tournament_entry_to_account", {
        p_registration_id: regId,
      });
      if (error) throw error;
      return data as any;
    },
    onSuccess: (res) => {
      if (res?.charged === false) {
        toast.info(res?.reason === "already_paid"
          ? "This entry fee is already paid — nothing was added to your account."
          : "No entry fee is payable for this tournament.");
      } else {
        toast.success(res?.already
          ? "This entry fee is already on your member account."
          : `${money(entryFee)} was added to your account at the club hosting this tournament.`);
      }
      qc.invalidateQueries({ queryKey: ["my-champ-reg", champ.id, memberId] });
      qc.invalidateQueries({ queryKey: ["tournament-registrations", champ.id] });
      qc.invalidateQueries({ queryKey: ["step-regs", champ.id] });
      qc.invalidateQueries({ queryKey: ["member-fees"] });
      qc.invalidateQueries({ queryKey: ["member-account"] });
    },
    onError: (e: any) => toast.error(e.message || "Could not add the entry fee to your account"),
  });

  const copyBankDetails = () => {
    if (!bankDetails) return;
    const ref = `${champ?.name ? champ.name.slice(0, 20) : "Tournament"}`.replace(/\s+/g, "-");
    const parts = [
      bankDetails.bank_name && `Bank: ${bankDetails.bank_name}`,
      bankDetails.bank_account_name && `Account: ${bankDetails.bank_account_name}`,
      bankDetails.bank_account_number && `Number: ${bankDetails.bank_account_number}`,
      bankDetails.bank_branch_code && `Branch: ${bankDetails.bank_branch_code}`,
      `Reference: ${ref}`,
      `Amount: R${entryFee.toFixed(2)}`,
    ].filter(Boolean);
    navigator.clipboard.writeText(parts.join("\n"));
    toast.success("Bank details copied");
  };

  const eventFee = Number(champ?.entry_fee_cents || 0) / 100;
  // Fee per event: an entry in several events owes the event fee once per event.
  const paymentRequired = !!champ?.payment_required && eventFee > 0;
  const configuredMethods: string[] = Array.isArray(champ?.payment_methods) ? champ.payment_methods : [];
  const hasMethodConfig = configuredMethods.length > 0;
  const acceptsCard = configuredMethods.includes("card");
  // If the organiser configured nothing, fall back to EFT so members always have a way to pay.
  const acceptsEft = hasMethodConfig ? configuredMethods.includes("eft") : true;
  const acceptsAccount = acceptsAccountCharge(champ?.payment_methods);
  const cardReady = acceptsCard && isSupportedGateway(paymentGateway);
  const isDoubles = champ?.match_type === "doubles";
  const partnerByPlayers = champ?.partner_mode === "players";
  const { data: categoryRecord, isLoading: categoriesLoading } = useQuery({
    queryKey: ["tournament-category-types", champ?.id, clubId],
    queryFn: async () => {
      const { data, error } = await fromExt("tournaments").select("beta_lifecycle").eq("id", champ.id).eq("club_id", clubId).maybeSingle();
      if (error) throw error;
      return (data as any)?.beta_lifecycle?.category_types as Record<string, CompetitionCategory> | undefined;
    },
    enabled: !!champ?.id && !!clubId,
  });
  const typedCategories = categoryRecord ?? null;
  const [chosenDivision, setChosenDivision] = useState("");
  const { data: divisionOptions = [] } = useQuery({
    queryKey: ["champ-division-options", champ?.id, memberId],
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("tournament_division_options", { p_champ_id: champ.id, p_member_id: memberId });
      if (error) throw error;
      return (data ?? []) as Array<{ group_number: number; label: string; match_type: string }>;
    },
    enabled: !!typedCategories && !!memberId,
  });
  const activeDivision = Number(chosenDivision || (divisionOptions.length === 1 ? divisionOptions[0].group_number : 0));
  const selectedType = typedCategories?.[String(activeDivision)];
  const memberGender = (members as any[]).find((m) => m.id === memberId)?.gender;
  const canEnterTyped = !categoriesLoading && (!typedCategories || (activeDivision > 0 && divisionOptions.some((d) => Number(d.group_number) === activeDivision) && isPlayerEligibleForCategory(memberGender, selectedType)));

  const { data: myReg, refetch } = useQuery({
    queryKey: ["my-champ-reg", champ.id, memberId],
    queryFn: async () => {
      const { data, error } = await fromExt("club_champs_registrations")
        .select("*, partner:partner_member_id(id, name, profiles:user_id(name))")
        .eq("champ_id", champ.id)
        .eq("club_member_id", memberId)
        .maybeSingle();
      if (error) throw error;
      return data as any | null;
    },
    enabled: !!champ?.id && !!memberId,
  });
  // The account charge linked to this entry — the truth behind "charged to member account".
  const feePaymentId = (myReg as any)?.fee_payment_id as string | undefined;
  const { data: linkedCharge, isFetched: chargeLoaded, refetch: refetchCharge } = useQuery({
    queryKey: ["my-champ-reg", champ.id, memberId, "charge", feePaymentId],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("club_member_fee_payments").select("id, amount, paid").eq("id", feePaymentId!).maybeSingle();
      if (error) throw error;
      return (data ?? null) as { id: string; amount: number; paid: boolean } | null;
    },
    enabled: !!feePaymentId,
    refetchOnWindowFocus: true,
  });
  // Per-event prices (tournaments.division_fees) — the server is authoritative for what I owe.
  const { data: divisionFees } = useQuery({
    queryKey: ["champ-division-fees", champ?.id],
    queryFn: async () => {
      const { data, error } = await fromExt("tournaments").select("division_fees").eq("id", champ.id).maybeSingle();
      if (error) throw error;
      return ((data as any)?.division_fees ?? null) as Record<string, number> | null;
    },
    enabled: !!champ?.id,
  });
  const feeTiers = useChampFeeTiers(champ?.id);
  const { data: serverDueCents } = useQuery({
    queryKey: ["my-champ-reg-due", myReg?.id, myReg?.division_choices, myReg?.partner_member_id, myReg?.status],
    queryFn: async () => {
      // Total I owe: my own events plus any partner shares I promised to cover.
      const { data, error } = await (supabase as any).rpc("champ_member_total_due_cents", { p_champ_id: champ.id, p_member_id: memberId });
      if (error) throw error;
      return Number(data ?? 0);
    },
    refetchOnWindowFocus: true,
    enabled: !!myReg?.id,
  });
  const entryFee = (serverDueCents ?? entryDueCents(Math.round(eventFee * 100), (myReg as any)?.division_choices, [], feeTiers)) / 100;
  const feeState = deriveEntryFeeState(myReg as any, linkedCharge, Math.round(entryFee * 100), { chargeLoaded: !feePaymentId || chargeLoaded });
  const myEventLabels = (() => {
    const groups = Array.isArray(myReg?.division_choices) ? Array.from(new Set((myReg.division_choices as any[]).map(Number))) : [];
    const labels = (champ?.group_labels || {}) as Record<string, string>;
    return groups.map((g) => {
      const cents = feeTiers ? 0 : divisionFees?.[String(g)] ?? Math.round(eventFee * 100);
      return `${shownGroupLabel(champ, g) || labels[String(g)] || `Event ${g}`}${cents > 0 ? ` (${money(cents / 100)})` : ""}`;
    });
  })();

  const verifiedRef = useRef<string | null>(null);
  useEffect(() => {
    const ctx = searchParams.get("ctx");
    if (ctx && ctx !== "tournament") return;
    const found = readReturnSession(searchParams, window.location.pathname);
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
          toast.info("TEST payment succeeded — the entry fee was NOT marked paid.", { duration: 10000 });
        } else if (status === "completed") {
          clearPendingClubSession(gateway, sid);
          toast.success("Entry fee paid — you're registered!");
          refetch();
        } else if (status === "failed") {
          clearPendingClubSession(gateway, sid);
          toast.error(
            gateway === "yoco"
              ? "Your bank declined the card. Enable Online / Internet Purchases in your FNB or Absa app, then try again — or use Google Pay / EFT."
              : "The payment did not go through. No money was taken — please try again.",
            { duration: 12000 },
          );
        } else if (status === "expired") {
          clearPendingClubSession(gateway, sid);
          toast.error("Payment expired.");
        } else if (status === "cancelled") {
          clearPendingClubSession(gateway, sid);
          toast.info("Payment cancelled.");
        } else if (statusHint === "failure") {
          toast.info("Gateway returned before final confirmation. I'll keep checking this payment in the background.");
        } else if (cancelled) {
          toast.info("Payment returned without a final result yet. I'll keep checking when you open this page again.");
        } else {
          toast.info("Payment still processing. I'll keep checking when you open this page again.");
        }
      } catch (e: any) {
        toast.error(e.message || "Could not verify payment");
      } finally {
        const next = clearReturnParams(searchParams);
        next.delete("ctx");
        setSearchParams(next, { replace: true });
      }
    })();
  }, [searchParams, setSearchParams, refetch]);

  const register = useMutation({
    mutationFn: async () => {
      if (!canEnterTyped) throw new Error("Select an eligible category first");
      const status = paymentRequired ? "pending_payment" : "paid";
      const { data, error } = await fromExt("club_champs_registrations").insert({
        champ_id: champ.id,
        club_member_id: memberId,
        ...(typedCategories ? { division_choices: [activeDivision] } : {}),
        status,
      }).select("id").single();
      if (error) throw error;
      return data;
    },
    onSuccess: async (reg) => {
      qc.invalidateQueries({ queryKey: ["my-champ-reg", champ.id, memberId] });
      if (paymentRequired) {
        toast.info("Registered — choose how to settle your entry fee below.");
      } else {
        toast.success("You're registered!");
      }
    },
    onError: (e: any) => toast.error(e.message),
  });

  const launchPayment = async (regId: string, payScope?: PartnerPayScope) => {
    try {
      if (!isSupportedGateway(paymentGateway)) {
        throw new Error("No supported online payment gateway is configured for this club.");
      }
      const res = await startClubCheckout(paymentGateway as GatewayId, {
        clubId, clubMemberId: memberId,
        amount: entryFee, purpose: "tournament",
        champ_registration_id: regId,
        description: `${champ.name} entry fee`,
        ...(payScope ? { pay_scope: payScope } : {}),
        returnPath: `${window.location.pathname}?ctx=tournament`,
      });
      // Stitch leaves the payer on its own completion page, so poll from here.
      if (paymentGateway === "stitch" && (res as any)?.keptOpen && res.session_id) {
        toast.info("Complete the payment in the Stitch tab — this page will update automatically.");
        const status = await pollStitchPayment(res.session_id);
        if (status === "completed") {
          clearPendingClubSession("stitch", res.session_id);
          toast.success("Entry fee paid — you're in!");
          qc.invalidateQueries({ queryKey: ["my-champ-reg", champ.id, memberId] });
          qc.invalidateQueries({ queryKey: ["tournament-registrations", champ.id] });

        } else if (status === "failed" || status === "expired" || status === "cancelled") {
          clearPendingClubSession("stitch", res.session_id);
          toast.error("The entry fee payment did not go through. No money was taken.");
        }
      }

    } catch (e: any) {
      toast.error(e.message || "Could not start payment");
    }
  };

  // Registers me (if needed) AND my partner in one go. Partner may be any eligible
  // club member — they do not have to have registered themselves first.
  const choosePartner = useMutation({
    mutationFn: async () => {
      if (!partnerId) throw new Error("Pick a partner");
      if (typedCategories) throw new Error("Choose a partner through the category entry form");
      if (!canEnterTyped) throw new Error("Select an eligible category first");
      if (typedCategories && !validatePairComposition([memberGender, (members as any[]).find((m) => m.id === partnerId)?.gender], selectedType, { requireMixedPair: selectedType === "mixed" }).valid) throw new Error("This pair is not eligible for the selected category");
      const { error } = await (supabase as any).rpc("register_doubles_pair", {
        _champ_id: champ.id,
        _member_id: memberId,
        _partner_member_id: partnerId,
      });
      if (error) throw error;
    },
    onSuccess: async (_d, _v) => {
      toast.success(
        paymentRequired
          ? "You and your partner are entered — each of you still needs to pay the entry fee."
          : "You and your partner are entered!",
      );
      setPartnerId("");
      setPartnerOpen(false);
      await refetch();
      qc.invalidateQueries({ queryKey: ["champ-registered-others", champ.id, memberId] });
      qc.invalidateQueries({ queryKey: ["tournament-registrations", champ.id] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  // Existing registrations, used to hide members who are already paired up.
  const { data: registeredOthers = [] } = useQuery({
    queryKey: ["champ-registered-others", champ.id, memberId],
    queryFn: async () => {
      const { data, error } = await fromExt("club_champs_registrations")
        .select("club_member_id, partner_member_id, status")
        .eq("champ_id", champ.id)
        .neq("status", "cancelled");
      if (error) throw error;
      return (data || []) as any[];
    },
    enabled: !!champ?.id && champ?.match_type === "doubles" && champ?.partner_mode === "players",
  });

  const eligiblePartners = (() => {
    const g = champ?.gender;
    const takenIds = new Set<string>();
    const registeredPaid = new Set<string>();
    registeredOthers.forEach((r: any) => {
      if (r.partner_member_id) {
        takenIds.add(r.club_member_id);
        takenIds.add(r.partner_member_id);
      }
      if (r.status === "paid" || r.status === "waived") registeredPaid.add(r.club_member_id);
    });
    let list = members.filter((m: any) => m.id !== memberId && !takenIds.has(m.id));
    if (g === "men") list = list.filter((m: any) => m.gender && ["men", "male", "m"].includes(m.gender.toLowerCase()));
    else if (g === "ladies") list = list.filter((m: any) => m.gender && ["ladies", "female", "f", "women"].includes(m.gender.toLowerCase()));
    if (typedCategories) list = [];
    // Where an entry fee applies, a partner must have registered and paid first.
    if (paymentRequired) list = list.filter((m: any) => registeredPaid.has(m.id));
    return list;
  })();


  const now = new Date();
  const closesAt = champ?.registration_closes_at ? new Date(champ.registration_closes_at) : null;
  const opensAt = champ?.registration_opens_at ? new Date(champ.registration_opens_at) : null;
  const notYetOpen = opensAt && now < opensAt;
  const isClosed = (closesAt && now > closesAt) || champ?.entries_locked;

  const getName = (p: any) => p?.name || p?.profiles?.name || "Unknown";

  const partnerPicker = (ctaLabel: string) => (
    <div className="flex items-center gap-2">
      <Popover open={partnerOpen} onOpenChange={setPartnerOpen}>
        <PopoverTrigger asChild>
          <Button variant="outline" size="sm" role="combobox" className="h-8 text-xs flex-1 justify-between font-normal">
            <span className="truncate">
              {partnerId ? getName(eligiblePartners.find((m: any) => m.id === partnerId)) : "Search club members…"}
            </span>
            <Search className="w-3 h-3 opacity-60 shrink-0" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="p-0 w-[--radix-popover-trigger-width] min-w-[220px]" align="start">
          <Command>
            <CommandInput placeholder="Type a name…" className="h-9 text-xs" />
            <CommandList>
              <CommandEmpty className="py-4 text-xs text-center text-muted-foreground">No available member found.</CommandEmpty>
              <CommandGroup>
                {eligiblePartners.map((m: any) => (
                  <CommandItem
                    key={m.id}
                    value={getName(m)}
                    onSelect={() => { setPartnerId(m.id); setPartnerOpen(false); }}
                    className="text-xs"
                  >
                    {getName(m)}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      <Button
        size="sm"
        className="h-8 text-xs shrink-0"
        onClick={() => choosePartner.mutate()}
        disabled={!partnerId || !canEnterTyped || choosePartner.isPending}
      >
        {choosePartner.isPending && <Loader2 className="w-3 h-3 animate-spin mr-1" />}
        {ctaLabel}
      </Button>
    </div>
  );


  if (champ?.registration_mode === "invite" && !myReg && !allowSelfSignup) return null;

  // Organiser already entered this player (and paired them): this card is the
  // existing entry, never a self-entry form — no group entry, no partner picker.
  const adminEntered = isAdminEnteredRegistration(myReg);
  // An invitation not yet accepted with no category: choose the category on the
  // invitation first. Paying here would take money the entry cannot accept.
  const needsCategoryFirst = !!myReg && !myReg.confirmed_at && !adminEntered
    && !(Array.isArray(myReg.division_choices) && myReg.division_choices.length > 0)
    && !["paid", "waived", "cancelled", "declined", "withdrawn"].includes(String(myReg.status))
    && (!!typedCategories || divisionOptions.length > 1);
  const myCategory = (() => {
    const g = Array.isArray(myReg?.division_choices) ? Number(myReg.division_choices[0]) : NaN;
    if (!Number.isFinite(g)) return null;
    const labels = (champ?.group_labels || {}) as Record<string, string>;
    return shownGroupLabel(champ, g) || labels[String(g)] || null;
  })();

  return (
    <Card className="p-3 mb-2 border-primary/30 bg-primary/5">
      <div className="flex items-start justify-between gap-2 mb-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold flex items-center gap-1.5">
            <Trophy className="w-3.5 h-3.5" /> {champ.name}
          </p>
          <p className="text-[11px] text-muted-foreground">
            {myEventLabels.length > 0
              ? myEventLabels.join(" · ")
              : <>{GENDER_LABELS[champ.gender] || champ.gender} {isDoubles ? "Doubles" : "Singles"}
                  {eventFee > 0 && feeTiers && <> · Entry fee: {tierSummary(feeTiers, (c) => money(c / 100))}</>}
                  {eventFee > 0 && !feeTiers && !divisionFees && <> · {money(eventFee)} entry fee per event</>}</>}
            {closesAt && <> · Closes {closesAt.toLocaleDateString()}</>}
          </p>
        </div>
        {myReg && (
          <Badge variant={myReg.status === "paid" || myReg.status === "waived" ? "default" : "outline"} className="text-[10px]">
            {entrantStatusLabel(myReg as any, { paymentRequired })}
          </Badge>
        )}
      </div>

      {!myReg && (
        <div className="space-y-2">
          {typedCategories && <select aria-label="Entry category" className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs" value={chosenDivision || (divisionOptions.length === 1 ? String(divisionOptions[0].group_number) : "")} onChange={(e) => { setChosenDivision(e.target.value); setPartnerId(""); }}><option value="">Select category</option>{divisionOptions.map((d) => <option key={d.group_number} value={d.group_number}>{d.label}</option>)}</select>}
          {notYetOpen ? (
            <p className="text-xs text-muted-foreground">Registration opens {opensAt?.toLocaleString()}</p>
          ) : isClosed ? (
            <p className="text-xs text-muted-foreground">Registration is closed</p>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <Button size="sm" className="text-xs h-8" onClick={() => register.mutate()} disabled={register.isPending || !canEnterTyped}>
                  {register.isPending && <Loader2 className="w-3 h-3 animate-spin mr-1" />}
                  {entryFee > 0 ? `Register · Pay ${money(entryFee)}` : "Register"}
                </Button>
                {isDoubles && partnerByPlayers && (
                  <span className="text-[11px] text-muted-foreground">on my own — pick a partner later</span>
                )}
              </div>
              {isDoubles && partnerByPlayers && (
                <div className="pt-1 border-t border-border/60">
                  <p className="text-[11px] text-muted-foreground mb-1">Or enter as a pair — search any club member:</p>
                  {partnerPicker("Enter both")}
                  {entryFee > 0 && (
                    <p className="text-[11px] text-muted-foreground mt-1">
                      Each player pays their own {money(entryFee)} entry fee.
                    </p>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}


      {feeState?.kind === "account_charged" && (
        <p className="text-xs text-muted-foreground">
          Entry fee {money(feeState.amountCents / 100)} charged to your member account — settle it with the club as usual.
          {feeState.mismatch && ` This differs from the ${money(entryFee)} now due; the club will check it.`}
        </p>
      )}
      {feeState?.kind === "account_unverified" && (
        <p className="text-xs text-muted-foreground">
          Your entry is marked "on account", but no matching charge is on your member account yet. The club will check it — nothing has been charged.
        </p>
      )}
      {myReg && !needsCategoryFirst && paymentRequired && entryFee > 0 && canReportPayment(feeState) && (
        <ReportPaymentButton champId={champ.id} clubId={clubId} memberId={memberId} suggestedCents={Math.round(entryFee * 100)} />
      )}
      {myReg && !needsCategoryFirst && myReg.partner_member_id && (
        <PartnerFeeOptions registrationId={myReg.id} cardEnabled={cardReady && paymentGateway === "stitch"}
          onPay={(scope) => launchPayment(myReg.id, scope)} onCharged={() => { refetch(); refetchCharge(); }} />
      )}
      {needsCategoryFirst && (
        <p className="text-xs text-muted-foreground rounded-md border border-dashed p-2.5">
          {String((myReg as any)?.fee_status) === "paid"
            ? "Your entry fee is paid. Open your invitation to choose your category and complete your entry."
            : "Open your invitation to choose your category first — the payment options appear after that."}
          {(myReg as any)?.invite_token && (
            <a className="ml-1 font-medium text-primary underline" href={`/i/${(myReg as any).invite_token}`}>Open invitation</a>
          )}
        </p>
      )}
      {myReg && !needsCategoryFirst && canChoosePayment(feeState) && ["pending_payment", "pending_eft", "invited"].includes(String(myReg.status)) && (
        <div className="space-y-2 mt-1">
          <div className="flex flex-wrap items-center gap-2">
            {cardReady && (
              <Button size="sm" className="text-xs h-8" onClick={() => launchPayment(myReg.id)}>
                <CreditCard className="w-3 h-3 mr-1" /> Pay {money(entryFee)} by card
              </Button>
            )}
            {acceptsEft && (
              <Button
                size="sm"
                variant={myReg.status === "pending_eft" ? "default" : "outline"}
                className="text-xs h-8"
                onClick={() => {
                  setShowEft(true);
                  if (myReg.status !== "pending_eft") markPendingEft.mutate(myReg.id);
                }}
              >
                <Landmark className="w-3 h-3 mr-1" /> Pay {money(entryFee)} by EFT
              </Button>
            )}
            {acceptsAccount && myReg.status !== "pending_eft" && (
              <Button
                size="sm"
                variant="outline"
                className="text-xs h-8"
                disabled={chargeToAccount.isPending}
                onClick={() => chargeToAccount.mutate(myReg.id)}
              >
                {chargeToAccount.isPending
                  ? <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                  : <CreditCard className="w-3 h-3 mr-1" />}
                {accountChargeLabel(Math.round(entryFee * 100))}
              </Button>
            )}
          </div>

          {acceptsAccount && myReg.status !== "pending_eft" && (
            <p className="text-[11px] text-muted-foreground">
              The entry fee is already listed as outstanding in My Account; this does not charge it twice.
            </p>
          )}

          {acceptsEft && (showEft || myReg.status === "pending_eft") && (
            <EftPaymentPanel
              clubId={clubId}
              clubMemberId={memberId}
              amountLabel={money(entryFee)}
              reference={String(champ?.name || "Tournament").slice(0, 20)}
              proofPath={myReg.proof_url}
              onProofUploaded={async (path) => {
                const { data: auth } = await supabase.auth.getUser();
                const { error } = await fromExt("club_champs_registrations").update({
                  status: "pending_eft",
                  proof_url: path,
                  proof_uploaded_at: new Date().toISOString(),
                  proof_uploaded_by: auth.user?.id || null,
                }).eq("id", myReg.id);
                if (error) throw error;
                await refetch();
                qc.invalidateQueries({ queryKey: ["tournament-registrations", champ.id] });
              }}
            />
          )}


        </div>
      )}

      {adminEntered && (
        <div className="mt-1 mb-2 space-y-0.5 text-xs" data-testid="admin-entry-details">
          <p className="text-muted-foreground">Entered by the organiser — no need to enter again.</p>
          {myCategory && <p>Category: <span className="font-medium">{myCategory}</span></p>}
          {isDoubles && myReg.partner && (
            <p className="flex items-center gap-1">
              <Check className="w-3 h-3 text-primary" />
              Your doubles partner: <span className="font-medium">{getName(myReg.partner)}</span>
            </p>
          )}
        </div>
      )}

      {myReg && !adminEntered && isDoubles && partnerByPlayers && !typedCategories && !categoriesLoading && (
        <div className="mt-2">
          {myReg.partner ? (
            <p className="text-xs text-muted-foreground flex items-center gap-1">
              <Check className="w-3 h-3 text-primary" />
              Partner: <span className="font-medium text-foreground">{getName(myReg.partner)}</span>
            </p>
          ) : (
            partnerPicker("Add your partner")
          )}
        </div>
      )}

      {!notYetOpen && !isClosed && !adminEntered && !typedCategories && !categoriesLoading && (
        <div className="mt-2 pt-2 border-t border-border/60">
          <GroupEntryCard champ={champ} clubId={clubId} memberId={memberId} paymentGateway={paymentGateway} />
        </div>
      )}
    </Card>
  );
}
