import { ChampFeesPanel } from "./ChampFeesPanel";
import { useHasPermission } from "@/hooks/use-club-permissions";
import { useFinancialAccess } from "@/hooks/use-financial-access";
import { entryDueCents, entrantFeeText, tierSummary } from "@/lib/tournaments/entry-fee";
import { useChampFeeTiers } from "@/hooks/use-champ-fee-tiers";
import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { fromExt, rpcExt } from "@/lib/supabase-ext";
import { useClubMembers } from "@/hooks/use-club";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, Plus, X, Check, UserPlus, Lock, Unlock, MessageCircle, FileText } from "lucide-react";
import { toast } from "sonner";
import { isPlayerEligibleForCategory, validatePairComposition, type CompetitionCategory } from "@/lib/leagues/category";
import { openWhatsApp, normalisePhoneForWhatsApp, buildWhatsAppLink } from "@/lib/whatsapp";
import { tournamentLink } from "@/lib/tournaments/tournament-link";
import { entryPayLinks, entryPaidByOthers, type EntryFeeRow } from "@/lib/smart-builder/step-handover";
import {
  classifyEntrant,
  ENTRANT_CATEGORY_VARIANT,
  entrantStatusLabel,
  isParticipatingEntrant,
} from "@/lib/tournaments/entrant-status";
import { withdrawalUpdates } from "@/lib/tournaments/withdraw";
import { awaitingProofCheck, isPaidRow, isPendingRow, matchesRegistrationFilter, partnersOf, type PairRow, type RegistrationFilter } from "@/lib/tournaments/registration-filters";
import { keepPositionGroups } from "@/lib/tournaments/withdraw";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  champ: any; // club_champs row
  clubId: string;
}

export function TournamentRegistrationsDialog({ open, onOpenChange, champ, clubId }: Props) {
  const { canChange: canChangeFinance } = useFinancialAccess(clubId);
  // Paid / unpaid / waive marks need "Mark entries paid" (whole Tournaments includes it).
  const permPaid = useHasPermission("champs.paid");
  const permFees = useHasPermission("fees");
  const permFinance = useHasPermission("finance");
  const canMarkPaid = permPaid || permFees || permFinance;
  const canChange = canChangeFinance && canMarkPaid;
  const qc = useQueryClient();
  const { data: members = [] } = useClubMembers(clubId);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteMemberId, setInviteMemberId] = useState<string>("");
  const [inviteDivision, setInviteDivision] = useState("");
  const [overrideRegId, setOverrideRegId] = useState<string | null>(null);
  const [overridePartnerId, setOverridePartnerId] = useState<string>("");
  const [showCancelled, setShowCancelled] = useState(false);
  const [filter, setFilter] = useState<RegistrationFilter>("all");
  const [search, setSearch] = useState("");
  const [withdrawReg, setWithdrawReg] = useState<any | null>(null);
  const [withdrawGroup, setWithdrawGroup] = useState<string>("all");

  const champId = champ?.id;
  const entryFee = Number(champ?.entry_fee_cents || 0) / 100;
  const feeTiers = useChampFeeTiers(champ?.id);
  const isDoubles = champ?.match_type === "doubles";
  const champGender = champ?.gender as "men" | "ladies" | "mixed";
  const typedCategories = (champ?.beta_lifecycle?.category_types ?? null) as Record<string, CompetitionCategory> | null;
  const chosenType = typedCategories?.[inviteDivision];

  const { data: registrations = [], isLoading } = useQuery({
    queryKey: ["champ-registrations", champId],
    queryFn: async () => {
      const { data, error } = await fromExt("club_champs_registrations")
        .select("*, member:club_member_id(id, name, phone, gender, role, user_id, profiles:user_id(name)), partner:partner_member_id(id, name, phone, profiles:user_id(name))")
        .eq("champ_id", champId)
        .order("created_at");
      if (error) throw error;
      return (data || []) as any[];
    },
    enabled: !!champId && open,
  });

  const { data: signupStatus = [] } = useQuery({
    queryKey: ["champ-signup-status", champId],
    queryFn: async () => {
      const { data, error } = await (await import("@/lib/supabase-ext")).rpcExt("get_champ_signup_status", { _champ_id: champId });
      if (error) throw error;
      return (data || []) as { club_member_id: string; has_account: boolean; has_signed_in: boolean }[];
    },
    enabled: !!champId && open,
  });
  const signupMap = useMemo(() => {
    const m = new Map<string, { has_account: boolean; has_signed_in: boolean }>();
    signupStatus.forEach((s) => m.set(s.club_member_id, { has_account: s.has_account, has_signed_in: s.has_signed_in }));
    return m;
  }, [signupStatus]);


  // Which league(s) of this tournament each player is actually in — a player
  // may be entered in more than one, and may pull out of just one of them.
  const { data: entries = [] } = useQuery({
    queryKey: ["champ-entries", champId],
    queryFn: async () => {
      const { data, error } = await fromExt("club_champs_entries")
        .select("club_member_id, group_number, partner_member_id")
        .eq("champ_id", champId);
      if (error) throw error;
      return (data || []) as any[];
    },
    enabled: !!champId && open,
  });
  // Doubles partners from the pairing board (players pick partners there); the
  // registration's partner column alone misses most pairs.
  const { data: pairRows = [] } = useQuery({
    queryKey: ["champ-registration-pairs", champId],
    queryFn: async () => {
      const { data, error } = await fromExt("champ_doubles_pairs")
        .select("member_a, member_b, group_number, status, a:member_a(name), b:member_b(name)")
        .eq("champ_id", champId);
      if (error) throw error;
      return (data || []) as PairRow[];
    },
    enabled: !!champId && open,
  });
  // Partner-cover fee rows: who actually paid a player's event ("Mens paid by Jan Goosen"). Read-only.
  const regIds = registrations.map((r: any) => r.id).filter(Boolean);
  const { data: coverRows = [] } = useQuery({
    queryKey: ["champ-registration-cover-payers", champId, regIds.length],
    queryFn: async () => {
      const { data, error } = await fromExt("club_member_fee_payments")
        .select("id, amount, paid, champ_registration_id, champ_charge_key, paid_by_member_id")
        .in("champ_registration_id", regIds)
        .like("champ_charge_key", "%cover:%");
      if (error) return [] as EntryFeeRow[];
      return (data || []) as EntryFeeRow[];
    },
    enabled: !!champId && open && regIds.length > 0,
  });
  // Organiser's category names live on the tournament (the club_champs view
  // only carries the internal keys, e.g. "Mixed 2"). Read-only.
  const { data: categoryLabels = null } = useQuery({
    queryKey: ["champ-category-labels", champId],
    queryFn: async () => {
      const { data } = await fromExt("tournaments").select("beta_lifecycle").eq("id", champId).maybeSingle();
      return ((data as any)?.beta_lifecycle?.answers?.categoryLabels ?? null) as Record<string, string> | null;
    },
    enabled: !!champId && open && !champ?.beta_lifecycle,
  });
  const memberLeagues = (memberId: string): number[] =>
    Array.from(
      new Set(
        entries
          .filter((e: any) => e.club_member_id === memberId || e.partner_member_id === memberId)
          .map((e: any) => Number(e.group_number) || 1),
      ),
    ).sort((a, b) => a - b);
  const leagueLabel = (gn: number) =>
    String((champ as any)?.group_labels?.[String(gn)] || "").trim() || `League ${gn}`;

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["champ-registrations", champId] });
    // An entered player joins the list the draw is made from straight away.
    qc.invalidateQueries({ queryKey: ["champ-entries", champId] });
    qc.invalidateQueries({ queryKey: ["club-champ-entries", champId] });
  };

  const eligibleMembersForInvite = useMemo(() => {
    if (typedCategories) return members.filter((x: any) => !!chosenType && isPlayerEligibleForCategory(x.gender, chosenType));
    if (champGender === "mixed") return members;
    const m = champGender === "men" ? ["men", "male", "m"] : ["ladies", "female", "f", "women"];
    return members.filter((x: any) => x.gender && m.includes(x.gender.toLowerCase()));
  }, [members, champGender, typedCategories, chosenType]);

  const registeredMemberIds = new Set(registrations.map((r: any) => r.club_member_id));

  const invitableMembers = eligibleMembersForInvite.filter((m: any) => !registeredMemberIds.has(m.id));

  const eligiblePartners = useMemo(() => {
    if (typedCategories) return members.filter((x: any) => Object.values(typedCategories).some((type) => isPlayerEligibleForCategory(x.gender, type)));
    return eligibleMembersForInvite;
  }, [eligibleMembersForInvite, members, typedCategories]);

  // Record organiser-confirmed payment, including offline arrangements.
  const markPaid = useMutation({
    mutationFn: async (reg: any) => {
      if (!champId || reg.champ_id !== champId || classifyEntrant(reg) === "declined") {
        throw new Error("This registration is not available for payment updates");
      }
      const { data, error } = await rpcExt("champ_admin_confirm_paid", {
        p_club_id: clubId,
        p_champ_id: champId,
        p_registration_id: reg.id,
      });
      if (error) throw error;
      if (data?.ok !== true || data.id !== reg.id) throw new Error("Payment was not confirmed. Please refresh and try again.");
    },
    onSuccess: () => { toast.success("Marked as paid"); invalidate(); },
    onError: (e: any) => toast.error(e.message),
  });

  // Undo an organiser Paid/Waive mark. Online (gateway) payments are never undone here — those need a refund.
  const markUnpaid = useMutation({
    mutationFn: async (reg: any) => {
      const adminMark = (reg.status === "paid" && String(reg.payment_ref ?? "").startsWith("ADMIN-")) || reg.status === "waived";
      if (!champId || reg.champ_id !== champId || !adminMark) throw new Error("Only admin-recorded payments can be undone here.");
      if (reg.fee_payment_id) {
        const { error: feeErr } = await fromExt("club_member_fee_payments").update({ paid: false, paid_at: null }).eq("id", reg.fee_payment_id);
        if (feeErr) throw feeErr;
      }
      const { error } = await fromExt("club_champs_registrations")
        .update({ status: "pending_payment", fee_paid_cents: 0, paid_at: null, payment_ref: null })
        .eq("id", reg.id).eq("champ_id", champId).select("id").single();
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Marked as not paid"); invalidate(); },
    onError: (e: any) => toast.error(e.message),
  });

  const waiveFee = useMutation({
    mutationFn: async (reg: any) => {
      const { error } = await fromExt("club_champs_registrations")
        .update({ status: "waived", paid_at: new Date().toISOString() })
        .eq("id", reg.id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Fee waived"); invalidate(); },
    onError: (e: any) => toast.error(e.message),
  });

  /**
   * A player pulls out. A player may be entered in several leagues of the same
   * tournament, so the organiser chooses ONE league (or all of them). Their
   * place in that league is removed and every game of theirs still to be played
   * there is closed as a walkover, so each opponent stays alive in the draw.
   * Games already played keep their real result, and their other leagues are
   * left untouched.
   */
  const withdrawPlayer = useMutation({
    mutationFn: async ({ reg, groupNumber }: { reg: any; groupNumber: number | null }) => {
      const memberId = reg.club_member_id as string;
      const { data: matches, error: mErr } = await fromExt("club_champs_matches")
        .select(
          "id, status, is_bye, group_number, player_a_member_id, player_b_member_id, partner_a_member_id, partner_b_member_id",
        )
        .eq("champ_id", champId);
      if (mErr) throw mErr;
      const updates = withdrawalUpdates((matches || []) as any[], memberId, {
        bestOf: Number(champ?.best_of) || 3,
        pointsPerGame: Number(champ?.points_per_game) || 11,
        groupNumber,
      });
      for (const u of updates) {
        const { error } = await fromExt("club_champs_matches").update(u.payload).eq("id", u.id);
        if (error) throw error;
      }
      // Take their place out of the league draw(s) they pulled out of.
      // Swiss: the position must never collapse. Keep the entry and mark the player
      // "withdrawn – bye" so every later opponent gets an automatic walkover.
      const swissGroups = keepPositionGroups(champ, memberLeagues(memberId), groupNumber);
      if (swissGroups.length) {
        const { error } = await fromExt("club_champs_registrations")
          .update({ withdrawn_keep_position: true, withdrawn_reason: "Withdrawn" })
          .eq("id", reg.id);
        if (error) throw error;
      }
      let del = fromExt("club_champs_entries")
        .delete()
        .eq("champ_id", champId)
        .eq("club_member_id", memberId);
      if (groupNumber != null) del = del.eq("group_number", groupNumber);
      if (swissGroups.length) del = del.not("group_number", "in", `(${swissGroups.join(",")})`);
      const { error: eErr } = await del;
      if (eErr) throw eErr;

      // Only cancel the whole entry once no league is left.
      const remaining = groupNumber == null ? 0 : memberLeagues(memberId).filter((g) => g !== groupNumber).length;
      if (remaining === 0 && swissGroups.length === 0) {
        const { error } = await fromExt("club_champs_registrations")
          .update({ status: "cancelled" })
          .eq("id", reg.id);
        if (error) throw error;
      }
      return { closed: updates.length, remaining };
    },
    onSuccess: ({ closed, remaining }) => {
      toast.success(
        closed > 0
          ? `Player pulled out — ${closed} outstanding game${closed === 1 ? "" : "s"} awarded to their opponent${closed === 1 ? "" : "s"}.${remaining > 0 ? " Their other leagues are unchanged." : ""}`
          : remaining > 0
            ? "Player pulled out of that league. Their other leagues are unchanged."
            : "Player pulled out of the tournament.",
      );
      setWithdrawReg(null);
      setWithdrawGroup("all");
      qc.invalidateQueries({ queryKey: ["champ-entries", champId] });
      qc.invalidateQueries({ queryKey: ["club-champ-matches", champId] });
      qc.invalidateQueries({ queryKey: ["tournaments-all-matches"] });
      invalidate();
    },
    onError: (e: any) => toast.error(e.message),
  });

  const inviteMember = useMutation({
    mutationFn: async (memberId: string) => {
      if (typedCategories && (!chosenType || !isPlayerEligibleForCategory((members as any[]).find((m) => m.id === memberId)?.gender, chosenType))) throw new Error("Select an eligible category first");
      const fee = Number(champ?.entry_fee_cents || 0);
      const { error } = await fromExt("club_champs_registrations").insert({
        champ_id: champId,
        club_member_id: memberId,
        ...(typedCategories ? { division_choices: [Number(inviteDivision)] } : {}),
        status: fee > 0 && champ?.payment_required ? "pending_payment" : "paid",
        invited_by_admin: true,
        fee_paid_cents: fee > 0 && champ?.payment_required ? 0 : 0,
      });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Player invited"); setInviteMemberId(""); setInviteOpen(false); invalidate(); },
    onError: (e: any) => toast.error(e.message),
  });

  const overridePartner = useMutation({
    mutationFn: async ({ regId, partnerId }: { regId: string; partnerId: string | null }) => {
      if (typedCategories && partnerId) {
        const reg = registrations.find((r: any) => r.id === regId) as any;
        const playerGender = (members as any[]).find((m) => m.id === reg?.club_member_id)?.gender;
        const partnerGender = (members as any[]).find((m) => m.id === partnerId)?.gender;
        const choices = (reg?.division_choices || []) as number[];
        if (!choices.length || !choices.every((division) => {
          const type = typedCategories[String(division)];
          return type && validatePairComposition([playerGender, partnerGender], type, { requireMixedPair: type === "mixed" }).valid;
        })) throw new Error("This partner is not eligible for the selected category");
      }
      const { error } = await fromExt("club_champs_registrations")
        .update({ partner_member_id: partnerId, partner_confirmed: !!partnerId })
        .eq("id", regId);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Partner updated"); setOverrideRegId(null); setOverridePartnerId(""); invalidate(); },
    onError: (e: any) => toast.error(e.message),
  });

  const toggleLock = useMutation({
    mutationFn: async () => {
      const { error } = await fromExt("club_champs")
        .update({ entries_locked: !champ.entries_locked })
        .eq("id", champId);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(champ.entries_locked ? "Entries unlocked" : "Entries locked — ready to schedule");
      qc.invalidateQueries({ queryKey: ["club-champs", clubId] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const getName = (p: any) => p?.name || p?.profiles?.name || "Unknown";

  const activeRegistrations = registrations.filter((r: any) => r.status !== "cancelled");
  const cancelledCount = registrations.length - activeRegistrations.length;
  const proofPendingCount = activeRegistrations.filter(awaitingProofCheck).length;

  const feeRequired = entryFee > 0 && !!champ?.payment_required;
  /** Short category name for partner lines, e.g. "Mixed" (organiser's name, never the internal "Mixed 2" key). */
  const categoryName = (gn: number) => {
    const key = leagueLabel(gn).split(" · ")[0];
    const labels = champ?.beta_lifecycle?.answers?.categoryLabels ?? categoryLabels;
    return String(labels?.[key] || key);
  };
  const nameById = new Map<string, string>();
  registrations.forEach((r: any) => { if (r.club_member_id && r.member) nameById.set(r.club_member_id, getName(r.member)); });
  (members as any[]).forEach((m: any) => { if (m?.id && !nameById.has(m.id)) nameById.set(m.id, getName(m)); });
  const partnerList = (r: any) =>
    partnersOf(r.club_member_id, pairRows, r.partner_member_id ? { id: r.partner_member_id, name: r.partner ? getName(r.partner) : null, confirmed: r.partner_confirmed } : null)
      .map((p) => ({ ...p, name: p.name || nameById.get(p.partnerId) || "Partner from another club" }));
  const hasPairs = isDoubles || pairRows.length > 0 || registrations.some((r: any) => !!r.partner_member_id);
  const filterCtx = { feeRequired, signup: (id: string) => signupMap.get(id) };
  const countOf = (f: RegistrationFilter) => activeRegistrations.filter((r: any) => matchesRegistrationFilter(r, f, filterCtx)).length;

  const baseRegistrations = showCancelled ? registrations : activeRegistrations;
  const q = search.trim().toLowerCase();
  const visibleRegistrations = baseRegistrations
    .filter((r: any) => filter === "all" || matchesRegistrationFilter(r, filter, filterCtx))
    .filter((r: any) => !q || getName(r.member).toLowerCase().includes(q) || partnerList(r).some((p) => p.name.toLowerCase().includes(q)))
    .slice()
    .sort((a: any, b: any) => getName(a.member).localeCompare(getName(b.member)));

  const participatingCount = countOf("registered");
  const paidCount = activeRegistrations.filter(isPaidRow).length;
  const accountCount = countOf("account");
  const pendingCount = activeRegistrations.filter(isPendingRow).length;
  const notEnteredCount = countOf("not_entered");
  /** Summary chip that doubles as a quick filter; click again to show everyone. */
  const chip = (f: RegistrationFilter, label: string, count: number, className = "", variant: "default" | "secondary" | "outline" = "outline") => {
    const on = filter === f;
    return (
      <button
        type="button"
        aria-pressed={on}
        title={on ? "Showing only these — click to show everyone" : `Show only: ${label}`}
        onClick={() => setFilter(on ? "all" : f)}
        className="rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Badge variant={on ? "default" : variant} className={`cursor-pointer ${on ? "ring-2 ring-primary ring-offset-1 ring-offset-background" : className}`}>
          {label} {count}
        </Badge>
      </button>
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Registrations — {champ?.name}</DialogTitle>
        </DialogHeader>

        {champId && (
          <ChampFeesPanel champId={champId} clubId={clubId}
            entrants={activeRegistrations.map((r: any) => ({ id: r.club_member_id, name: getName(r.member) })).sort((x: any, y: any) => x.name.localeCompare(y.name))} />
        )}
        <div className="space-y-3">
          <div className="flex items-center gap-3 text-xs flex-wrap">
            {chip("all", "All", activeRegistrations.length, "", "secondary")}
            {chip("registered", feeRequired ? "Registered" : "Entered", participatingCount, "", "secondary")}
            {feeRequired && chip("paid", "Paid", paidCount, "", "secondary")}
            {feeRequired && accountCount > 0 && chip("account", "Member account", accountCount, "", "secondary")}
            {feeRequired && chip("pending", "Pending", pendingCount)}
            {notEnteredCount > 0 && chip("not_entered", "Not entered yet", notEnteredCount)}
            {proofPendingCount > 0 && (
              <span title="Proof of payment uploaded — confirm or waive these entries">
                {chip("proof", "Proof to check", proofPendingCount, "bg-amber-600 text-white hover:bg-amber-700", "default")}
              </span>
            )}
            {chip("active", "Active", countOf("active"), "bg-sky-600 text-white hover:bg-sky-600", "default")}
            {chip("not_activated", "Invited, not activated", countOf("not_activated"), "text-amber-700 border-amber-500")}
            {chip("no_account", "No account", countOf("no_account"), "text-rose-700 border-rose-500")}
            {cancelledCount > 0 && (
              <Badge
                variant="outline"
                className="cursor-pointer text-muted-foreground"
                onClick={() => setShowCancelled((v) => !v)}
              >
                {showCancelled ? "Hide" : "Show"} cancelled {cancelledCount}
              </Badge>
            )}
            <Badge variant="secondary">
              Entry fee: {entryFee > 0 ? (feeTiers ? tierSummary(feeTiers, (c) => `R${(c / 100).toFixed(2)}`) : `R${entryFee.toFixed(2)} per event`) : "Free"}
            </Badge>
            {champ?.payment_required && entryFee > 0 && <Badge variant="outline">Payment required</Badge>}
            {champ?.entries_locked && <Badge><Lock className="w-3 h-3 mr-1" />Entries locked</Badge>}
          </div>


          <div className="flex justify-between items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => setInviteOpen(true)}>
              <UserPlus className="w-3.5 h-3.5 mr-1" /> Invite player
            </Button>
            <Button size="sm" variant={champ?.entries_locked ? "outline" : "default"} onClick={() => toggleLock.mutate()} disabled={toggleLock.isPending}>
              {champ?.entries_locked ? <><Unlock className="w-3.5 h-3.5 mr-1" /> Unlock entries</> : <><Lock className="w-3.5 h-3.5 mr-1" /> Lock entries</>}
            </Button>
          </div>

          {inviteOpen && (
            <div className="border rounded p-2 flex items-center gap-2">
              {typedCategories && <Select value={inviteDivision} onValueChange={(v) => { setInviteDivision(v); setInviteMemberId(""); }}>
                <SelectTrigger className="h-8"><SelectValue placeholder="Category" /></SelectTrigger>
                <SelectContent>{Object.entries(typedCategories).map(([number]) => <SelectItem key={number} value={number}>{leagueLabel(Number(number))}</SelectItem>)}</SelectContent>
              </Select>}
              <Select value={inviteMemberId} onValueChange={setInviteMemberId}>
                <SelectTrigger className="h-8"><SelectValue placeholder="Pick a member to invite" /></SelectTrigger>
                <SelectContent>
                  {invitableMembers.map((m: any) => (
                    <SelectItem key={m.id} value={m.id}>{getName(m)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button size="sm" disabled={!inviteMemberId || (typedCategories && !inviteDivision) || inviteMember.isPending} onClick={() => inviteMember.mutate(inviteMemberId)}>
                {inviteMember.isPending && <Loader2 className="w-3 h-3 animate-spin mr-1" />}Invite
              </Button>
              <Button size="sm" variant="ghost" onClick={() => { setInviteOpen(false); setInviteMemberId(""); }}><X className="w-3.5 h-3.5" /></Button>
            </div>
          )}

          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by player or partner name…"
            className="h-8 text-sm"
          />

          {isLoading ? (
            <div className="flex justify-center py-8"><Loader2 className="w-5 h-5 animate-spin" /></div>
          ) : visibleRegistrations.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">
              {registrations.length === 0 ? "No registrations yet." : filter !== "all" || q ? "Nobody matches this filter." : "No active registrations. Toggle 'Show cancelled' to view withdrawn entries."}
            </p>
          ) : (
            <div className="border rounded divide-y">
              {visibleRegistrations.map((r: any) => (
                <div key={r.id} className="p-2 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-[12rem] flex-1">
                      <p className="font-medium break-words">
                        {getName(r.member)}
                        {(() => {
                          const fee = entrantFeeText(r, { entryFeeCents: Math.round(entryFee * 100), feeRequired, tiers: feeTiers });
                          return fee ? <span className={`ml-2 text-xs font-semibold ${fee.paid ? "text-emerald-600" : "text-muted-foreground"}`}>{fee.text}</span> : null;
                        })()}
                        {(() => {
                          const others = entryPaidByOthers(r, coverRows);
                          const hasCovers = Object.keys(r.covered_events ?? {}).length > 0;
                          const whole = !hasCovers && r.paid_by_member_id && r.paid_by_member_id !== r.club_member_id && isPaidRow(r) ? r.paid_by_member_id : null;
                          const label = (id: string) => nameById.get(id) || "another member";
                          if (others.length) return others.map((o) => (
                            <span key={`pb-${o.group}`} className="ml-2 text-xs font-semibold text-emerald-600">
                              {champ?.group_labels?.[String(o.group)] ? `${categoryName(o.group)} paid by ` : "Paid by "}{label(o.payerId)}
                            </span>
                          ));
                          return whole ? <span className="ml-2 text-xs font-semibold text-emerald-600">Paid by {label(whole)}</span> : null;
                        })()}
                      </p>
                      {hasPairs && (() => {
                        const partners = partnerList(r);
                        if (!partners.length && !matchesRegistrationFilter(r, "registered", filterCtx)) return null;
                        if (!partners.length) return <p className="text-xs text-muted-foreground">Partner: <span className="italic">none yet</span></p>;
                        return partners.map((p) => (
                          <p key={`${p.partnerId}-${p.group ?? "x"}`} className="text-xs text-muted-foreground break-words">
                            {p.group != null && champ?.group_labels?.[String(p.group)] ? `${categoryName(p.group)} partner: ` : "Partner: "}
                            <span className="font-medium text-foreground">{p.name}</span>
                            {!p.confirmed && <span className="ml-1 text-amber-600">({p.status === "awaiting_payment" ? "awaiting payment" : "pending"})</span>}
                          </p>
                        ));
                      })()}
                      <div className="flex gap-1 mt-0.5 flex-wrap">
                        {r.invited_by_admin && <Badge variant="outline" className="text-[10px]">Invited</Badge>}
                        {r.confirmed_at && r.confirmation_source === "rsvp" && (
                          <Badge variant="default" className="text-[10px] bg-emerald-600 hover:bg-emerald-600">Accepted</Badge>
                        )}
                        {(() => {
                          const s = signupMap.get(r.club_member_id);
                          if (s?.has_signed_in) return <Badge variant="default" className="text-[10px] bg-sky-600 hover:bg-sky-600">Active</Badge>;
                          if (s?.has_account) return <Badge variant="outline" className="text-[10px] text-amber-700 border-amber-500">Invited, not activated</Badge>;
                          return <Badge variant="outline" className="text-[10px] text-rose-700 border-rose-500">No account</Badge>;
                        })()}
                        {awaitingProofCheck(r) && (
                          <Badge variant="default" className="text-[10px] bg-amber-600 hover:bg-amber-600">
                            Proof uploaded — check
                          </Badge>
                        )}
                        {r.status === "cancelled" && (
                          <Badge variant="destructive" className="text-[10px]">Declined</Badge>
                        )}
                      </div>

                    </div>
                    {(() => {
                      const category = classifyEntrant(r, { paymentRequired: feeRequired });
                      return (
                        <Badge variant={ENTRANT_CATEGORY_VARIANT[category]} className="text-[10px]">
                          {entrantStatusLabel(r, { paymentRequired: feeRequired })}
                        </Badge>
                      );
                    })()}
                    <div className="flex flex-wrap gap-1">
                      {normalisePhoneForWhatsApp(r.member?.phone) && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 text-xs text-emerald-700 hover:text-emerald-800"
                          title="Send a WhatsApp with the tournament link (and pay link if the fee is outstanding)"
                          onClick={async () => {
                            // One WhatsApp button: invitation / login help / reminder, always with the
                            // tournament's permanent link, plus a personal pay link when the fee is outstanding.
                            const win = window.open("about:blank", "_blank"); // open now so the browser doesn't block it after loading links
                            const name = getName(r.member);
                            const first = String(name).split(/\s+/)[0] || name;
                            const title = champ?.name ?? "Tournament";
                            const owes = feeRequired && !["paid", "waived"].includes(String(r.status));
                            const [tLink, payLinks, magicLink] = await Promise.all([
                              tournamentLink(clubId, champId).catch(() => null),
                              owes ? entryPayLinks(clubId, champId).catch(() => ({} as Record<string, string>)) : Promise.resolve({} as Record<string, string>),
                              (async () => {
                                const s = signupMap.get(r.club_member_id);
                                if (!s || s.has_signed_in) return null;
                                try {
                                  const { supabase } = await import("@/integrations/supabase/client");
                                  const { data, error } = await supabase.functions.invoke("generate-member-magic-link", { body: { club_member_id: r.club_member_id } });
                                  return !error && (data as any)?.magic_link ? String((data as any).magic_link) : null;
                                } catch { return null; }
                              })(),
                            ]);
                            const lines: string[] = [`*${title}*`, ""];
                            if (r.invited_by_admin && r.status === "invited") lines.push(`Hi ${first}, you're invited to play in *${title}*.`);
                            else lines.push(`Hi ${first}, a quick reminder about *${title}*.`);
                            if (tLink) lines.push("", `View the tournament, your draw and score your match:`, tLink);
                            if (owes) {
                              const due = entryDueCents(Math.round(entryFee * 100), (r as any).division_choices, [], feeTiers) / 100;
                              const pay = payLinks[r.club_member_id];
                              lines.push("", `Please pay your outstanding entry fee of R${due.toFixed(2)}.`);
                              if (pay) lines.push(`Pay here (no login needed): ${pay}`);
                            }
                            if (magicLink) lines.push("", `Activate your SquashHub login (one tap):`, magicLink);
                            if (win) win.location.href = buildWhatsAppLink(r.member?.phone, lines.join("\n")); else openWhatsApp(r.member?.phone, lines.join("\n"));
                          }}
                        >
                          <MessageCircle className="w-3 h-3 mr-1" />WhatsApp
                        </Button>
                      )}
                      {r.proof_url && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 text-xs text-primary"
                          title="View uploaded proof of payment"
                          onClick={async () => {
                            const { supabase } = await import("@/integrations/supabase/client");
                            const { data, error } = await supabase.storage
                              .from("payment-proofs")
                              .createSignedUrl(r.proof_url, 300);
                            if (error || !data?.signedUrl) {
                              toast.error("Could not open the proof of payment");
                              return;
                            }
                            window.open(data.signedUrl, "_blank", "noopener");
                          }}
                        >
                          <FileText className="w-3 h-3 mr-1" />Proof
                        </Button>
                      )}
                      {feeRequired && classifyEntrant(r, { paymentRequired: feeRequired }) !== "declined" &&
                        (r.fee_status ? !["paid", "waived", "not_required"].includes(r.fee_status) : !["paid", "waived"].includes(r.status)) && (
                        <Button size="sm" variant="outline" className="h-7 text-xs" title="Record payment received or an agreed payment arrangement" aria-label={`Mark ${getName(r.member)} paid`} onClick={() => markPaid.mutate(r)} disabled={!canChange || markPaid.isPending}>
                          {markPaid.isPending && markPaid.variables?.id === r.id ? <Loader2 className="w-3 h-3 mr-1 animate-spin" /> : <Check className="w-3 h-3 mr-1" />}Paid
                        </Button>
                      )}
                      {feeRequired && ((r.status === "paid" && String(r.payment_ref ?? "").startsWith("ADMIN-")) || r.status === "waived") && (
                        <Button size="sm" variant="ghost" className="h-7 text-xs text-destructive" title="Undo an admin Paid/Waive mark made in error" aria-label={`Mark ${getName(r.member)} unpaid`} onClick={() => { if (window.confirm(`Mark ${getName(r.member)} as NOT paid? Their fee will show as outstanding again.`)) markUnpaid.mutate(r); }} disabled={!canChange || markUnpaid.isPending}>
                          Unpay
                        </Button>
                      )}
                      {(r.status === "pending_payment" || r.status === "pending_eft") && (
                        <>
                          <Button disabled={!canChange} size="sm" variant="ghost" className="h-7 text-xs" onClick={() => waiveFee.mutate(r)}>Waive</Button>
                        </>
                      )}

                      {isDoubles && (
                        <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => { setOverrideRegId(r.id); setOverridePartnerId(r.partner_member_id || ""); }}>
                          Partner
                        </Button>
                      )}
                      {r.status !== "cancelled" && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 text-xs text-destructive"
                          title="Player pulls out"
                          onClick={() => {
                            const leagues = memberLeagues(r.club_member_id);
                            setWithdrawGroup(leagues.length === 1 ? String(leagues[0]) : "all");
                            setWithdrawReg(r);
                          }}
                        >
                          <X className="w-3.5 h-3.5 mr-1" />Pull out
                        </Button>
                      )}
                    </div>
                  </div>

                  {overrideRegId === r.id && (
                    <div className="mt-2 flex items-center gap-2">
                      <Select value={overridePartnerId} onValueChange={setOverridePartnerId}>
                        <SelectTrigger className="h-8"><SelectValue placeholder="Choose partner" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__none">No partner</SelectItem>
                          {eligiblePartners
                            .filter((m: any) => m.id !== r.club_member_id && (!typedCategories || (r.division_choices || []).every((division: number) => {
                              const type = typedCategories[String(division)];
                              return type && validatePairComposition([(members as any[]).find((p) => p.id === r.club_member_id)?.gender, m.gender], type, { requireMixedPair: type === "mixed" }).valid;
                            })))
                            .map((m: any) => (
                              <SelectItem key={m.id} value={m.id}>{getName(m)}</SelectItem>
                            ))}
                        </SelectContent>
                      </Select>
                      <Button size="sm" onClick={() => overridePartner.mutate({ regId: r.id, partnerId: overridePartnerId === "__none" ? null : overridePartnerId })} disabled={overridePartner.isPending}>Save</Button>
                      <Button size="sm" variant="ghost" onClick={() => { setOverrideRegId(null); setOverridePartnerId(""); }}><X className="w-3.5 h-3.5" /></Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
        </DialogFooter>
      </DialogContent>

      <AlertDialog open={!!withdrawReg} onOpenChange={(v) => { if (!v) setWithdrawReg(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{getName(withdrawReg?.member)} pulls out</AlertDialogTitle>
            <AlertDialogDescription>
              Their remaining games are given to their opponents, who stay in the draw. Games
              already played keep their result.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {withdrawReg && (
            <div className="space-y-2">
              <p className="text-xs font-medium">Pull out of</p>
              <Select value={withdrawGroup} onValueChange={setWithdrawGroup}>
                <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {memberLeagues(withdrawReg.club_member_id).map((gn) => (
                    <SelectItem key={gn} value={String(gn)}>{leagueLabel(gn)} only</SelectItem>
                  ))}
                  <SelectItem value="all">The whole tournament (every league)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>Keep them in</AlertDialogCancel>
            <AlertDialogAction
              disabled={withdrawPlayer.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (!withdrawReg) return;
                withdrawPlayer.mutate({
                  reg: withdrawReg,
                  groupNumber: withdrawGroup === "all" ? null : Number(withdrawGroup),
                });
              }}
            >
              {withdrawPlayer.isPending ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : null}
              Pull out
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
}
