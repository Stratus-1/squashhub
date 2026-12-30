import { useChampEntrySummary } from "@/hooks/use-champ-entry-summary";
import { PlayerUnavailabilityCard } from "@/components/tournaments/PlayerUnavailabilityCard";
import { shortDate } from "@/lib/account-due";
import { entryDueCents, ownEvents, feeBreakdownLabel } from "@/lib/tournaments/entry-fee";
import { useChampFeeTiers } from "@/hooks/use-champ-fee-tiers";
import { useTournamentEntrySafeguards } from "@/hooks/use-tournament-entry-safeguards";
import { completeEntryPairs } from "@/lib/tournaments/entry-safeguards";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fromExt } from "@/lib/supabase-ext";
import { useClubMembers } from "@/hooks/use-club";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { EftPaymentPanel } from "@/components/payments/EftPaymentPanel";
import { isSupportedGateway, startClubCheckout, pollStitchPayment, clearPendingClubSession, type GatewayId } from "@/lib/club-payments";
import { CalendarClock, Check, CheckCircle, CreditCard, Landmark, Loader2, RefreshCw, Search, Users } from "lucide-react";
import { DoublesPartnerPicker } from "@/components/tournaments/DoublesPartnerPicker";
import { entryHasDoubles, fetchPairingState, partnersCompleteForPayment } from "@/lib/tournaments/doubles";
import { acceptsAccountCharge, accountChargeLabel } from "@/lib/tournaments/payment-methods";
import { toast } from "sonner";
import { validatePairComposition, type CompetitionCategory } from "@/lib/leagues/category";

const GENDER_LABELS: Record<string, string> = { men: "Men's", ladies: "Ladies'", mixed: "Mixed", open: "Open" };
const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const money = (cents: number) => `R${(Number(cents || 0) / 100).toFixed(2)}`;
const getName = (p: any) => p?.name || p?.profiles?.name || "Unknown";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  champ: any;
  registration: any;
  paymentGateway: string | null;
  onDone?: () => void;
  /** Marks the originating notification read after a successful accept. */
  onAccepted?: () => Promise<void> | void;
}

/**
 * "Register to accept" flow for tournament invitations. Handles the three
 * invitation shapes:
 *  1. Invited + entry fee  → register, pay (card or EFT + proof), then pick a
 *     partner from players who have already registered and paid.
 *  2. Invited, no fee      → just accept, then pick any eligible club member as
 *     partner (they do not have to register first).
 *  3. Admin-paired doubles → nothing to pick: only confirm you can play.
 */
export function TournamentInviteRegisterDialog({
  open, onOpenChange, champ, registration, paymentGateway, onDone, onAccepted,
}: Props) {
  const qc = useQueryClient();
  const clubId = champ?.club_id as string;
  const memberId = registration?.club_member_id as string;
  const { data: strictEntryChecks = false } = useTournamentEntrySafeguards(champ?.id, clubId);
  const { data: members = [] } = useClubMembers(clubId);
  const { data: categoryTypes } = useQuery({
    queryKey: ["tournament-category-types", champ?.id, clubId],
    queryFn: async () => {
      const { data, error } = await fromExt("tournaments").select("beta_lifecycle").eq("id", champ.id).eq("club_id", clubId).maybeSingle();
      if (error) throw error;
      return (data as any)?.beta_lifecycle?.category_types as Record<string, CompetitionCategory> | undefined;
    },
    enabled: open && !!champ?.id && !!clubId,
  });
  const [partnerId, setPartnerId] = useState("");
  const [partnerOpen, setPartnerOpen] = useState(false);
  const [showEft, setShowEft] = useState(false);
  const [chosenDivisions, setChosenDivisions] = useState<number[]>([]);
  const [divisionError, setDivisionError] = useState("");
  // WhatsApp group opt-in, chosen at entry time. Default on; unticking means
  // the organiser's group join link is never sent to this player.
  const [waGroupOptIn, setWaGroupOptIn] = useState<boolean>(registration?.whatsapp_group_opt_in !== false);

  // Divisions this member may enter — the invitee ticks the ones they want.
  const { data: divisionOptions = [], isLoading: divisionsLoading } = useQuery({
    queryKey: ["champ-division-options", champ?.id, memberId],
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("tournament_division_options", {
        p_champ_id: champ.id,
        p_member_id: memberId,
      });
      if (error) throw error;
      return (Array.isArray(data) ? data : [])
        .map((d: any) => ({
          group_number: Number(d?.group_number),
          label: String(d?.label || "").trim() || `League ${d?.group_number}`,
          match_type: d?.match_type ?? null,
        }))
        .filter((d: any) => Number.isFinite(d.group_number) && d.group_number > 0);
    },
    enabled: open && !!champ?.id && !!memberId,
  });

  // Gender confirmation: the invited club's record decides Mens/Ladies
  // categories, and club records are sometimes wrong or empty.
  const needsGender = !!categoryTypes && Object.values(categoryTypes).some((t) => t === "mens" || t === "ladies");
  const { data: savedGender } = useQuery({
    queryKey: ["invite-member-gender", memberId],
    queryFn: async () => {
      const { data } = await supabase.from("club_members").select("gender").eq("id", memberId).maybeSingle();
      return normaliseGender((data as any)?.gender);
    },
    enabled: open && !!memberId && needsGender,
  });
  const [genderOk, setGenderOk] = useState<"Men" | "Ladies" | null>(null);
  const [genderBusy, setGenderBusy] = useState(false);
  const confirmGender = async (g: "Men" | "Ladies") => {
    setGenderBusy(true);
    const { error } = await (supabase as any).rpc("champ_confirm_gender", {
      p_champ_id: champ.id, p_token: (registration as any)?.invite_token || null, p_verify: null, p_gender: g,
    });
    setGenderBusy(false);
    if (error) { toast.error(error.message); return; }
    setGenderOk(g);
    setChosenDivisions([]);
    await qc.invalidateQueries({ queryKey: ["champ-division-options", champ?.id, memberId] });
    await qc.invalidateQueries({ queryKey: ["invite-member-gender", memberId] });
  };
  const genderPending = needsGender && !registration?.confirmed_at && !genderOk;
  const mustChooseDivision = divisionOptions.length > 1;
  /**
   * Bells is time-capped: every league plays simultaneously until the bell, so
   * a player can only ever be in ONE league. Other formats allow multi-entry.
   */
  const singleDivisionOnly = champ?.scoring_mode === "time_capped_points";

  useEffect(() => {
    const existing = (registration?.division_choices || []).map((n: any) => Number(n))
      .filter((n: number) => divisionOptions.some((d: any) => d.group_number === n));
    if (existing.length > 0) setChosenDivisions(singleDivisionOnly ? [existing[0]] : existing);
    else if (divisionOptions.length === 1) setChosenDivisions([divisionOptions[0].group_number]);
  }, [divisionOptions, registration?.division_choices, singleDivisionOnly]);

  const toggleDivision = (gn: number) => {
    setDivisionError("");
    if (singleDivisionOnly) {
      setChosenDivisions([gn]);
      return;
    }
    setChosenDivisions((prev) =>
      prev.includes(gn) ? prev.filter((n) => n !== gn) : [...prev, gn].sort((a, b) => a - b),
    );
  };




  // Fee per event (server-authoritative once the entry exists; local estimate while choosing events).
  const { data: feeBreakdown } = useQuery({
    queryKey: ["champ-fee-breakdown", registration?.id, (registration as any)?.division_choices, (registration as any)?.status],
    queryFn: async () => {
      const { data } = await (supabase as any).rpc("champ_registration_fee_breakdown", { p_registration_id: registration.id });
      return data as { event_fee_cents: number; events: number; own_events: number; own_due_cents: number } | null;
    },
    enabled: !!registration?.id,
  });
  const feeTiers = useChampFeeTiers(champ?.id);
  const eventFeeCents = Number(champ?.entry_fee_cents || 0);
  const localEvents = chosenDivisions.length ? chosenDivisions : (registration as any)?.division_choices;
  const confirmedEntry = !!(registration as any)?.confirmed_at;
  const entryFeeCents = confirmedEntry && feeBreakdown ? Number(feeBreakdown.own_due_cents || 0) : entryDueCents(eventFeeCents, localEvents, [], feeTiers);
  const feeEvents = confirmedEntry && feeBreakdown ? Number(feeBreakdown.own_events || 0) : ownEvents(localEvents);
  const paymentRequired = !!champ?.payment_required && eventFeeCents > 0;
  const methods = (champ?.payment_methods || []) as string[];
  const acceptsCard = methods.includes("card");
  // If the organiser configured nothing, fall back to EFT so members always have a way to pay.
  const acceptsEft = methods.length > 0 ? methods.includes("eft") : true;
  const acceptsAccount = acceptsAccountCharge(methods);
  const gatewayReady = acceptsCard && isSupportedGateway(paymentGateway);
  const isDoubles = entryHasDoubles(champ?.match_type, (divisionOptions as any[]).map((d) => d.match_type));
  const playerPicksPartner = isDoubles && champ?.partner_mode === "players";
  const adminPairs = isDoubles && !playerPicksPartner;

  const status = String(registration?.status || "");
  const accepted = !!registration?.confirmed_at;
  const settled = status === "paid" || status === "waived";
  const feeOutstanding = paymentRequired && !settled;
  /**
   * A doubles entry is only a real entry once a partner is named, so partner
   * selection is required as soon as the player has accepted — with or without
   * an outstanding entry fee. When a fee applies the pair simply stays unlocked
   * until both entries are paid, and the player says who is paying.
   */
  const canPickPartner = playerPicksPartner && accepted;

  /** Doubles divisions this player entered — one partner slot each. */
  const doublesPickerDivisions = useMemo(
    () =>
      (divisionOptions as any[])
        .filter(
          (d) =>
            (chosenDivisions.length === 0 || chosenDivisions.includes(d.group_number)) &&
            (String(d.match_type || "").toLowerCase() === "doubles" || (isDoubles && !d.match_type)),
        )
        .map((d) => ({ group_number: d.group_number, label: d.label, match_type: "doubles" as const })),
    [divisionOptions, chosenDivisions, isDoubles],
  );
  // Partner first, then pay: a player who picks their own doubles partner sees
  // the payment options only once every doubles category they entered has a
  // pairing (same rule and cache as the invitation link; fails open on errors).
  const partnerGate = canPickPartner && doublesPickerDivisions.length > 0;
  // Shared family logins: act as THIS invitation's player via its own token, never
  // "whoever the login resolves to" (that removed Jan's Mens pair from Tiaan's profile).
  const playerToken: string | null = (registration as any)?.invite_token || null;
  const pairingQ = useQuery({
    queryKey: ["champ-pairing-state", String(champ?.id || ""), playerToken || "auth", "unverified"],
    queryFn: () => fetchPairingState(String(champ?.id), { token: playerToken, verify: null }),
    enabled: open && !!champ?.id && partnerGate,
    retry: false,
  });
  const partnersReadyForPayment = !partnerGate
    || (!strictEntryChecks && (!!registration?.partner_member_id && doublesPickerDivisions.length <= 1 || pairingQ.isError))
    || (pairingQ.isSuccess && (strictEntryChecks ? completeEntryPairs : partnersCompleteForPayment)(pairingQ.data, doublesPickerDivisions.map((d) => d.group_number)));

  /** One saved partner only completes a single-doubles entry; with several doubles categories each one gets its own partner choice. */
  const partnerDone = !!registration?.partner_member_id && doublesPickerDivisions.length <= 1;

  // Who is already in the draw (used to hide paired-up members and, when a fee
  // applies, to restrict the list to players who registered and paid).
  const { data: others = [] } = useQuery({
    queryKey: ["champ-registered-others", champ?.id, memberId],
    queryFn: async () => {
      const { data, error } = await fromExt("club_champs_registrations")
        .select("club_member_id, partner_member_id, status")
        .eq("champ_id", champ.id)
        .neq("status", "cancelled");
      if (error) throw error;
      return (data || []) as any[];
    },
    enabled: open && !!champ?.id && playerPicksPartner,
  });

  const eligiblePartners = useMemo(() => {
    const taken = new Set<string>();
    const registeredPaid = new Set<string>();
    others.forEach((r: any) => {
      if (r.partner_member_id) {
        taken.add(r.club_member_id);
        taken.add(r.partner_member_id);
      }
      if (r.status !== "cancelled" && r.status !== "declined") registeredPaid.add(r.club_member_id);
    });
    let list = (members as any[]).filter((m) => m.id !== memberId && !taken.has(m.id));
    const g = champ?.gender;
    if (g === "men") list = list.filter((m) => m.gender && ["men", "male", "m"].includes(String(m.gender).toLowerCase()));
    else if (g === "ladies") list = list.filter((m) => m.gender && ["ladies", "female", "f", "women"].includes(String(m.gender).toLowerCase()));
    // With an entry fee, partners are picked from players in this tournament —
    // they do not have to have paid yet; the pair locks once both fees are in.
    if (paymentRequired) list = list.filter((m) => registeredPaid.has(m.id));
    if (categoryTypes) {
      const playerGender = (members as any[]).find((m) => m.id === memberId)?.gender;
      list = list.filter((m) => chosenDivisions.length > 0 && chosenDivisions.every((division) => {
        const type = categoryTypes[String(division)];
        return type && validatePairComposition([playerGender, m.gender], type, { requireMixedPair: type === "mixed" }).valid;
      }));
    }
    return list;
  }, [others, members, memberId, champ?.gender, paymentRequired, categoryTypes, chosenDivisions]);

  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: ["tournament-invite-registration"] });
    await qc.invalidateQueries({ queryKey: ["champ-registered-others", champ?.id, memberId] });
    await qc.invalidateQueries({ queryKey: ["tournament-registrations", champ?.id] });
    await qc.invalidateQueries({ queryKey: ["my-champ-reg", champ?.id, memberId] });
  };

  const accept = useMutation({
    mutationFn: async () => {
      const { data, error } = await (supabase as any).rpc("accept_tournament_invite", {
        p_registration_id: registration.id,
        p_accept: true,
        p_divisions: chosenDivisions.length > 0 ? chosenDivisions : null,
      });
      if (error) throw error;
      // Record the WhatsApp group choice made at entry time. Players who
      // unticked the box are never sent the group join link.
      const { error: optErr } = await fromExt("club_champs_registrations")
        .update({ whatsapp_group_opt_in: waGroupOptIn } as any)
        .eq("id", registration.id);
      if (optErr) throw optErr;
      await onAccepted?.();
      return (data as any)?.status as string;
    },
    onSuccess: async (newStatus) => {
      await refresh();
      const needsPayment = newStatus === "pending_eft" || newStatus === "pending_payment";
      if (playerPicksPartner) {
        toast.success(needsPayment
          ? "You're in! Next: settle your entry fee, then select your doubles partner below."
          : "You're in! Next step: select your doubles partner below.");
      } else if (needsPayment) {
        toast.success("Registered — please settle your entry fee below.");
      } else {
        toast.success("Invitation accepted.");
      }
    },
    onError: (e: any) => toast.error(e.message || "Could not accept the invitation"),
  });

  const payByCard = useMutation({
    mutationFn: async () => {
      if (!isSupportedGateway(paymentGateway)) throw new Error("No supported online payment gateway is configured for this club.");
      const res = await startClubCheckout(paymentGateway as GatewayId, {
        clubId, clubMemberId: memberId,
        amount: entryFeeCents / 100,
        purpose: "tournament",
        champ_registration_id: registration.id,
        description: `${champ.name} entry fee`,
        returnPath: `${window.location.pathname}?ctx=tournament&yoco_registration=${registration.id}`, // read back for every gateway: which entry was paid
      });
      if (paymentGateway === "stitch" && (res as any)?.keptOpen && (res as any)?.session_id) {
        toast.info("Complete the payment in the Stitch tab — this page will update automatically.");
        const st = await pollStitchPayment((res as any).session_id);
        clearPendingClubSession("stitch", (res as any).session_id);
        if (st === "completed") toast.success("Entry fee paid — you're in!");
        else toast.error("The entry fee payment did not go through. No money was taken.");
      }
    },
    onSuccess: refresh,
    onError: (e: any) => toast.error(e.message || "Could not start payment"),
  });

  const markEft = useMutation({
    mutationFn: async () => {
      const { error } = await fromExt("club_champs_registrations").update({ status: "pending_eft" }).eq("id", registration.id);
      if (error) throw error;
    },
    onSuccess: refresh,
  });

  const chargeToAccount = useMutation({
    mutationFn: async () => {
      const { data, error } = await (supabase as any).rpc("charge_tournament_entry_to_account", {
        p_registration_id: registration.id,
      });
      if (error) throw error;
      return data as any;
    },
    onSuccess: (res) => {
      if (res?.charged === false) {
        toast.info("No entry fee is payable for this tournament.");
      } else {
        toast.success(`${money(entryFeeCents)} was added to your account at the club hosting this tournament.`);
      }
      qc.invalidateQueries({ queryKey: ["member-fees"] });
      qc.invalidateQueries({ queryKey: ["member-account"] });
      refresh();
      onOpenChange(false);
      onDone?.();
    },
    onError: (e: any) => toast.error(e.message || "Could not add the entry fee to your account"),
  });

  const saveProof = async (path: string) => {
    const { data: auth } = await supabase.auth.getUser();
    const { error } = await fromExt("club_champs_registrations").update({
      status: "pending_eft",
      proof_url: path,
      proof_uploaded_at: new Date().toISOString(),
      proof_uploaded_by: auth.user?.id || null,
    }).eq("id", registration.id);
    if (error) throw error;
    await refresh();
  };

  const entrySummary = useChampEntrySummary(champ, registration, money);
  const choosePartner = useMutation({
    mutationFn: async () => {
      if (!partnerId) throw new Error("Pick a partner");
      if (categoryTypes) throw new Error("Choose a partner through the category entry form");
      const { error } = await (supabase as any).rpc("register_doubles_pair", {
        _champ_id: champ.id,
        _member_id: memberId,
        _partner_member_id: partnerId,
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      setPartnerId("");
      setPartnerOpen(false);
      toast.success("Partner confirmed.");
      await refresh();
    },
    onError: (e: any) => toast.error(e.message || "Could not set your partner"),
  });

  if (!champ || !registration) return null;

  const selfScheduled = String((champ as any).scheduling_mode || "") === "self";
  const detailRows = [
    entrySummary.eventLabels.length ? entrySummary.eventLabels.join(" · ") : `${GENDER_LABELS[champ.gender] || champ.gender} ${isDoubles ? "Doubles" : "Singles"}`,
    champ.end_date && champ.end_date !== champ.start_date ? `${shortDate(champ.start_date)} to ${shortDate(champ.end_date)}` : shortDate(champ.start_date),
    selfScheduled
      ? "Players arrange their own games — no fixed court times"
      : `${(champ.play_days as number[] | undefined)?.map((d) => DAY_NAMES[d]).join(", ") || "Tournament days"} · ${String(champ.start_time || "").slice(0, 5)} – ${String(champ.end_time || "").slice(0, 5)}`,
    !paymentRequired ? "No entry fee — just accept"
      : entrySummary.totalDueCents != null && entrySummary.eventLabels.length ? `Total due: ${money(entrySummary.totalDueCents)}`
      : `${feeBreakdownLabel(eventFeeCents, feeEvents, money, feeTiers)} entry fee${feeEvents > 1 || feeTiers ? "" : " (per event)"}`,
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="text-base">{champ.name}</DialogTitle>
          <DialogDescription className="text-xs">
            {(registration as any)?.player?.name ? <span className="block font-semibold text-foreground">For {(registration as any).player.name}</span> : null}
            {accepted ? (feeOutstanding ? "Pay your entry fee to confirm your place." : "Your entry") : paymentRequired ? "Register and pay to accept this invitation." : "Accept this invitation to play."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="grid gap-1 text-xs">
            {detailRows.map((row) => (
              <div key={row} className="flex items-center gap-1.5 text-muted-foreground">
                <CalendarClock className="w-3 h-3 shrink-0" /> <span>{row}</span>
              </div>
            ))}
            {adminPairs && (
              <div className="flex items-center gap-1.5 text-muted-foreground">
                <Users className="w-3 h-3 shrink-0" /> <span>Pairs are chosen by the organiser — just confirm you can play.</span>
              </div>
            )}
          </div>

          {genderPending && (
            <div className="space-y-1.5 rounded-md border border-primary/40 p-2">
              <Label className="text-xs">
                {savedGender ? `Your club has you listed as ${savedGender === "Men" ? "a man (Men)" : "a woman (Ladies)"}. Is this correct?` : "Are you entering as a man or a woman?"}
              </Label>
              <div className="flex gap-2">
                {(["Men", "Ladies"] as const).map((g) => (
                  <Button key={g} size="sm" variant={savedGender === g ? "default" : "outline"} className="h-8 flex-1 text-xs" disabled={genderBusy} onClick={() => confirmGender(g)}>
                    {savedGender === g ? `Yes, ${g}` : savedGender ? `No, ${g}` : g}
                  </Button>
                ))}
              </div>
            </div>
          )}

          {/* Division choice — tick every division you want to play in */}
          {!genderPending && divisionOptions.length > 1 && (
            <div className="space-y-1.5">
              <Label className="text-xs">Which do you want to play in?</Label>
              <p className="text-[11px] text-muted-foreground">
                {singleDivisionOnly
                  ? "All leagues play at the same time until the bell — choose one."
                  : "You may enter more than one — tick every division you want to play."}
              </p>
              <div className="space-y-1">
                {divisionOptions.map((d: any) => (
                  <label key={d.group_number} className="flex items-center gap-2 rounded-md border p-2 text-xs cursor-pointer">
                    <Checkbox
                      checked={chosenDivisions.includes(d.group_number)}
                      disabled={accepted}
                      className={singleDivisionOnly ? "rounded-full" : undefined}
                      onCheckedChange={() => toggleDivision(d.group_number)}
                    />
                    <span className="flex-1">{d.label}</span>
                    {d.match_type === "doubles" && (
                      <Badge variant="outline" className="text-[9px] h-4 px-1">Doubles</Badge>
                    )}
                  </label>
                ))}
              </div>
              {divisionError && <p className="text-[11px] text-destructive">{divisionError}</p>}
            </div>
          )}

          {/* Auto-assigned event — the player's league registration picks it for them */}
          {!genderPending && divisionOptions.length === 1 && !accepted && (
            <div className="flex items-center gap-2 rounded-md border p-2 text-xs">
              <span className="text-muted-foreground">You'll play in:</span>
              <span className="font-medium">{divisionOptions[0].label}</span>
              <span className="text-[10px] text-muted-foreground ml-auto">Assigned from your league</span>
            </div>
          )}

          {/* No eligible event — league registration doesn't match anything offered */}
          {!genderPending && !divisionsLoading && divisionOptions.length === 0 && (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 p-2 text-[11px] text-destructive">
              None of this tournament's events matches your league registration — please contact the organiser.
            </div>
          )}

          {!accepted && (
            <label className="flex items-start gap-2 rounded-md border p-2 text-xs cursor-pointer">
              <Checkbox
                checked={waGroupOptIn}
                onCheckedChange={(v) => setWaGroupOptIn(v === true)}
                className="mt-0.5"
              />
              <span className="flex-1">
                Join the tournament WhatsApp group for draws, times and results.
                <span className="block text-[11px] text-muted-foreground">
                  Optional — you'll get the group join link when the organiser shares it. Untick if you don't want it.
                </span>
              </span>
            </label>
          )}

          {/* Step 1 — accept / register */}
          {!accepted ? (
            <div className="space-y-1.5">
              {playerPicksPartner && (
                <p className="text-[11px] text-muted-foreground">
                  <span className="font-medium text-foreground">Step 1:</span> confirm your attendance.
                  <span className="font-medium text-foreground"> Step 2:</span> select your doubles partner — you can do it right here if you've already agreed with someone, or come back later any time before the draw.
                </p>
              )}
              <Button className="w-full h-9 text-xs" disabled={accept.isPending || genderPending || (categoryTypes && !divisionsLoading && divisionOptions.length === 0)} onClick={() => {
                if ((mustChooseDivision || categoryTypes) && chosenDivisions.length === 0) {
                  setDivisionError(singleDivisionOnly
                    ? "Please choose the league you want to play in."
                    : "Please tick at least one division you want to play in.");
                  return;
                }

                setDivisionError("");
                accept.mutate();
              }}>
                {accept.isPending ? <Loader2 className="w-3 h-3 mr-1 animate-spin" /> : <CheckCircle className="w-3 h-3 mr-1" />}
                {playerPicksPartner
                  ? (paymentRequired ? `Confirm & select partner · ${money(entryFeeCents)}` : "Confirm attendance & select partner")
                  : paymentRequired ? `Register to accept · ${money(entryFeeCents)}` : "Accept and confirm I can play"}
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-xs text-primary">
              <Check className="w-3 h-3" />
              <span>{!paymentRequired ? "You're in" : status === "waived" ? "Registered — no entry fee to pay" : settled ? "Registered and paid" : status === "pending_eft" ? "Registered — waiting for your EFT" : "Registered — payment outstanding"}</span>
            </div>
          )}

          {/* Payment — only after every doubles partner is chosen */}
          {strictEntryChecks && accepted && feeOutstanding && pairingQ.isError && (
            <div className="space-y-1">
              <p className="text-xs text-destructive">Partner details could not be checked.</p>
              <Button variant="outline" size="sm" disabled={pairingQ.isFetching} onClick={() => void pairingQ.refetch()}>
                <RefreshCw className="mr-1 h-3 w-3" /> Retry partner check
              </Button>
            </div>
          )}
          {accepted && feeOutstanding && !partnersReadyForPayment && (
            <p className="text-[11px] text-muted-foreground text-center rounded-md border border-dashed p-2.5">
              Step 1: choose your doubles partner below. Step 2: the payment options appear here.
            </p>
          )}
          {accepted && feeOutstanding && partnersReadyForPayment && (
            <div className="space-y-2">
              {gatewayReady && (
                <>
                  <Button size="sm" className="w-full h-8 text-xs" disabled={payByCard.isPending} onClick={() => payByCard.mutate()}>
                    {payByCard.isPending ? <Loader2 className="w-3 h-3 mr-1 animate-spin" /> : <CreditCard className="w-3 h-3 mr-1" />}
                    Pay {money(entryFeeCents)} by card
                  </Button>
                </>
              )}
              {acceptsEft && !showEft && status !== "pending_eft" && (
                <Button size="sm" variant={gatewayReady ? "outline" : "default"} className="w-full h-8 text-xs"
                  onClick={() => { setShowEft(true); markEft.mutate(); }}>
                  <Landmark className="w-3 h-3 mr-1" /> Pay {money(entryFeeCents)} by EFT
                </Button>
              )}
              {acceptsEft && (showEft || status === "pending_eft") && (
                <EftPaymentPanel
                  clubId={clubId}
                  clubMemberId={memberId}
                  amountLabel={money(entryFeeCents)}
                  reference={String(champ.name || "Tournament").slice(0, 20)}
                  proofPath={registration.proof_url}
                  onProofUploaded={saveProof}
                />
              )}
              {acceptsAccount && status !== "pending_eft" && (
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full h-8 text-xs"
                  disabled={chargeToAccount.isPending}
                  onClick={() => chargeToAccount.mutate()}
                >
                  {chargeToAccount.isPending
                    ? <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                    : <CreditCard className="w-3 h-3 mr-1" />}
                  {accountChargeLabel(entryFeeCents)}
                </Button>
              )}
              {acceptsAccount && status !== "pending_eft" && (
                <p className="text-[11px] text-muted-foreground text-center">
                  The entry fee is already listed as outstanding in My Account; this does not charge it twice.
                </p>
              )}
            </div>
          )}

          {accepted && <PlayerUnavailabilityCard champId={String(champ.id)} token={playerToken} />}

          {/* Step 2 — partner (required for every doubles entry) */}
          {canPickPartner && (
            <div className={partnerDone
              ? "pt-2 border-t border-border/60 space-y-1.5"
              : "rounded-md border border-amber-500/40 bg-amber-500/10 p-2.5 space-y-1.5"}>
              <p className={partnerDone
                ? "text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"
                : "text-[11px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400"}>
                {doublesPickerDivisions.length > 1 ? "Step 2 — select a partner for each doubles category (required)" : "Step 2 — select your doubles partner (required)"}
              </p>
              {partnerDone ? (
                <p className="text-xs flex items-center gap-1">
                  <Check className="w-3 h-3 text-primary" /> {getName(registration.partner) || "Partner selected"}
                </p>
              ) : doublesPickerDivisions.length > 0 ? (
                <>
                  <p className="text-[11px] text-amber-700 dark:text-amber-400">
                    {doublesPickerDivisions.length > 1 ? "Your entry is only complete once you name a partner in every doubles category." : "Your doubles entry is only complete once you name a partner."}
                    {paymentRequired
                      ? " You'll also say who is paying — if your partner pays their own entry we send them a confirmation with a payment link."
                      : ""}
                  </p>
                  <DoublesPartnerPicker
                    champId={String(champ.id)}
                    clubId={clubId}
                    token={playerToken}
                    divisions={doublesPickerDivisions}
                    onPay={() => {
                      // Straight from naming a partner to paying — card if the
                      // club has a gateway, otherwise open the EFT details.
                      if (!feeOutstanding) {
                        // Own fee already paid and they chose to cover the
                        // partner: the invitation link settles partner fees.
                        const tok = (registration as any)?.invite_token;
                        if (tok) window.location.assign(`/i/${tok}`);
                        return;
                      }
                      if (gatewayReady) payByCard.mutate();
                      else if (acceptsEft && status !== "pending_eft") { setShowEft(true); markEft.mutate(); }
                    }}
                  />

                </>
              ) : (
                <>
                  <p className="text-[11px] text-amber-700 dark:text-amber-400">
                    Your doubles entry is only complete once you name a partner.
                  </p>
                  <div className="flex items-center gap-2">
                    <Popover open={partnerOpen} onOpenChange={setPartnerOpen}>
                      <PopoverTrigger asChild>
                        <Button variant="outline" size="sm" role="combobox" className="h-8 text-xs flex-1 justify-between font-normal">
                          <span className="truncate">
                            {partnerId ? getName(eligiblePartners.find((m: any) => m.id === partnerId)) : "Search players…"}
                          </span>
                          <Search className="w-3 h-3 opacity-60 shrink-0" />
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent className="p-0 w-[--radix-popover-trigger-width] min-w-[220px]" align="start">
                        <Command>
                          <CommandInput placeholder="Type a name…" className="h-9 text-xs" />
                          <CommandList>
                            <CommandEmpty className="py-4 text-xs text-center text-muted-foreground">
                              {paymentRequired ? "No player in this tournament available yet." : "No available member found."}
                            </CommandEmpty>
                            <CommandGroup>
                              {eligiblePartners.map((m: any) => (
                                <CommandItem key={m.id} value={getName(m)} className="text-xs"
                                  onSelect={() => { setPartnerId(m.id); setPartnerOpen(false); }}>
                                  {getName(m)}
                                </CommandItem>
                              ))}
                            </CommandGroup>
                          </CommandList>
                        </Command>
                      </PopoverContent>
                    </Popover>
                    <Button size="sm" className="h-8 text-xs shrink-0" disabled={!partnerId || choosePartner.isPending}
                      onClick={() => choosePartner.mutate()}>
                      {choosePartner.isPending && <Loader2 className="w-3 h-3 animate-spin mr-1" />} Confirm
                    </Button>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {paymentRequired
                      ? "Pick a player from this tournament — they don't have to have paid yet. Your partner gets a confirmation with a payment link, and the pair locks once both entry fees are in."
                      : "Pick any eligible club member — they don't have to register first. They'll get a confirmation of the pair."}
                  </p>
                </>
              )}
            </div>
          )}

          <p className="text-[11px] text-muted-foreground" data-testid="entry-contact-notice">
            Match contact: your mobile is shared with your scheduled opponents only if you've opted in. It's off unless you turn it on, and entering doesn't change it.{" "}
            <a href="/settings#privacy-contact" className="underline">Manage contact preferences</a>
          </p>
          <Button variant="ghost" size="sm" className="w-full h-8 text-xs"
            onClick={() => { onOpenChange(false); onDone?.(); }}>
            Close
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function normaliseGender(v: unknown): "Men" | "Ladies" | null {
  const g = String(v ?? "").trim().toLowerCase();
  if (["m", "male", "men", "man", "mens", "gents"].includes(g)) return "Men";
  if (["f", "female", "ladies", "lady", "woman", "women"].includes(g)) return "Ladies";
  return null;
}
