import { tierSummary } from "@/lib/tournaments/entry-fee";
import { PlayerUnavailabilityCard } from "@/components/tournaments/PlayerUnavailabilityCard";
import { PartnerFeeOptions, type PartnerPayScope } from "@/components/tournaments/PartnerFeeOptions";
import { useEffect, useMemo, useRef, useState } from "react";
import { InvitePaymentChooser } from "@/components/tournaments/InvitePaymentChooser";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useTournamentEntrySafeguards } from "@/hooks/use-tournament-entry-safeguards";
import { completeEntryPairs } from "@/lib/tournaments/entry-safeguards";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SEO } from "@/components/SEO";
import { toast } from "sonner";
import { CalendarDays, CheckCircle2, Clock, CreditCard, Loader2, LogIn, LogOut, RefreshCw, Trophy, UserPlus, XCircle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { JoinWhatsAppGroupButton } from "@/components/tournaments/JoinWhatsAppGroupButton";
import {
  afterAcceptPath,
  additionalInviteDivisions,
  defaultDivisionSelection,
  mergedInviteDivisionSelection,
  inviteDivisions,
  inviteTotalFeeCents,
  inviteFeePriceLabel,
  inviteOwedLabel,
  inviteAcceptLabel,
  invitePaymentBeforeEntry,
  inviteAcceptBlocker,
  inviteFeeTiers,
  inviteLoginPath,
  inviteSignupPath,
  inviteState,
  paidAwaitingCategory,
  inviteVerificationKind,
  inviteVerificationLabel,
  isInviteVerificationComplete,
  isShortInviteCode,
  normalizeShortInviteCode,
  requiresDivisionChoice,
  allowsMultipleDivisions,
  withdrawalInfo,
  type InvitePayload,
} from "@/lib/tournaments/invite-link";
import { doublesDivisions, fetchPairingState, partnersCompleteForPayment } from "@/lib/tournaments/doubles";
import { DoublesPartnerPicker } from "@/components/tournaments/DoublesPartnerPicker";
import { InviteContactDetails } from "@/components/tournaments/InviteContactDetails";



/**
 * Invitation lookups are public. If the visitor already has the app open with
 * a stale/expired session, the signed-in request can fail with an auth error
 * and the page would wrongly say the invitation is invalid. This calls the
 * same public function with no session attached.
 */
async function rpcPublic<T>(fn: string, body: Record<string, unknown>): Promise<T | null> {
  const url = import.meta.env.VITE_SUPABASE_URL as string;
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;
  if (!url || !key) return null;
  const res = await fetch(`${url}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`invite lookup failed (${res.status})`);
  return (await res.json()) as T;
}

function money(cents: number) {
  return `R${(cents / 100).toFixed(2)}`;
}

function formatDate(value?: string | null) {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export default function TournamentInvite() {
  const { token: rawToken = "", champId = "" } = useParams();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const queryClient = useQueryClient();
  const [done, setDone] = useState<"accepted" | "declined" | null>(null);
  const [verify, setVerify] = useState("");
  const [verifyError, setVerifyError] = useState("");
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const [confirmCategoryWithdraw, setConfirmCategoryWithdraw] = useState<number | null>(null);
  const [confirmDecline, setConfirmDecline] = useState(false);
  /** Organiser preview: /i/test/:champId. Nothing on this page may mutate. */
  const isTest = !!champId;

  // Short, friendly links (/i/ab3k9xq2mt) are swapped for the real invitation
  // token here. Android messaging apps sometimes append sentence punctuation
  // to the tapped URL, so strip only trailing non-code characters first.
  const isShort = !isTest && isShortInviteCode(rawToken);
  const shortCode = isShort ? normalizeShortInviteCode(rawToken) : "";
  const { data: resolved, isLoading: resolving, isError: resolveError } = useQuery({
    queryKey: ["invite-short-code", shortCode],
    enabled: isShort,
    staleTime: Infinity,
    retry: 2,
    queryFn: async () => {
      // A stale session in an already-open app can make the signed-in request
      // fail (or throw); the invitation is public, so retry with no session.
      try {
        const { data, error } = await (supabase as any).rpc("resolve_invite_short_code", { p_code: shortCode });
        if (error) throw error;
        return (data as string | null) || "";
      } catch {
        return (await rpcPublic<string>("resolve_invite_short_code", { p_code: shortCode })) || "";
      }
    },
  });
  const token = isShort ? resolved || "" : rawToken;

  const { data, isLoading, isError: loadError, refetch } = useQuery({
    queryKey: ["tournament-invite", isTest ? `test:${champId}` : token, user?.id ?? "anon"],
    retry: 2,
    queryFn: async () => {
      if (isTest) {
        const { data, error } = await (supabase as any).rpc("get_tournament_invite_preview", { p_champ_id: champId });
        if (error) throw error;
        return (data || { found: false }) as InvitePayload;
      }
      try {
        const { data, error } = await (supabase as any).rpc("get_tournament_invite", { p_token: token });
        if (error) throw error;
        return (data || { found: false }) as InvitePayload;
      } catch {
        // Public fallback: the token itself is validated server-side, so a
        // genuinely invalid/revoked invitation is still rejected.
        const fallback = await rpcPublic<InvitePayload>("get_tournament_invite", { p_token: token });
        return (fallback || { found: false }) as InvitePayload;
      }
    },
    enabled: !!token || !!champId,
  });


  const state = inviteState(data);
  const { data: strictEntryChecks = false } = useTournamentEntrySafeguards(data?.champ_id);
  // Read the existing public tournament setting without changing entry or fee state.
  const { data: entryPolicy } = useQuery({
    queryKey: ["invite-entry-policy", data?.champ_id],
    enabled: !!data?.found && !!data.champ_id,
    queryFn: async () => {
      const { data: policy, error } = await supabase.from("club_champs")
        .select("payment_timing").eq("id", String(data?.champ_id)).maybeSingle();
      if (error) throw error;
      return policy;
    },
  });
  const paymentBeforeEntry = invitePaymentBeforeEntry(data?.payment_required, entryPolicy?.payment_timing);
  // Paid by card before choosing a category: choose it and accept — no second payment.
  const prepaidNeedsCategory = paidAwaitingCategory(data);
  const verificationKind = inviteVerificationKind(data);
  const partnerNeedsVerify = !isTest && verificationKind !== "none";
  const partnerVerifyReady = isInviteVerificationComplete(verificationKind, verify);
  const divisions = useMemo(() => inviteDivisions(data), [data]);
  const mustChooseDivision = requiresDivisionChoice(data);
  // Bells runs every league at the same time, so only one entry is possible.
  // A payment already received covers one category: pick one, so nothing goes unpaid.
  const multiDivisionAllowed = allowsMultipleDivisions(data) && !prepaidNeedsCategory;
  const [chosenDivisions, setChosenDivisions] = useState<number[]>([]);
  const [addingCategories, setAddingCategories] = useState(false);
  const additionalDivisions = useMemo(() => additionalInviteDivisions(data), [data]);
  // Total follows the ticked events — events may be priced differently.
  const feeCents = useMemo(() => inviteTotalFeeCents(data, chosenDivisions), [data, chosenDivisions]);
  const feeTiers = useMemo(() => inviteFeeTiers(data), [data]);
  // What this entrant still owes, from the same server amount the payment step
  // charges (shares the payment chooser's cache, refreshed after pairing/paying).
  const { data: payOptions } = useQuery({
    queryKey: ["invite-pay-options", token],
    enabled: !isTest && !!token && !!data?.found,
    retry: false,
    queryFn: async () => {
      const { data: opts, error } = await (supabase as any).rpc("invite_payment_options", { p_token: token });
      if (error) throw error;
      return opts as { ok: boolean; methods: string[]; amount_cents: number; status: string; fee_settled_via: string | null };
    },
  });
  const [divisionError, setDivisionError] = useState("");

  // Pre-tick what the invitee already chose (or the only division on offer).
  useEffect(() => {
    if (!data?.found) return;
    setChosenDivisions(defaultDivisionSelection(data));
  }, [data]);

  const toggleDivision = (gn: number) => {
    setDivisionError("");
    if (!multiDivisionAllowed) {
      setChosenDivisions([gn]);
      return;
    }
    setChosenDivisions((prev) => (prev.includes(gn) ? prev.filter((n) => n !== gn) : [...prev, gn].sort((a, b) => a - b)));
  };

  const respond = useMutation({
    mutationFn: async (accept: boolean) => {
      const { data: res, error } = await (supabase as any).rpc("respond_tournament_invite_public", {
        p_token: token,
        p_accept: accept,
        p_verify: verify.trim() || null,
        p_divisions: accept && chosenDivisions.length > 0 ? chosenDivisions : null,
      });
      if (error) throw error;
      return { accept, res } as { accept: boolean; res: any };
    },

    onSuccess: async ({ accept, res }) => {
      await refetch();
      if (!accept) {
        setDone("declined");
        toast.success("Thanks — the organiser has been updated.");
        return;
      }
      setDone("accepted");
      const champId = res?.champ_id || data?.champ_id;
      const path = afterAcceptPath(String(champId || ""), res?.status);
      if (path.includes("pay=1")) {
        toast.success("Entry confirmed — entry fee still to pay.");
      } else {
        toast.success("You're entered. See you on court!");
      }
      // Doubles entrants stay here so they can pick a partner right away.
      // Doubles entrants stay here so they can pick a partner right away, and so
      // do guests without a login — they pay from this page instead of the app.
      if (champId && !hasDoublesChoice && user) navigate(path);


    },
    onError: (e: any) => {
      const msg = e?.message || "Could not update your invitation";
      if (/verify/i.test(msg)) setVerifyError(msg);
      toast.error(msg);
    },
  });

  const addCategories = useMutation({
    mutationFn: async () => {
      const divisionsToSave = mergedInviteDivisionSelection(data, chosenDivisions);
      const { data: res, error } = await (supabase as any).rpc("respond_tournament_invite_public", {
        p_token: token,
        p_accept: true,
        p_verify: verify.trim() || null,
        p_divisions: divisionsToSave,
      });
      if (error) throw error;
      return res;
    },
    onSuccess: async () => {
      setAddingCategories(false);
      await refetch();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["invite-pay-options", token] }),
        queryClient.invalidateQueries({ queryKey: ["champ-pairing-state"] }),
      ]);
      toast.success("Category added. Your existing categories and payments are unchanged.");
    },
    onError: (e: any) => {
      const msg = e?.message || "Could not add the category";
      if (/verify/i.test(msg)) setVerifyError(msg);
      toast.error(msg);
    },
  });

  /** Pulling out of a tournament already entered — same link, same person. */
  const withdrawEntry = useMutation({
    mutationFn: async () => {
      const { data: res, error } = await (supabase as any).rpc("withdraw_tournament_entry_public", {
        p_token: token,
        p_verify: verify.trim() || null,
      });
      if (error) throw error;
      return res;
    },
    onSuccess: async () => {
      setConfirmWithdraw(false);
      setDone("declined");
      await refetch();
      toast.success("You've been withdrawn — the organiser has been updated.");
    },
    onError: (e: any) => {
      const msg = e?.message || "Could not withdraw your entry";
      if (/verify/i.test(msg)) setVerifyError(msg);
      toast.error(msg);
    },
  });

  const withdrawCategory = useMutation({
    mutationFn: async (groupNumber: number) => {
      const { data: res, error } = await (supabase as any).rpc("withdraw_tournament_category_public", {
        p_token: token,
        p_group_number: groupNumber,
        p_verify: verify.trim() || null,
      });
      if (error) throw error;
      return res;
    },
    onSuccess: async (res: any) => {
      setConfirmCategoryWithdraw(null);
      if (res?.status === "cancelled") setDone("declined");
      await Promise.all([
        refetch(),
        queryClient.invalidateQueries({ queryKey: ["invite-pay-options", token] }),
        queryClient.invalidateQueries({ queryKey: ["champ-pairing-state"] }),
      ]);
      toast.success(res?.status === "cancelled"
        ? "You've been withdrawn from the tournament."
        : "Category withdrawn. Your other categories are unchanged; paid fees were not refunded or credited.");
    },
    onError: (e: any) => {
      const msg = e?.message || "Could not withdraw from this category";
      if (/verify/i.test(msg)) setVerifyError(msg);
      toast.error(msg);
    },
  });

  // Paying without signing in: the invitation token (plus the same quick check
  // used to accept) proves who the payer is, so an invited player never has to
  // create a login just to settle their entry fee.
  const payNeedsVerify = !isTest && !user && verificationKind !== "none";
  const payVerifyReady = isInviteVerificationComplete(verificationKind, verify);

  const payNow = useMutation({
    mutationFn: async (payScope?: PartnerPayScope | void) => {
      const { data: res, error } = await supabase.functions.invoke("stitch-create-payment", {
        body: {
          invite_token: token,
          invite_verify: verify.trim() || null,
          method: "paybybank",
          return_url: window.location.href,
          ...(payScope ? { pay_scope: payScope } : {}),
        },
      });
      if (error) throw new Error(error.message || "Could not start the payment");
      if ((res as any)?.error) throw new Error((res as any).error);
      const redirect = (res as any)?.redirect_url;
      if (!redirect) throw new Error("The payment page could not be opened");
      return redirect as string;
    },
    onSuccess: (redirect) => {
      window.location.assign(redirect);
    },
    onError: (e: any) => {
      const msg = e?.message || "Could not start the payment";
      setVerifyError(msg);
      toast.error(msg);
    },
  });

  /**
   * Always settle from the invitation itself: it knows the full amount owed
   * (every pair this payer covers). Pay buttons lead to the payment choice
   * (card / EFT / member account / cash — whatever this tournament allows).
   */
  const payChooserRef = useRef<HTMLDivElement>(null);
  const goPay = (_champId: string) => {
    payChooserRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  };


  // Land straight back here after signing in.
  useEffect(() => {
    if (done) return;
  }, [done]);

  const details = useMemo(() => {
    if (!data?.found) return [] as { icon: any; label: string }[];
    const rows: { icon: any; label: string }[] = [];
    const start = formatDate(data.start_date);
    const end = formatDate(data.end_date);
    if (start) rows.push({ icon: CalendarDays, label: end && end !== start ? `${start} – ${end}` : start });
    const closes = formatDate(data.registration_closes_at);
    if (closes) rows.push({ icon: Clock, label: `Entries close ${closes}` });
    const enteredLabels = (chosenDivisions.length > 0 ? chosenDivisions : (data?.selected_divisions || []).map(Number))
      .map((g) => divisions.find((d) => d.group_number === g)?.label)
      .filter(Boolean) as string[];
    if (enteredLabels.length > 1) rows.push({ icon: Trophy, label: enteredLabels.join(" + ") });
    else if (data.division_label) rows.push({ icon: Trophy, label: data.division_label });
    // Price line = the tournament's prices; what this player still owes is a separate line.
    rows.push({ icon: CreditCard, label: inviteFeePriceLabel(feeCents, feeTiers) });
    const enteredNow = state === "registered" || state === "payment_pending" || done === "accepted";
    const settledNow = ["paid", "waived", "on_account"].includes(String(data?.fee_status || "").toLowerCase())
      || ["card", "eft", "cash", "account"].includes(String(data?.fee_settled_via || ""));
    const owedNow = payOptions?.ok ? Number(payOptions.amount_cents || 0) : null;
    const owedLabel = inviteOwedLabel({
      entered: enteredNow,
      freeTournament: feeCents <= 0 && !feeTiers,
      settled: settledNow && !(owedNow != null && owedNow > 0),
      owedCents: owedNow,
      ownPriceCents: feeCents,
    });
    if (owedLabel) rows.push({ icon: CreditCard, label: owedLabel });
    return rows;
  }, [data, feeCents, feeTiers, divisions, chosenDivisions, state, done, payOptions]);

  // Doubles divisions this player has entered — they may pick a partner there.
  const enteredDivisions = useMemo(() => {
    const chosen = addingCategories
      ? (data?.selected_divisions || []).map(Number)
      : chosenDivisions.length > 0 ? chosenDivisions : (data?.selected_divisions || []).map(Number);
    return doublesDivisions(divisions, chosen);
  }, [divisions, chosenDivisions, data, addingCategories]);
  // Organiser already entered (and paired) this player: show the existing
  // entry and payment only — never the partner picker or enter actions.
  const adminEntered = !!(data as any)?.admin_entered;
  const hasDoublesChoice = enteredDivisions.length > 0 && !adminEntered;

  // Signed in as the invited player: the server already knows who they are, so
  // the partner list opens without the quick phone/surname check. Same cache key
  // as the picker's unverified load, so the list is fetched once.
  const signedInPairing = useQuery({
    queryKey: ["champ-pairing-state", String(data?.champ_id || ""), token || "auth", "unverified"],
    queryFn: () => fetchPairingState(String(data?.champ_id), { token: token || null, verify: null }),
    enabled: !!user && !isTest && !!token && !!data?.champ_id && hasDoublesChoice && partnerNeedsVerify,
    retry: false,
  });
  const partnerVerifyNeeded = partnerNeedsVerify && !signedInPairing.isSuccess;

  // Partner first, then pay: the payment options stay hidden until every
  // doubles event this player entered has a pairing. Shares the picker's cache,
  // so choosing a partner reveals the payment options straight away.
  const pairingVerify = verify.trim() || null;
  const pairingReady = !isTest && !!token && !!data?.champ_id && hasDoublesChoice
    && (!partnerVerifyNeeded || partnerVerifyReady);
  const pairingQ = useQuery({
    queryKey: ["champ-pairing-state", String(data?.champ_id || ""), token || "auth", pairingVerify || "unverified"],
    queryFn: () => fetchPairingState(String(data?.champ_id), { token: token || null, verify: pairingVerify }),
    enabled: pairingReady,
    retry: false,
  });
  const partnersChosen = !hasDoublesChoice
    || (!strictEntryChecks && pairingQ.isError) // legacy events preserve their current behaviour
    || (pairingQ.isSuccess && (strictEntryChecks ? completeEntryPairs : partnersCompleteForPayment)(pairingQ.data, enteredDivisions.map((d) => d.group_number)));

  // Entry fee already paid / waived / on account: the page only needs the partner step.
  const feeAlreadySettled = ["paid", "waived", "on_account"].includes(String(data?.fee_status || ""))
    || ["card", "eft", "cash", "account"].includes(String(data?.fee_settled_via || ""));
  // Own fee paid but still covering a partner (server amount > 0): keep the payment options.
  const stillOwes = !!payOptions?.ok && Number(payOptions.amount_cents || 0) > 0;
  const nothingToPay = feeAlreadySettled && !stillOwes;

  const partnerSection =
    !isTest && data?.champ_id && hasDoublesChoice ? (
      <div className="space-y-2 pt-1">
        <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-2.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
            Doubles partner required
          </p>
          <p className="text-xs text-muted-foreground mt-0.5">
            {feeAlreadySettled
              ? "Your entry fee is sorted. Now choose your partner for each doubles event below — type their name in the search box and tap it."
              : <>Add the exact two-person pairings that will play.{feeCents > 0 ? " The person using this invitation pays every selected player's entry fee once." : ""}</>}
          </p>
        </div>
        {partnerVerifyNeeded && (
          <div className="space-y-1.5">
            <Label htmlFor="partner-verify" className="text-xs">
              {inviteVerificationLabel(verificationKind)}
            </Label>
            <Input
              id="partner-verify"
              inputMode={verificationKind === "phone_last4" ? "numeric" : "text"}
              autoComplete="off"
              value={verify}
              onChange={(e) => {
                setVerify(e.target.value);
                setVerifyError("");
              }}
              placeholder={verificationKind === "phone_last4" ? "e.g. 4821" : "e.g. Pretorius"}
            />
            <p className="text-[11px] text-muted-foreground">
              {verifyError || "A quick check that this invitation is yours — no SquashHub login needed."}
            </p>
            {!partnerVerifyReady && (
              <p className="text-xs font-medium">
                {verificationKind === "phone_last4"
                  ? "Type the last 4 digits above and the list of partners will appear."
                  : "Type your surname above and the list of partners will appear."}
              </p>
            )}
          </div>
        )}
        <DoublesPartnerPicker
          champId={String(data.champ_id)}
          divisions={enteredDivisions}
          token={token || null}
          verify={verify.trim() || null}
          enabled={!partnerVerifyNeeded || partnerVerifyReady}
          onPay={() => goPay(String(data.champ_id))}
        />
        {strictEntryChecks && pairingQ.isError && (
          <div className="space-y-1">
            <p className="text-xs text-destructive">Partner details could not be checked.</p>
            <Button variant="outline" size="sm" disabled={pairingQ.isFetching} onClick={() => void pairingQ.refetch()}>
              <RefreshCw className="mr-1 h-3 w-3" /> Retry partner check
            </Button>
          </div>
        )}

      </div>
    ) : null;

  // Pulling out later: the same invitation is the withdrawal channel.
  const withdrawal = withdrawalInfo(data);
  const withdrawDeadlineLabel = withdrawal.deadline
    ? withdrawal.deadline.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })
    : null;
  // Guests who answered by link have no session, so they prove who they are the
  // same way they did when accepting.
  const withdrawNeedsVerify = !isTest && !user && verificationKind !== "none";
  const withdrawVerifyReady = isInviteVerificationComplete(verificationKind, verify);


  const enteredCategoryDivisions = divisions.filter((d) => defaultDivisionSelection(data).includes(d.group_number));
  const categoryBeingWithdrawn = enteredCategoryDivisions.find((d) => d.group_number === confirmCategoryWithdraw);
  const categoryWithdrawSection = !isTest && withdrawal.open && enteredCategoryDivisions.length > 0 ? (
    <div className="space-y-2 border-t pt-3" data-testid="your-categories">
      <div>
        <p className="text-xs font-medium">Your categories</p>
        <p className="text-[11px] text-muted-foreground">Withdraw from one category without changing your other entries.</p>
      </div>
      <div className="space-y-1.5">
        {enteredCategoryDivisions.map((division) => (
          <div key={division.group_number} className="flex items-center gap-2 rounded-md border px-2.5 py-2">
            <span className="flex-1 text-xs font-medium">{division.label}</span>
            <Button
              variant="outline"
              size="sm"
              className="h-7 px-2 text-[11px]"
              disabled={withdrawCategory.isPending}
              onClick={() => {
                setVerifyError("");
                setConfirmCategoryWithdraw(division.group_number);
              }}
            >
              Withdraw
            </Button>
          </div>
        ))}
      </div>
      {categoryBeingWithdrawn && (
        <div className="space-y-2 rounded-md border border-destructive/40 bg-destructive/5 p-2.5">
          <p className="text-xs">
            Withdraw from {categoryBeingWithdrawn.label}? Your other categories stay unchanged.
            {categoryBeingWithdrawn.match_type === "doubles" ? " Your partner stays entered but will need to choose another partner." : ""}
            {" "}Any paid fee for this category stays paid — no refund or credit is created.
          </p>
          {withdrawNeedsVerify && (
            <div className="space-y-1.5">
              <Label htmlFor="category-withdraw-verify" className="text-xs">
                {inviteVerificationLabel(verificationKind)}
              </Label>
              <Input
                id="category-withdraw-verify"
                inputMode={verificationKind === "phone_last4" ? "numeric" : "text"}
                autoComplete="off"
                value={verify}
                onChange={(e) => {
                  setVerify(e.target.value);
                  setVerifyError("");
                }}
                placeholder={verificationKind === "phone_last4" ? "e.g. 4821" : "e.g. Pretorius"}
              />
              <p className="text-[11px] text-muted-foreground">
                {verifyError || "A quick check that this invitation is yours — no SquashHub login needed."}
              </p>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" size="sm" disabled={withdrawCategory.isPending} onClick={() => setConfirmCategoryWithdraw(null)}>
              Keep category
            </Button>
            <Button
              variant="destructive"
              size="sm"
              disabled={withdrawCategory.isPending || (withdrawNeedsVerify && !withdrawVerifyReady)}
              onClick={() => withdrawCategory.mutate(categoryBeingWithdrawn.group_number)}
            >
              {withdrawCategory.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Yes, withdraw"}
            </Button>
          </div>
        </div>
      )}
    </div>
  ) : null;

  // With one category, its category-specific control replaces the duplicate
  // whole-tournament button. With several, withdrawing from everything remains.
  const withdrawSection = !isTest && withdrawal.open && enteredCategoryDivisions.length === 1 ? null : isTest ? (
    <p className="text-[11px] text-muted-foreground text-center">
      Test only — a real entrant sees a withdraw option here.
    </p>
  ) : withdrawal.open ? (
    <div className="space-y-1.5 border-t pt-3">
      <p className="text-[11px] text-muted-foreground text-center">
        Can't make it any more?
        {withdrawDeadlineLabel ? ` You can pull out until ${withdrawDeadlineLabel}.` : ""}
      </p>
      {confirmWithdraw ? (
        <div className="space-y-2 rounded-md border border-destructive/40 bg-destructive/5 p-2.5">
          <p className="text-xs">
            Pull out of {data?.tournament_name}? You'll be taken out of the draw
            {hasDoublesChoice ? " and your partner will be told" : ""}.
            {feeCents > 0 ? " Any entry fee already paid is not refunded." : ""}
          </p>
          {withdrawNeedsVerify && (
            <div className="space-y-1.5">
              <Label htmlFor="withdraw-verify" className="text-xs">
                {inviteVerificationLabel(verificationKind)}
              </Label>
              <Input
                id="withdraw-verify"
                inputMode={verificationKind === "phone_last4" ? "numeric" : "text"}
                autoComplete="off"
                value={verify}
                onChange={(e) => {
                  setVerify(e.target.value);
                  setVerifyError("");
                }}
                placeholder={verificationKind === "phone_last4" ? "e.g. 4821" : "e.g. Pretorius"}
              />
              <p className="text-[11px] text-muted-foreground">
                {verifyError || "A quick check that this invitation is yours — no SquashHub login needed."}
              </p>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" size="sm" disabled={withdrawEntry.isPending} onClick={() => setConfirmWithdraw(false)}>
              Keep my entry
            </Button>
            <Button
              variant="destructive"
              size="sm"
              disabled={withdrawEntry.isPending || (withdrawNeedsVerify && !withdrawVerifyReady)}
              onClick={() => withdrawEntry.mutate()}
            >
              {withdrawEntry.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Yes, withdraw"}
            </Button>
          </div>
        </div>
      ) : (
        <Button variant="outline" size="sm" className="w-full" onClick={() => setConfirmWithdraw(true)}>
          <LogOut className="w-4 h-4 mr-2" /> Withdraw from this tournament
        </Button>
      )}
    </div>
  ) : (
    <p className="text-[11px] text-muted-foreground text-center border-t pt-3">
      {withdrawal.closedReason} Contact the organiser if you can no longer play.
    </p>
  );



  if (isLoading || authLoading || resolving) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="w-5 h-5 animate-spin text-primary" />
      </div>
    );
  }

  const shell = (children: React.ReactNode) => (
    <div className="min-h-screen bg-background flex items-start sm:items-center justify-center p-4">
      <SEO title="Tournament invitation | SquashHub" description="Respond to your SquashHub tournament invitation." />
      <Card className="w-full max-w-md p-5 space-y-4">
        {isTest ? (
          <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-600">Test invitation</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              This is a preview for organisers. No registration will be changed and no payment will be created.
            </p>
          </div>
        ) : null}
        <InviteContactDetails token={token}
          enabled={!isTest && !!data?.found && !["not_found", "revoked", "closed", "declined"].includes(state)}
          name={data?.invitee_name} tournament={data?.tournament_name}
          verify={verify} verifyLabel={inviteVerificationLabel(verificationKind)}
          onSaved={async (phone) => {
            if (phone.trim()) setVerify(phone.replace(/\D/g, "").slice(-4));
            await refetch();
          }}>
          {children}
        </InviteContactDetails>
      </Card>
    </div>
  );

  if (loadError || resolveError) {
    return shell(
      <div className="text-center space-y-3 py-4">
        <XCircle className="w-8 h-8 text-muted-foreground mx-auto" />
        <h1 className="text-base font-semibold">Couldn't open your invitation</h1>
        <p className="text-sm text-muted-foreground">
          We couldn't reach the invitation just now. Please check your connection and try again.
        </p>
        <Button size="sm" onClick={() => window.location.reload()}>Try again</Button>
      </div>,
    );
  }

  if (state === "not_found" || state === "revoked") {
    return shell(
      <div className="text-center space-y-2 py-4">
        <XCircle className="w-8 h-8 text-muted-foreground mx-auto" />
        <h1 className="text-base font-semibold">Invitation unavailable</h1>
        <p className="text-sm text-muted-foreground">
          {state === "revoked"
            ? "This invitation has been withdrawn by the organiser."
            : "This invitation link is not valid or has expired."}
        </p>
      </div>,
    );
  }

  const payVerifyField = (
<div className="space-y-1.5">
                <Label htmlFor="pay-verify" className="text-xs">
                  {inviteVerificationLabel(verificationKind)}
                </Label>
                <Input
                  id="pay-verify"
                  inputMode={verificationKind === "phone_last4" ? "numeric" : "text"}
                  autoComplete="off"
                  value={verify}
                  onChange={(e) => {
                    setVerify(e.target.value);
                    setVerifyError("");
                  }}
                  placeholder={verificationKind === "phone_last4" ? "e.g. 4821" : "e.g. Pretorius"}
                />
                <p className="text-[11px] text-muted-foreground">
                  {verifyError || "A quick check that this invitation is yours — no SquashHub login needed."}
                </p>
              </div>
  );

  const payChooser =
    !isTest && token ? (
      <InvitePaymentChooser
        ref={payChooserRef}
        token={token}
        verify={verify.trim() || null}
        ready={!!user || !payNeedsVerify || payVerifyReady}
        verifyField={!user && payNeedsVerify && !hasDoublesChoice ? payVerifyField : null}
        cardBusy={payNow.isPending}
        onCard={() => payNow.mutate(undefined)}
        onSettled={() => refetch?.()}
      />
    ) : null;


  const header = (
    <div className="space-y-1">
      <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
        {adminEntered ? `${data?.club_name} has entered you` : `${data?.club_name} invites you`}
      </p>
      <h1 className="text-lg font-bold leading-tight">{data?.tournament_name}</h1>
      {data?.invitee_name && (
        <div className="mt-2 rounded-md border border-primary/40 bg-primary/10 px-3 py-2" data-testid="invite-for-name">
          <p className="text-[11px] uppercase tracking-wider text-muted-foreground">{adminEntered ? "Entry for" : "Invitation for"}</p>
          <p className="text-base font-bold leading-tight text-foreground">{data.invitee_name}</p>
        </div>
      )}
      {adminEntered && (data as any)?.entry_category && (
        <p className="text-xs">Category: <span className="font-medium">{(data as any).entry_category}</span></p>
      )}
      {adminEntered && (data as any)?.partner_name && (
        <p className="text-xs">Your doubles partner: <span className="font-medium">{(data as any).partner_name}</span></p>
      )}
    </div>
  );

  const detailList = (
    <div className="space-y-1.5">
      {details.map((d, i) => (
        <div key={i} className="flex items-center gap-2 text-sm">
          <d.icon className="w-3.5 h-3.5 text-primary shrink-0" />
          <span>{d.label}</span>
        </div>
      ))}
    </div>
  );

  const addCategorySection = additionalDivisions.length > 0 && !isTest ? (
    <div className="space-y-2 rounded-md border border-primary/30 p-3">
      {!addingCategories ? (
        <Button
          variant="outline"
          className="w-full"
          onClick={() => {
            setChosenDivisions(defaultDivisionSelection(data));
            setDivisionError("");
            setAddingCategories(true);
          }}
        >
          <UserPlus className="mr-2 h-4 w-4" /> Add another category
        </Button>
      ) : (
        <>
          <div className="space-y-1">
            <Label className="text-xs">Add another category</Label>
            <p className="text-[11px] text-muted-foreground">Your existing categories stay unchanged. Any additional fee is calculated separately.</p>
          </div>
          <div className="space-y-1">
            {additionalDivisions.map((d) => (
              <label key={d.group_number} className="flex cursor-pointer items-center gap-2 rounded-md border p-2 text-sm">
                <Checkbox
                  checked={chosenDivisions.includes(d.group_number)}
                  onCheckedChange={() => toggleDivision(d.group_number)}
                />
                <span className="flex-1">{d.label}</span>
                {d.match_type === "doubles" && <Badge variant="outline" className="h-4 px-1 text-[9px]">Doubles</Badge>}
              </label>
            ))}
          </div>
          {!user && verificationKind !== "none" && !hasDoublesChoice && (
            <div className="space-y-1.5">
              <Label htmlFor="add-category-verify" className="text-xs">{inviteVerificationLabel(verificationKind)}</Label>
              <Input
                id="add-category-verify"
                inputMode={verificationKind === "phone_last4" ? "numeric" : "text"}
                autoComplete="off"
                value={verify}
                onChange={(e) => { setVerify(e.target.value); setVerifyError(""); }}
                placeholder={verificationKind === "phone_last4" ? "e.g. 4821" : "e.g. Pretorius"}
              />
              <p className="text-[11px] text-muted-foreground">{verifyError || "A quick check that this invitation is yours."}</p>
            </div>
          )}
          {divisionError && <p className="text-[11px] text-destructive">{divisionError}</p>}
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <Button
              disabled={addCategories.isPending || !partnerVerifyReady || mergedInviteDivisionSelection(data, chosenDivisions).length <= defaultDivisionSelection(data).length}
              onClick={() => {
                if (!partnerVerifyReady) {
                  setVerifyError(`Please enter ${inviteVerificationLabel(verificationKind).toLowerCase()} to confirm this invitation is yours.`);
                  return;
                }
                if (mergedInviteDivisionSelection(data, chosenDivisions).length <= defaultDivisionSelection(data).length) {
                  setDivisionError("Please tick the category you want to add.");
                  return;
                }
                setDivisionError("");
                addCategories.mutate();
              }}
            >
              {addCategories.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}
              Save category
            </Button>
            <Button variant="ghost" disabled={addCategories.isPending} onClick={() => {
              setAddingCategories(false);
              setChosenDivisions(defaultDivisionSelection(data));
              setDivisionError("");
            }}>Cancel</Button>
          </div>
        </>
      )}
    </div>
  ) : null;

  // Payment only gates confirmation when the organiser requires pay-before-entry.
  const owesAfterAccept = done === "accepted" && state !== "registered" && feeCents > 0 && data?.payment_required !== false;
  if (state === "registered" || (done === "accepted" && !owesAfterAccept)) {
    return shell(
      <>
        {header}
        {detailList}
        <Badge className="bg-emerald-600 hover:bg-emerald-600">
          <CheckCircle2 className="w-3 h-3 mr-1" /> You're entered
        </Badge>
        {addCategorySection}
        {data?.champ_id && <PlayerUnavailabilityCard champId={String(data.champ_id)} token={isTest ? null : token} verify={verify.trim() || null} readOnly={isTest} />}
        {(data?.fee_settled_via === "account" || data?.fee_status === "on_account") && (
          <p className="text-xs text-muted-foreground">Entry fee charged to your member account.</p>
        )}
        {(data?.fee_status === "paid" || data?.fee_settled_via === "card" || data?.fee_settled_via === "eft" || data?.fee_settled_via === "cash") && (
          <p className="text-xs font-medium text-emerald-600">Entry fee paid — thank you.</p>
        )}
        {partnerSection}
        {isTest ? (
          !hasDoublesChoice && (
            <Button className="w-full" disabled>
              <CreditCard className="w-4 h-4 mr-2" /> Pay {money(feeCents)} entry fee
            </Button>
          )
        ) : nothingToPay ? null : (
          partnersChosen ? (
            <div className="space-y-2">
              {payChooser}
              <PartnerFeeOptions token={token} verify={verify.trim() || null} ready={!!user || !payNeedsVerify || payVerifyReady}
                busy={payNow.isPending} onPay={(scope) => payNow.mutate(scope)} onCharged={() => refetch?.()} />
              {!user && (
                <p className="text-[11px] text-muted-foreground text-center">
                  You can pay straight from this invitation — no login needed.
                </p>
              )}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground text-center rounded-md border border-dashed p-2.5">
              Step 1: choose your doubles partner above. Step 2: the payment options appear here.
            </p>
          )
        )}
        {data?.champ_id && (
          <Button className="w-full" onClick={() => navigate(`/club-champs/${data.champ_id}`)}>
            View tournament
          </Button>
        )}
        {data?.champ_id && <JoinWhatsAppGroupButton champId={data.champ_id} className="w-full" size="default" />}
        {categoryWithdrawSection}
        {withdrawSection}
      </>,
    );
  }

  if (state === "payment_pending" || owesAfterAccept) {
    return shell(
      <>
        {header}
        {detailList}
        <Badge variant="secondary">{adminEntered || !paymentBeforeEntry ? "You're entered · Payment outstanding" : "Not entered yet — pay your entry fee to confirm"}</Badge>
        {addCategorySection}
        {partnerSection}
        {isTest ? (
          !hasDoublesChoice && (
            <Button className="w-full" disabled>
              <CreditCard className="w-4 h-4 mr-2" /> Pay {money(feeCents)} entry fee
            </Button>
          )
        ) : (
          partnersChosen ? (
            <div className="space-y-2">
              {payChooser}
              <PartnerFeeOptions token={token} verify={verify.trim() || null} ready={!!user || !payNeedsVerify || payVerifyReady}
                busy={payNow.isPending} onPay={(scope) => payNow.mutate(scope)} onCharged={() => refetch?.()} />
              {!user && (
                <p className="text-[11px] text-muted-foreground text-center">
                  You can pay straight from this invitation — no login needed.
                </p>
              )}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground text-center rounded-md border border-dashed p-2.5">
              Step 1: choose your doubles partner above. Step 2: the payment options appear here.
            </p>
          )
        )}
        {categoryWithdrawSection}
        {withdrawSection}
      </>,
    );
  }

  if (state === "declined" || done === "declined") {
    return shell(
      <>
        {header}
        <p className="text-sm text-muted-foreground">
          You're not entered for this tournament. Contact the organiser if that was a mistake — they can enter you again.
        </p>
      </>,
    );
  }

  if (state === "closed") {
    const closedOn = formatDate(data?.registration_closes_at);
    return shell(
      <>
        {header}
        {detailList}
        <p className="text-sm text-muted-foreground">
          {closedOn
            ? `Entries closed on ${closedOn}, so this invitation can no longer be answered.`
            : "Entries for this tournament have closed."}{" "}
          Contact the organiser if you still want to play — they can reopen entries.
        </p>
      </>,
    );
  }


  if (state === "needs_signup") {
    return shell(
      <>
        {header}
        {detailList}
        <p className="text-sm text-muted-foreground">
          You don't have a SquashHub login yet. Create one with this invitation — we'll link it to your club
          membership automatically and bring you straight back here to confirm your entry.
        </p>
        <Button className="w-full" onClick={() => navigate(inviteSignupPath(token))}>
          <UserPlus className="w-4 h-4 mr-2" /> Create your account
        </Button>
        <Button variant="outline" className="w-full" onClick={() => navigate(inviteLoginPath(token))}>
          <LogIn className="w-4 h-4 mr-2" /> I already have an account
        </Button>
      </>,
    );
  }

  if (state === "needs_login") {
    return shell(
      <>
        {header}
        {detailList}
        <p className="text-sm text-muted-foreground">
          Sign in to your SquashHub account to confirm this entry. We'll bring you straight back here.
        </p>
        <Button className="w-full" onClick={() => navigate(inviteLoginPath(token))}>
          <LogIn className="w-4 h-4 mr-2" /> Sign in to respond
        </Button>
      </>,
    );
  }


  const busy = respond.isPending;
  const verifyLabel = inviteVerificationLabel(verificationKind);
  const verifyReady = isInviteVerificationComplete(verificationKind, verify);
  // Doubles if a ticked category is doubles, or (nothing ticked yet) every
  // category on offer is doubles.
  const doublesEntry =
    !adminEntered &&
    (chosenDivisions.length > 0
      ? doublesDivisions(divisions, chosenDivisions).length > 0
      : divisions.length > 0 && doublesDivisions(divisions, divisions.map((d) => d.group_number)).length === divisions.length);
  const acceptLabel = inviteAcceptLabel({ feeCents, prepaid: prepaidNeedsCategory, doubles: doublesEntry, paymentBeforeEntry });
  const acceptBlocker = isTest
    ? null
    : inviteAcceptBlocker({
        mustChooseDivision: mustChooseDivision || divisions.length > 1,
        chosenCount: chosenDivisions.length,
        verifyReady,
        verifyLabel,
      });

  function act(accept: boolean) {
    if (isTest) {
      toast.info(
        accept
          ? feeCents > 0
            ? "Test only — a real invitee would now go to the entry fee payment page."
            : "Test only — a real invitee would be entered immediately."
          : "Test only — a real invitee would be marked as declined.",
      );
      return;
    }
    if (accept && mustChooseDivision && chosenDivisions.length === 0) {
      setDivisionError(multiDivisionAllowed ? "Please tick at least one division you want to play in." : "Please choose the league you want to play in.");
      return;
    }
    if (!verifyReady) {
      setVerifyError(`Please enter ${verifyLabel.toLowerCase()} to confirm this invitation is yours.`);
      return;
    }
    setVerifyError("");
    respond.mutate(accept);
  }

  return shell(
    <>
      {header}
      {detailList}
      {divisions.length > 1 && (
        <div className="space-y-1.5">
          <Label className="text-xs">Which do you want to play in?</Label>
          <p className="text-[11px] text-muted-foreground">
            {prepaidNeedsCategory
              ? "Choose one category."
              : multiDivisionAllowed
              ? "You may enter more than one — tick every division you want to play."
              : "All leagues play at the same time until the bell — choose one."}
          </p>
          <div className="space-y-1">
            {divisions.map((d) => (
              <label
                key={d.group_number}
                className="flex items-center gap-2 rounded-md border p-2 text-sm cursor-pointer"
              >
                <Checkbox
                  checked={chosenDivisions.includes(d.group_number)}
                  className={multiDivisionAllowed ? undefined : "rounded-full"}
                  onCheckedChange={() => toggleDivision(d.group_number)}
                />
                <span className="flex-1">{d.label}</span>
                {!feeTiers && d.fee_cents != null && d.fee_cents > 0 && (
                  <span className="text-xs text-muted-foreground">{money(d.fee_cents)}</span>
                )}
                {d.match_type === "doubles" && (
                  <Badge variant="outline" className="text-[9px] h-4 px-1">Doubles</Badge>
                )}
              </label>
            ))}
          </div>
          {feeTiers && data?.payment_required && (
            <p className="text-[11px] text-muted-foreground">Package price: {tierSummary(feeTiers, money)}</p>
          )}
          {divisionError && <p className="text-[11px] text-destructive">{divisionError}</p>}
        </div>
      )}
      {prepaidNeedsCategory ? (
        <p className="text-xs rounded-md border border-primary/40 bg-primary/5 p-2.5">
          Your entry fee for one category is already paid. Choose your category above and tap Accept to complete your entry — you won't be asked to pay again.
        </p>
      ) : feeCents > 0 && (
        <p className="text-xs text-muted-foreground">
          {doublesEntry
            ? "This is a doubles entry — next you choose your partner, then the payment options appear."
            : paymentBeforeEntry
            ? "Accepting reserves your place — you'll go straight to the entry fee payment page."
            : "Confirm your entry now. Your entry fee can be paid later."}
        </p>
      )}

      {!isTest && verificationKind !== "none" && (
        <div className="space-y-1.5">
          <Label htmlFor="invite-verify" className="text-xs">
            {verifyLabel}
          </Label>
          <Input
            id="invite-verify"
            inputMode={verificationKind === "phone_last4" ? "numeric" : "text"}
            autoComplete="off"
            value={verify}
            onChange={(e) => {
              setVerify(e.target.value);
              setVerifyError("");
            }}
            placeholder={verificationKind === "phone_last4" ? "e.g. 4821" : "e.g. Pretorius"}
          />
          <p className="text-[11px] text-muted-foreground">
            {verifyError || "A quick check that this invitation is yours — no SquashHub login needed."}
          </p>
        </div>
      )}
      {confirmDecline ? (
        // A mis-tap must never take someone out of a tournament: declining is
        // always a two-step, clearly worded choice.
        <div className="space-y-2 rounded-md border border-destructive/40 bg-destructive/5 p-2.5">
          <p className="text-xs">
            Are you sure you don't want to play in {data?.tournament_name || "this tournament"}? The
            organiser will be told you are not entering.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" size="sm" disabled={busy} onClick={() => setConfirmDecline(false)}>
              No, go back
            </Button>
            <Button
              variant="destructive"
              size="sm"
              disabled={busy}
              onClick={() => {
                setConfirmDecline(false);
                act(false);
              }}
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : "Yes, I'm not playing"}
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-1.5 pt-1">
          <div className="grid grid-cols-[1fr_2fr] gap-2">
            <Button variant="outline" disabled={busy} onClick={() => setConfirmDecline(true)}>
              Decline
            </Button>
            <Button className="h-auto min-h-10 whitespace-normal leading-tight py-2" disabled={busy || !!acceptBlocker} onClick={() => act(true)}>
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : acceptLabel}
            </Button>
          </div>
          {acceptBlocker && <p className="text-[11px] text-muted-foreground text-right">{acceptBlocker}</p>}
        </div>
      )}
      {!isTest && (
        <button
          type="button"
          className="text-[11px] text-muted-foreground underline w-full text-center"
          onClick={() => navigate(inviteLoginPath(token))}
        >
          Prefer to sign in to your SquashHub account instead?
        </button>
      )}
    </>,
  );
}
