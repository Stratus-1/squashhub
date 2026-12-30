import { useChampEntrySummary } from "@/hooks/use-champ-entry-summary";
import { useChampFeeTiers } from "@/hooks/use-champ-fee-tiers";
import { entryDueCents, ownEvents, feeBreakdownLabel } from "@/lib/tournaments/entry-fee";
import { useEffect, useMemo, useRef, useState } from "react";
import { TournamentInviteRegisterDialog } from "@/components/tournaments/TournamentInviteRegisterDialog";
import { entryHasDoubles } from "@/lib/tournaments/doubles";
import { shortDate } from "@/lib/account-due";
import { isSupportedGateway } from "@/lib/club-payments";
import { inviteePath, withdrawalInfo, type InvitePayload } from "@/lib/tournaments/invite-link";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams, useNavigate } from "react-router-dom";
import { fromExt } from "@/lib/supabase-ext";
import { supabase } from "@/integrations/supabase/client";
import { useMemberContext } from "@/contexts/MemberContext";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { buildYocoReturnUrl, clearPendingYocoSession, getPendingYocoSession, openYocoCheckout, rememberPendingYocoSession } from "@/lib/yoco-native-checkout";
import { parseRoundDeadlines } from "@/lib/tournaments/round-deadlines";

import { ArrowRight, CalendarClock, CheckCircle, CreditCard, Loader2, Trophy, XCircle } from "lucide-react";
import { toast } from "sonner";

type NotificationLike = {
  id?: string;
  type?: string | null;
  read?: boolean;
  data?: Record<string, any> | null;
};

type Props = {
  notification?: NotificationLike | null;
  champId?: string;
  registrationId?: string;
  champ?: any;
  className?: string;
  onResolved?: () => void;
};

const GENDER_LABELS: Record<string, string> = { men: "Men's", ladies: "Ladies'", mixed: "Mixed", open: "Open" };
const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function formatMoney(cents: number) {
  return `R${(Number(cents || 0) / 100).toFixed(2)}`;
}

export function isTournamentInviteNotification(notification?: { type?: string | null }) {
  return notification?.type === "tournament_invite" || notification?.type === "tournament_partner_invite";
}

export function TournamentInviteActions({ notification, champId, registrationId, champ: champProp, className, onResolved }: Props) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { linkedMembers } = useMemberContext();
  const verifiedRef = useRef<string | null>(null);
  const [registerOpen, setRegisterOpen] = useState(false);
  const [confirmDecline, setConfirmDecline] = useState(false);

  const data = notification?.data || {};
  const resolvedChampId = champId || data.champ_id;
  const isPartnerInvite = notification?.type === "tournament_partner_invite";

  const { data: fetchedChamp, isLoading: champLoading } = useQuery({
    queryKey: ["tournament-invite-champ", resolvedChampId],
    queryFn: async () => {
      const { data, error } = await fromExt("club_champs").select("*").eq("id", resolvedChampId).maybeSingle();
      if (error) throw error;
      return data as any | null;
    },
    enabled: !!resolvedChampId && !champProp,
  });

  const champ = champProp || fetchedChamp;

  // Category match types live on the tournament; a stale top-level "singles"
  // must never hide the doubles partner step.
  const { data: categoryMatchTypes } = useQuery({
    queryKey: ["tournament-category-match-types", champ?.id],
    queryFn: async () => {
      const { data } = await fromExt("tournaments").select("league_match_types").eq("id", champ.id).maybeSingle();
      return (data as any)?.league_match_types ?? null;
    },
    enabled: !!champ?.id && champ?.match_type !== "doubles",
  });
  const champDoubles = entryHasDoubles(champ?.match_type, categoryMatchTypes);

  // Resolve registration: explicit id wins, otherwise look up by champ + linked member
  const { activeMember } = useMemberContext();
  const allLinkedIds = useMemo(() => linkedMembers.map((m) => m.id).filter(Boolean), [linkedMembers]);
  // Look up the selected profile's own invitation first (shared family logins).
  const linkedMemberIds = useMemo(
    () => (activeMember?.id && allLinkedIds.includes(activeMember.id) ? [activeMember.id] : allLinkedIds),
    [activeMember?.id, allLinkedIds],
  );
  const { data: registrationByLookup } = useQuery({
    queryKey: ["tournament-invite-reg-lookup", resolvedChampId, linkedMemberIds.join(",")],
    queryFn: async () => {
      if (!resolvedChampId || linkedMemberIds.length === 0) return null;
      const { data, error } = await fromExt("club_champs_registrations")
        .select("id")
        .eq("champ_id", resolvedChampId)
        .in("club_member_id", linkedMemberIds)
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data as { id: string } | null;
    },
    enabled: !registrationId && !data.registration_id && !!resolvedChampId && linkedMemberIds.length > 0,
  });

  const resolvedRegistrationId = registrationId || data.registration_id || registrationByLookup?.id;

  const { data: registration, refetch: refetchRegistration, isLoading: regLoading } = useQuery({
    queryKey: ["tournament-invite-registration", resolvedRegistrationId],
    queryFn: async () => {
      const { data, error } = await fromExt("club_champs_registrations")
        .select("*, player:club_member_id(id, name, profiles:user_id(name)), partner:partner_member_id(id, name, profiles:user_id(name))")
        .eq("id", resolvedRegistrationId)
        .maybeSingle();
      if (error) throw error;
      return data as any | null;
    },
    enabled: !!resolvedRegistrationId,
  });

  const { data: clubInfo } = useQuery({
    queryKey: ["club-payment-gateway", champ?.club_id],
    queryFn: async () => {
      const { data } = await fromExt("clubs").select("payment_gateway").eq("id", champ.club_id).maybeSingle();
      return data as { payment_gateway: string | null } | null;
    },
    enabled: !!champ?.club_id,
  });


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
  const entryFeeCents = (registration as any)?.confirmed_at && feeBreakdown ? Number(feeBreakdown.own_due_cents || 0) : entryDueCents(eventFeeCents, (registration as any)?.division_choices, [], feeTiers);
  const feeEvents = (registration as any)?.confirmed_at && feeBreakdown ? Number(feeBreakdown.own_events || 0) : ownEvents((registration as any)?.division_choices);
  const paymentRequired = !!champ?.payment_required && eventFeeCents > 0;
  const paymentMethods = (champ?.payment_methods || []) as string[];
  const acceptsCard = paymentMethods.includes("card");
  const acceptsEft = paymentMethods.includes("eft");
  const payWays = [acceptsCard && isSupportedGateway(clubInfo?.payment_gateway) && "card", acceptsEft && "EFT"].filter(Boolean).join(" or ");
  const yocoReady = acceptsCard && clubInfo?.payment_gateway === "yoco";
  // A fee charged to the member account (or otherwise settled) counts as entered,
  // even if the row's status still says pending_payment.
  const feeSettled = ["account", "card", "eft", "cash"].includes(String((registration as any)?.fee_settled_via || ""))
    || ["paid", "on_account", "waived"].includes(String((registration as any)?.fee_status || ""));
  const rawStatus = String(registration?.status || "");
  const status = feeSettled && (rawStatus === "pending_payment" || rawStatus === "pending_eft") ? "registered" : rawStatus;
  // Acceptance is an explicit user action (confirmed_at set via RSVP). Admin
  // pre-marking someone as Paid must NOT flip the invite to Accepted.
  const hasRsvp = !!registration?.confirmed_at;
  const isAccepted = isPartnerInvite
    ? !!registration?.partner_confirmed
    : hasRsvp;
  const isDeclined = status === "cancelled" || (isPartnerInvite && !registration?.partner_member_id && registration?.partner_confirmed === false);

  // Auto-clear the notification once the invite is already resolved (accepted/paid/declined),
  // so the "new notifications" popup stops re-appearing for users who've already responded.
  const autoClearedRef = useRef(false);
  useEffect(() => {
    if (autoClearedRef.current) return;
    if (!notification?.id || notification.read) return;
    if (!registration) return;
    if (!(isAccepted || isDeclined)) return;
    autoClearedRef.current = true;
    (async () => {
      await supabase.from("notifications").update({ read: true }).eq("id", notification.id);
      invalidateNotifications();
      onResolved?.();
    })();
  }, [notification?.id, notification?.read, registration, isAccepted, isDeclined]); // eslint-disable-line react-hooks/exhaustive-deps


  const invalidateNotifications = () => {
    qc.invalidateQueries({ queryKey: ["notifications"] });
    qc.invalidateQueries({ queryKey: ["notifications-unread-count"] });
    qc.invalidateQueries({ queryKey: ["unread-notifications-modal"] });
  };

  const markNotificationRead = async () => {
    if (!notification?.id) return;
    await supabase.from("notifications").update({ read: true }).eq("id", notification.id);
  };

  const launchPayment = async () => {
    if (!champ || !registration) return;
    const returnParams = new URLSearchParams(window.location.search);
    returnParams.set("ctx", "tournament");
    returnParams.set("yoco_registration", registration.id);
    if (notification?.id) returnParams.set("notificationId", notification.id);
    const return_url = buildYocoReturnUrl(`${window.location.pathname}?${returnParams.toString()}`);
    const { data, error } = await supabase.functions.invoke("yoco-create-checkout", {
      body: {
        club_id: champ.club_id,
        club_member_id: registration.club_member_id,
        amount: entryFeeCents / 100,
        purpose: "tournament",
        champ_registration_id: registration.id,
        description: `${champ.name} entry fee`,
        return_url,
      },
    });
    if (error) throw error;
    if (data?.session_id) rememberPendingYocoSession(data.session_id, window.location.pathname);
    if (data?.redirect_url) await openYocoCheckout(data.redirect_url);
  };

  useEffect(() => {
    const pending = getPendingYocoSession();
    const cancelled = searchParams.get("yoco_cancelled");
    const yocoStatus = searchParams.get("yoco_status");
    const sid = searchParams.get("yoco_session") || cancelled || (pending?.returnPath === window.location.pathname ? pending.sessionId : null);
    const ctx = searchParams.get("ctx");
    const yocoReg = searchParams.get("yoco_registration");
    if ((ctx && ctx !== "tournament") || (!sid && !cancelled) || (resolvedRegistrationId && yocoReg && yocoReg !== resolvedRegistrationId)) return;
    const token = sid || cancelled || "";
    if (verifiedRef.current === token) return;
    verifiedRef.current = token;

    (async () => {
      try {
        let status = "";
        let isTest = false;
        for (let attempt = 0; attempt < 12; attempt += 1) {
          const { data, error } = await supabase.functions.invoke("yoco-verify-checkout", { body: { session_id: sid } });
          if (error) throw error;
          status = data?.status || "";
          isTest = !!data?.test;
          if (status === "completed") break;
          if (["failed", "expired", "cancelled"].includes(status) && yocoStatus !== "failure") break;
          await new Promise((resolve) => setTimeout(resolve, 1500));
        }
        if (status === "completed" && isTest) {
          clearPendingYocoSession(sid || undefined);
          toast.info("TEST payment succeeded — the entry was NOT marked paid.", { duration: 10000 });
        } else if (status === "completed") {
          clearPendingYocoSession(sid || undefined);
          await markNotificationRead();
          await refetchRegistration();
          invalidateNotifications();
          toast.success("Entry paid — tournament registration confirmed.");
          onResolved?.();
        } else if (status === "failed") {
          clearPendingYocoSession(sid || undefined);
          toast.error(
            "Your bank declined the card. Enable Online / Internet Purchases in your FNB or Absa app, then try again — or use Google Pay / EFT. Your invite stays open.",
            { duration: 12000 },
          );
        } else if (status === "expired") {
          clearPendingYocoSession(sid || undefined);
          toast.error("Payment expired. Your invite will stay open.");
        } else if (status === "cancelled") {
          clearPendingYocoSession(sid || undefined);
          toast.info("Payment cancelled — your invite will stay open.");
        } else if (cancelled) {
          toast.info("Payment returned without a final result yet. Your invite will stay open while we keep checking.");
        } else if (yocoStatus === "failure") {
          toast.info("Yoco returned before final confirmation. Your invite will stay open while we keep checking.");
        }
      } catch (e: any) {
        toast.error(e.message || "Could not verify payment");
      } finally {
        const next = new URLSearchParams(searchParams);
        next.delete("yoco_session");
        next.delete("yoco_cancelled");
        next.delete("yoco_status");
        next.delete("yoco_registration");
        next.delete("ctx");
        setSearchParams(next, { replace: true });
      }
    })();
  }, [resolvedRegistrationId, searchParams, setSearchParams]); // eslint-disable-line react-hooks/exhaustive-deps

  const respond = useMutation({
    mutationFn: async (accept: boolean) => {
      if (!registration) throw new Error("Invite not found");

      if (!accept) {
        if (isPartnerInvite) {
          const { error } = await fromExt("club_champs_registrations")
            .update({ partner_member_id: null, partner_confirmed: false })
            .eq("id", registration.id);
          if (error) throw error;
        } else {
          const { error } = await fromExt("club_champs_registrations").update({ status: "cancelled" }).eq("id", registration.id);
          if (error) throw error;
        }
        await markNotificationRead();
        return "declined";
      }

      if (isPartnerInvite) {
        const { error } = await fromExt("club_champs_registrations").update({ partner_confirmed: true }).eq("id", registration.id);
        if (error) throw error;
        await markNotificationRead();
        return "accepted";
      }

      // Player invite: RPC credits the entry fee to the player's account and updates status
      const { data: rpcData, error: rpcErr } = await (supabase as any).rpc("accept_tournament_invite", {
        p_registration_id: registration.id,
        p_accept: true,
      });
      if (rpcErr) throw rpcErr;
      await markNotificationRead();

      const newStatus = (rpcData as any)?.status as string;
      if (newStatus === "pending_eft" && yocoReady) {
        await launchPayment();
        return "payment_started";
      }
      return newStatus === "pending_eft" ? "eft" : "accepted";
    },
    onSuccess: async (result) => {
      await refetchRegistration();
      invalidateNotifications();
      if (result === "payment_started") return;
      toast.success(result === "declined" ? "Tournament invite declined." : result === "eft" ? "Invite accepted — EFT payment pending." : "Tournament invite accepted.");
      onResolved?.();
    },
    onError: (e: any) => toast.error(e.message || "Could not update invite"),
  });

  const entrySummary = useChampEntrySummary(champ, registration, formatMoney);
  // Family members sharing one login each get their own card: say whose it is.
  const sharedLogin = allLinkedIds.length > 1;
  const playerName = String(registration?.player?.name || registration?.player?.profiles?.name || "").trim();
  // Doubles partner choice and payment use the player's personal invitation link,
  // the same page the email/WhatsApp link opens (its own partner list and checks).
  const doublesViaLink = !isPartnerInvite && champDoubles && champ?.partner_mode === "players" && !!registration?.invite_token;
  const openEntry = () => {
    if (doublesViaLink) {
      onResolved?.();
      navigate(inviteePath(String(registration.invite_token)));
      return;
    }
    setRegisterOpen(true);
  };
  const detailRows = useMemo(() => {
    if (!champ) return [];
    const selfScheduled = String(champ.scheduling_mode || "") === "self";
    const deadlines = selfScheduled ? parseRoundDeadlines(champ.round_play_by) : [];
    const scheduleRows = selfScheduled
      ? [
          "Players arrange their own games — no fixed court times",
          ...deadlines.map((d) => `${d.label} to be played by ${shortDate(d.date)}`),
        ]
      : [
          `${(champ.play_days as number[] | undefined)?.map((d) => DAY_NAMES[d]).join(", ") || "Tournament days"} · ${String(champ.start_time || "").slice(0, 5)} – ${String(champ.end_time || "").slice(0, 5)}`,
        ];
    const useTotal = entrySummary.totalDueCents != null && entrySummary.eventLabels.length > 0;
    return [
      entrySummary.eventLabels.length ? entrySummary.eventLabels.join(" · ") : `${GENDER_LABELS[champ.gender] || champ.gender} ${champ.match_type === "doubles" ? "Doubles" : "Singles"}`,
      champ.end_date && champ.end_date !== champ.start_date ? `${shortDate(champ.start_date)} to ${shortDate(champ.end_date)}` : shortDate(champ.start_date),
      ...scheduleRows,
      paymentRequired
        ? `${useTotal ? `Total due: ${formatMoney(entrySummary.totalDueCents!)}` : `${feeBreakdownLabel(eventFeeCents, feeEvents, formatMoney, feeTiers)} entry fee`}${payWays ? ` · by ${payWays}` : ""}`
        : "No entry fee",
    ].filter(Boolean);
  }, [payWays, champ, entryFeeCents, eventFeeCents, feeEvents, feeTiers, paymentRequired, entrySummary.eventLabels.join("|"), entrySummary.totalDueCents]);


  if (champLoading || regLoading) {
    return <Card className={cn("p-3 flex items-center justify-center", className)}><Loader2 className="w-4 h-4 animate-spin text-primary" /></Card>;
  }

  // If we have the tournament but the user isn't registered yet (e.g. update broadcast),
  // prompt them to register instead of showing a dead-end "not available" message.
  if (champ && !registration) {
    const openTournament = () => {
      onResolved?.();
      navigate(`/club-champs/${champ.id}`);
    };
    return (
      <Card className={cn("p-3 border-primary/30 bg-primary/5", className)}>
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-full bg-primary/15 text-primary flex items-center justify-center shrink-0">
            <Trophy className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-base font-semibold break-words">{champ.name}</p>
            <p className="text-sm text-muted-foreground">
              You're not registered yet. Open the tournament to register{paymentRequired ? ` (${formatMoney(entryFeeCents)} entry)` : ""}.
            </p>
            <Button className="h-auto min-h-12 whitespace-normal text-base font-semibold mt-3 w-full" onClick={openTournament}>
              Register / View Tournament <ArrowRight className="w-4 h-4 ml-1" />
            </Button>
          </div>
        </div>
      </Card>
    );
  }

  if (!champ || !registration) {
    return <Card className={cn("p-3 text-sm text-muted-foreground", className)}>Tournament invite details are not available.</Card>;
  }

  return (
    <Card className={cn("p-3 border-primary/30 bg-primary/5", className)}>
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-full bg-primary/15 text-primary flex items-center justify-center shrink-0">
          <Trophy className="w-4 h-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-base font-semibold break-words">{champ.name}</p>
              <p className="text-sm text-muted-foreground">{isPartnerInvite ? "Doubles partner invite" : "Tournament invitation"}</p>
              {sharedLogin && playerName && (
                <p className="text-sm font-semibold text-foreground mt-0.5">For {playerName}</p>
              )}
            </div>
            <Badge variant={isAccepted ? "default" : isDeclined ? "secondary" : "outline"} className="text-xs shrink-0">
              {isDeclined ? "Declined" : isAccepted ? (status === "pending_eft" ? "EFT pending" : "Accepted") : paymentRequired ? "Payment due" : "Awaiting reply"}
            </Badge>
          </div>

          <div className="grid gap-1 mt-2 text-sm">
            {detailRows.map((row) => (
              <div key={row} className="flex items-center gap-1.5 text-muted-foreground">
                <CalendarClock className="w-4 h-4 shrink-0" />
                <span>{row}</span>
              </div>
            ))}
          </div>

          {!isAccepted && !isDeclined && (() => {
            const doublesPickPartner = !isPartnerInvite && champDoubles && champ?.partner_mode === "players";
            return (
            <>
              {doublesPickPartner && (
                <p className="text-sm text-muted-foreground mt-2">
                  This is a doubles tournament — you'll confirm your attendance <span className="font-medium text-foreground">and select your partner</span> (if you've agreed with someone already) in the next step.
                </p>
              )}
              {confirmDecline ? (
                // Declining is never one tap — a mis-tap must not remove someone.
                <div className="mt-3 space-y-2 rounded-lg border border-destructive/40 bg-destructive/5 p-2.5">
                  <p className="text-sm">
                    Are you sure you don't want to play in {champ?.name || "this tournament"}? The organiser
                    will be told you are not entering.
                  </p>
                  <div className="flex gap-2">
                    <Button variant="outline" className="h-auto min-h-12 whitespace-normal text-base font-semibold flex-1" disabled={respond.isPending} onClick={() => setConfirmDecline(false)}>
                      No, go back
                    </Button>
                    <Button
                        variant="destructive"
                      className="h-auto min-h-12 whitespace-normal text-base font-semibold flex-1"
                      disabled={respond.isPending}
                      onClick={() => {
                        setConfirmDecline(false);
                        respond.mutate(false);
                      }}
                    >
                      {respond.isPending ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : "Yes, I'm not playing"}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row gap-2 mt-3">
                  <Button
                    className="h-auto min-h-12 whitespace-normal text-base font-semibold flex-1"
                    disabled={respond.isPending}
                    onClick={() => (isPartnerInvite ? respond.mutate(true) : openEntry())}
                  >
                    {respond.isPending ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : paymentRequired ? <CreditCard className="w-4 h-4 mr-1" /> : <CheckCircle className="w-4 h-4 mr-1" />}
                    {isPartnerInvite ? "Accept Partner" : doublesPickPartner ? (paymentRequired ? `Confirm & select partner · ${formatMoney(entryFeeCents)}` : "Confirm attendance & select partner") : paymentRequired ? `Register to accept · ${formatMoney(entryFeeCents)}` : "Register to accept"}
                  </Button>
                  <Button variant="outline" className="h-auto min-h-12 whitespace-normal text-base font-semibold flex-1" disabled={respond.isPending} onClick={() => setConfirmDecline(true)}>
                    <XCircle className="w-4 h-4 mr-1" /> Decline
                  </Button>
                </div>
              )}
            </>
            );
          })()}

          {/* Accepted but still owing / still needs a partner — reopen the sheet */}
          {isAccepted && !isPartnerInvite && (status === "pending_payment" || status === "pending_eft" || (champDoubles && champ?.partner_mode === "players" && !registration?.partner_member_id)) && (
            <div className="mt-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 space-y-2">
              <p className="text-sm font-medium text-amber-700 dark:text-amber-400">
                {status === "pending_payment" || status === "pending_eft"
                  ? "Accepted — not entered yet. Pay your entry fee to confirm your place."
                  : "You're in — one more step: select your doubles partner. If you've agreed with someone, pick them now; otherwise come back and do it any time before the draw."}
              </p>
              <Button className="h-auto min-h-12 whitespace-normal text-base font-semibold w-full" onClick={openEntry}>
                {champDoubles && champ?.partner_mode === "players" ? (status === "pending_payment" || status === "pending_eft" ? "Select partner & pay" : "Select my doubles partner") : (status === "pending_payment" || status === "pending_eft" ? "Pay entry fee / upload proof" : "Select my doubles partner")}
              </Button>
            </div>
          )}

          {isAccepted && !isDeclined && !isPartnerInvite && (
            <TournamentWithdrawalAction champId={champ.id} champName={champ.name} registration={registration}
              doubles={champDoubles} entryFeeCents={eventFeeCents} onResolved={onResolved} className="mt-3 w-full" />
          )}

          {!isPartnerInvite && (
            <TournamentInviteRegisterDialog
              open={registerOpen}
              onOpenChange={setRegisterOpen}
              champ={champ}
              registration={registration}
              paymentGateway={clubInfo?.payment_gateway || null}
              onAccepted={markNotificationRead}
              onDone={async () => {
                await refetchRegistration();
                invalidateNotifications();
                onResolved?.();
              }}
            />
          )}

        </div>
      </div>
    </Card>
  );
}

/** One protected withdrawal control for both Home layouts and invitation cards. */
export function TournamentWithdrawalAction({ champId, champName, registration: suppliedRegistration, doubles = false, entryFeeCents = 0, onResolved, className }: {
  champId: string; champName: string; registration?: any; doubles?: boolean; entryFeeCents?: number; onResolved?: () => void; className?: string;
}) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { activeMember } = useMemberContext();
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const { data: fetchedRegistration, refetch } = useQuery({
    queryKey: ["home-tournament-withdraw-registration", champId, activeMember?.id],
    queryFn: async () => {
      const { data, error } = await fromExt("club_champs_registrations").select("*")
        .eq("champ_id", champId).eq("club_member_id", activeMember.id).maybeSingle();
      if (error) throw error;
      return data as any;
    },
    enabled: !suppliedRegistration && !!champId && !!activeMember?.id,
  });
  const registration = suppliedRegistration || fetchedRegistration;
  const refetchRegistration = async () => {
    await qc.invalidateQueries({ queryKey: ["tournament-invite-registration", registration?.id] });
    if (!suppliedRegistration) await refetch();
  };
  const invalidateNotifications = () => {
    qc.invalidateQueries({ queryKey: ["notifications"] });
    qc.invalidateQueries({ queryKey: ["notifications-unread-count"] });
    qc.invalidateQueries({ queryKey: ["unread-notifications-modal"] });
  };
  // Read the same server-provided withdrawal policy as the personal invite page.
  const { data: withdrawalPayload } = useQuery({
    queryKey: ["tournament-invite-withdrawal", registration?.invite_token, registration?.status],
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("get_tournament_invite", { p_token: registration.invite_token });
      if (error) throw error;
      return data as InvitePayload;
    },
    enabled: !!registration?.confirmed_at && registration?.status !== "cancelled" && !!registration?.invite_token,
  });
  const canWithdraw = !!withdrawalPayload?.found && !withdrawalPayload.revoked
    && withdrawalInfo(withdrawalPayload).open && !!registration?.confirmed_at && registration?.status !== "cancelled";

  const withdrawEntry = useMutation({
    mutationFn: async () => {
      const { error } = await (supabase as any).rpc("withdraw_tournament_entry_public", {
        p_token: registration.invite_token,
        p_verify: null,
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      setConfirmWithdraw(false);
      await refetchRegistration();
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["dashboard-tournament-invites"] }),
        qc.invalidateQueries({ queryKey: ["club-champs"] }),
        qc.invalidateQueries({ queryKey: ["champ-entries"] }),
        qc.invalidateQueries({ queryKey: ["champ-registrations"] }),
        qc.invalidateQueries({ queryKey: ["tournament-registrations"] }),
        qc.invalidateQueries({ queryKey: ["member-home-tournaments"] }),
        qc.invalidateQueries({ queryKey: ["member-home-tournament-field"] }),
      ]);
      invalidateNotifications();
      toast.success("You've been withdrawn — the organiser has been updated.");
      onResolved?.();
    },
    onError: (e: any) => toast.error(e.message || "Could not withdraw your entry"),
  });

  if (!canWithdraw) return null;
  if (!confirmWithdraw) {
    return (
      <button type="button" className={cn("member-pilot-small-button", className)} onClick={() => {
        // If the server requires an identity check, use the existing
        // invite page's verification fields rather than bypassing it.
        if (withdrawalPayload?.verification_kind && withdrawalPayload.verification_kind !== "none") {
          onResolved?.();
          navigate(inviteePath(String(registration.invite_token)));
        } else {
          setConfirmWithdraw(true);
        }
      }}>
        Withdraw
      </button>
    );
  }
  return (
    <div className={cn("col-span-full space-y-3", className)}>
      <p>
        <strong className="block font-semibold">Withdraw from {champName}?</strong>
        <span>
          You'll be taken out of the draw.
          {doubles || registration?.partner_member_id ? " Your partner will be told." : ""}
          {Math.max(entryFeeCents, withdrawalPayload?.entry_fee_cents || 0) > 0 ? " Any entry fee already paid is not refunded." : ""}
        </span>
      </p>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" className="h-12 text-base font-semibold" autoFocus disabled={withdrawEntry.isPending} onClick={() => setConfirmWithdraw(false)}>
          Keep my entry
        </Button>
        <Button variant="destructive" className="h-12 text-base font-semibold" disabled={withdrawEntry.isPending} onClick={() => withdrawEntry.mutate()}>
          {withdrawEntry.isPending ? <Loader2 className="w-4 h-4 animate-spin" aria-label="Withdrawing" /> : "Yes, withdraw"}
        </Button>
      </div>
    </div>
  );
}
