import { MonthlySetupReminder } from "@/components/MonthlySetupReminder";
import { useEffect, useState, useCallback } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useMemberContext } from "@/contexts/MemberContext";
import { useClubContext } from "@/contexts/ClubContext";
import { useMyClub } from "@/hooks/use-club";
import { isRiversideMemberPilot } from "@/lib/member-pilot";
import { useNavigate } from "react-router-dom";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { Bell, Calendar, CheckCircle, Swords, Trophy, ChevronRight, Check, ExternalLink, ThumbsUp, ThumbsDown, Users } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { toast } from "sonner";
import { useAppOpening } from "@/lib/app-opening";
import { getNotificationNavigation } from "@/lib/notification-navigation";
import { notificationActions, messageWithoutActionLinks, messageWithoutEntryLink, isTournamentEntryNotification } from "@/lib/notification-actions";
import { TournamentInviteActions, isTournamentInviteNotification } from "@/components/TournamentInviteActions";
import { EventInviteActions, isEventInviteNotification } from "@/components/EventInviteActions";

type NotificationRow = {
  id: string;
  user_id: string;
  title: string;
  message: string;
  type: string;
  url?: string | null;
  read: boolean;
  created_at: string;
  data?: Record<string, any> | null;
  club_member_id?: string | null;
};

const iconMap: Record<string, typeof Bell> = {
  challenge: Swords,
  booking: Calendar,
  ladder: Trophy,
  match: CheckCircle,
  marketing: Bell,
  event: Calendar,
  general: Bell,
  league_availability: Trophy,
  tournament_invite: Trophy,
  tournament_partner_invite: Trophy,
  captain_fillup_reminder: Users,
};

const typeLabel: Record<string, string> = {
  challenge: "Challenge",
  booking: "Booking",
  ladder: "Ladder",
  match: "Match",
  marketing: "Club News",
  event: "Event",
  general: "Notification",
  league_availability: "League",
  tournament_invite: "Tournament",
  tournament_partner_invite: "Tournament",
  captain_fillup_reminder: "Captain",
};

function getActionLabel(notification: { type?: string | null; message?: string | null }): string {
  // An invitation's button opens the entry, so it says what it does instead of "View".
  if (isTournamentEntryNotification(notification)) return "Enter here";
  switch (notification.type) {
    case "challenge": return "View Challenge";
    case "booking": return "View Booking";
    case "match": return "View Match";
    case "event": return "View Event";
    case "ladder": return "View Ladder";
    default: return "View";
  }
}

/**
 * In the member design only a question may pop up, and Home asks this member's own invitations
 * and league weeks itself (MemberInvitePopup). Left for here: a partner request, and family members on the same login.
 * Everything else waits in the envelope.
 */
export function asksOutsideHome(n: NotificationRow, memberId?: string | null): boolean {
  if (!memberId) return false;
  if (n.type === "tournament_partner_invite") return true;
  if (n.type === "league_availability") return !!n.data?.week_start_date && !!n.data?.club_member_id && n.club_member_id !== memberId;
  const invitation = isTournamentInviteNotification(n) || isTournamentEntryNotification(n) || isEventInviteNotification(n);
  return invitation && !!n.club_member_id && n.club_member_id !== memberId;
}

/** The same for the database, so messages that wait in the envelope never crowd a question out of the 20 newest. */
export const questionsOutsideHome = (memberId: string) =>
  `type.eq.tournament_partner_invite,and(club_member_id.neq.${memberId},or(type.in.(tournament_invite,league_availability),data->>event_id.not.is.null,message.ilike.%enter here%))`;

export function NotificationActionModal() {
  const { user } = useAuth();
  const { activeMember, linkedMembers } = useMemberContext();
  const { club: contextClub, isLoading: clubLoading } = useClubContext();
  const { data: myClubData, isLoading: myClubLoading } = useMyClub();
  const memberPilot = isRiversideMemberPilot(contextClub || myClubData?.club);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [monthlyOpen, setMonthlyOpen] = useState(false);
  // Dealt with in this visit. Marking one read also reloads the list, so counting along in it would skip some.
  const [done, setDone] = useState<string[]>([]);
  const [dismissed, setDismissed] = useState(false);

  const linkedMemberIds = Array.from(
    new Set(linkedMembers.map((m) => m.id).filter(Boolean))
  );

  const questions = memberPilot && activeMember?.id ? questionsOutsideHome(activeMember.id) : null;

  // Fetch unread notifications across ALL linked members + legacy user-scoped rows
  const { data: unreadNotifications } = useQuery({
    queryKey: ["unread-notifications-modal", user?.id, linkedMemberIds.join(","), questions],
    queryFn: async () => {
      if (!user?.id) return [] as NotificationRow[];

      const unread = () => {
        const rows = supabase.from("notifications").select("*").eq("read", false)
          .or("data->>app_silent.is.null,data->>app_silent.eq.false");
        return questions ? rows.or(questions) : rows;
      };
      const [memberResult, legacyResult] = await Promise.all([
        linkedMemberIds.length > 0
          ? unread().in("club_member_id", linkedMemberIds).order("created_at", { ascending: false }).limit(20)
          : Promise.resolve({ data: [], error: null }),
        unread().eq("user_id", user.id).order("created_at", { ascending: false }).limit(20),
      ]);

      if (memberResult.error) throw memberResult.error;
      if (legacyResult.error) throw legacyResult.error;

      return [...(memberResult.data || []), ...(legacyResult.data || [])]
        .filter((n, i, all) => all.findIndex((x) => x.id === n.id) === i)
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        .slice(0, 20) as NotificationRow[];
    },
    enabled: !!user?.id,
    refetchOnWindowFocus: true,
  });

  // Opened again: look for new ones, and ask what was left for later.
  const opening = useAppOpening();
  useEffect(() => {
    if (!opening) return;
    setDismissed(false);
    queryClient.invalidateQueries({ queryKey: ["unread-notifications-modal"] });
  }, [opening, queryClient]);

  // Also show on first mount if there are unread notifications
  useEffect(() => {
    if (!dismissed && unreadNotifications && unreadNotifications.length > 0) {
      setOpen(true);
    }
  }, [unreadNotifications, dismissed]);

  const markRead = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("notifications").update({ read: true }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      queryClient.invalidateQueries({ queryKey: ["notifications-unread-count"] });
      queryClient.invalidateQueries({ queryKey: ["unread-notifications-modal"] });
    },
  });

  const respondAvailability = useMutation({
    mutationFn: async ({
      notificationId,
      memberId,
      weekStart,
      response,
    }: { notificationId: string; memberId: string; weekStart: string; response: "available" | "unavailable" }) => {
      const { error } = await supabase.rpc("respond_league_week_availability" as any, {
        _club_member_id: memberId,
        _week_start_date: weekStart,
        _response: response,
      });
      if (error) throw error;
      await supabase.from("notifications").update({ read: true }).eq("id", notificationId);
    },
    onSuccess: (_d, vars) => {
      toast.success(
        vars.response === "available"
          ? "Marked available — your captain will see you in the fill-up pool."
          : "Marked unavailable for the week.",
      );
      queryClient.invalidateQueries({ queryKey: ["unread-notifications-modal"] });
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      queryClient.invalidateQueries({ queryKey: ["league-week-unavailability"] });
      queryClient.invalidateQueries({ queryKey: ["lwa-status"] });
    },
    onError: (e: any) => toast.error(e?.message || "Could not save your response"),
  });

  const isPersistentInvite = useCallback(
    (notification: NotificationRow) =>
      isTournamentInviteNotification(notification) || isEventInviteNotification(notification),
    [],
  );

  // Persistent invites never get auto-marked-read on dismiss,
  // so they'd otherwise re-pop the modal forever. Only auto-show them while still fresh (<3 days).
  // Older ones remain accessible via the bell.
  const PERSISTENT_FRESH_MS = 3 * 24 * 60 * 60 * 1000;
  const notifications = (unreadNotifications || []).filter((n) => {
    if (n.type === "monthly_setup" || done.includes(n.id)) return false;
    if (clubLoading || myClubLoading) return false;
    if (memberPilot && !asksOutsideHome(n, activeMember?.id)) return false;
    if (!isPersistentInvite(n)) return true;
    const age = Date.now() - new Date(n.created_at).getTime();
    return age <= PERSISTENT_FRESH_MS;
  });
  
  const current = notifications[0] || null;
  const total = notifications.length;
  const isLast = total <= 1;

  const advanceOrClose = (id: string) => {
    setDone((ids) => [...ids, id]);
    if (!notifications.some((n) => n.id !== id)) {
      setOpen(false);
      setDismissed(true);
    }
  };

  const handleAction = useCallback(async () => {
    if (!current) return;
    // Explicit acknowledgement always clears the popup — including invites,
    // which stay available in the notification bell.
    try {
      await markRead.mutateAsync(current.id);
      const navigation = getNotificationNavigation(current);
      setOpen(false);
      setDismissed(true);
      navigate(navigation.targetUrl);
    } catch (error) {
      toast.error("Could not dismiss notification", {
        description: error instanceof Error ? error.message : "Please try again.",
      });
    }
  }, [current, markRead, navigate]);

  const handleDismiss = async (closeAll = false) => {
    if (!current) return;
    if (closeAll) {
      setOpen(false);
      setDismissed(true);
    }
    try {
      await markRead.mutateAsync(current.id);
      advanceOrClose(current.id);
    } catch (error) {
      toast.error("Could not dismiss notification", {
        description: error instanceof Error ? error.message : "Please try again.",
      });
    }
  };

  const handleDismissAll = useCallback(() => {
    // Mark all as read
    for (const n of notifications) {
      if (!n.read) markRead.mutate(n.id);
    }
    setOpen(false);
    setDismissed(true);
  }, [notifications, markRead]);


  if (!user) return null;

  const Icon = current ? (iconMap[current.type] || Bell) : Bell;

  return (
    <>
    <MonthlySetupReminder onOpenChange={setMonthlyOpen} />
    <Dialog
      open={total > 0 && open && !monthlyOpen}
      onOpenChange={(v) => {
        if (v) return;
        // The member design only shows questions here, and closing a question means "later". A message counts as read,
        // or it is back on the next visit. Both stay in the bell.
        if (memberPilot) { setOpen(false); setDismissed(true); } else void handleDismiss(true);
      }}
    >
      <DialogContent className={cn("max-w-sm p-0 overflow-hidden gap-0 max-h-[85vh] flex flex-col", memberPilot && "member-pilot member-pilot-notification")}>
        <DialogTitle className="sr-only">
          {total === 1 ? "New Notification" : `${total} New Notifications`}
        </DialogTitle>
        {/* Header */}
        <div className="member-pilot-notification-header px-4 pt-4 pb-3 border-b flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Bell className="w-4 h-4 text-primary shrink-0" />
            <p className="text-sm font-semibold font-heading truncate">
              {total === 1 ? "New Notification" : `${total} New Notifications`}
            </p>
          </div>
          <Badge variant="secondary" className="member-pilot-notification-count text-[10px] shrink-0">
            1 / {total}
          </Badge>
        </div>

        {/* Notification content */}
        {current && (
          <div className="member-pilot-notification-body p-4 space-y-3 overflow-y-auto flex-1 min-h-0">
            <div className="flex items-start gap-3">
              <div className={cn(
                "member-pilot-notification-icon w-10 h-10 rounded-full flex items-center justify-center shrink-0",
                "bg-primary/10 text-primary"
              )}>
                <Icon className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="member-pilot-notification-type text-[10px] px-1.5">
                    {typeLabel[current.type] || "Notification"}
                  </Badge>
                  <span className="text-[10px] text-muted-foreground">
                    {formatDistanceToNow(new Date(current.created_at), { addSuffix: true })}
                  </span>
                </div>
                <p className="member-pilot-notification-copy-title text-sm font-semibold mt-1.5">{current.title}</p>
                <p className="member-pilot-notification-message text-sm text-muted-foreground mt-1 leading-relaxed whitespace-pre-line break-words">
                  {messageWithoutEntryLink(messageWithoutActionLinks(current.message, notificationActions(current)))}
                </p>
              </div>
            </div>

            {/* Action buttons */}
            <div className="flex flex-col gap-2 pt-1">
              {notificationActions(current).map((a) => (
                <Button
                  key={a.kind + a.url}
                  className="w-full"
                  variant={a.kind === "pay" ? "default" : "outline"}
                  onClick={() => {
                    if (a.url.startsWith("/")) {
                      // Paying happens on the entry page; the notification stays readable in the bell.
                      markRead.mutate(current.id);
                      setOpen(false);
                      setDismissed(true);
                      navigate(a.url);
                    } else {
                      window.open(a.url, "_blank", "noopener,noreferrer");
                    }
                  }}
                >
                  <ExternalLink className="w-4 h-4 mr-2" />
                  {a.label}
                </Button>
              ))}
              {isTournamentInviteNotification(current) && (
                <TournamentInviteActions key={current.id} notification={current} compact onResolved={() => advanceOrClose(current.id)} />
              )}
              {!isTournamentInviteNotification(current) && isEventInviteNotification(current) && (
                <EventInviteActions key={current.id} notification={current} onResolved={() => advanceOrClose(current.id)} />
              )}
              {current.type === "league_availability" && current.data?.week_start_date && current.data?.club_member_id && (
                <div className="flex gap-2">
                  <Button
                    className="flex-1"
                    disabled={respondAvailability.isPending}
                    onClick={() => {
                      respondAvailability.mutate({
                        notificationId: current.id,
                        memberId: String(current.data!.club_member_id),
                        weekStart: String(current.data!.week_start_date),
                        response: "available",
                      }, { onSuccess: () => advanceOrClose(current.id) });
                    }}
                  >
                    <ThumbsUp className="w-4 h-4 mr-1.5" />
                    Available
                  </Button>
                  <Button
                    variant="outline"
                    className="flex-1"
                    disabled={respondAvailability.isPending}
                    onClick={() => {
                      respondAvailability.mutate({
                        notificationId: current.id,
                        memberId: String(current.data!.club_member_id),
                        weekStart: String(current.data!.week_start_date),
                        response: "unavailable",
                      }, { onSuccess: () => advanceOrClose(current.id) });
                    }}
                  >
                    <ThumbsDown className="w-4 h-4 mr-1.5" />
                    Not available
                  </Button>
                </div>
              )}
              {current.url && !current.url.startsWith("/notifications") && current.type !== "league_availability" && !isPersistentInvite(current) && (
                <Button className="w-full" onClick={handleAction}>
                  <ExternalLink className="w-4 h-4 mr-2" />
                  {current.data?.event_light_instance_id ? "Confirm who played" : getActionLabel(current)}
                </Button>
              )}
              {current.type === "marketing" && (
                <Button className="w-full" onClick={handleAction}>
                  <ExternalLink className="w-4 h-4 mr-2" />
                  Read More
                </Button>
              )}

              <div className="flex gap-2">
                <Button
                  variant="outline"
                  className="flex-1"
                  onClick={() => void handleDismiss()}
                  disabled={markRead.isPending}
                >
                  <Check className="w-4 h-4 mr-1.5" />
                  {isLast ? "Done" : "Next"}
                  {!isLast && <ChevronRight className="w-3.5 h-3.5 ml-1" />}
                </Button>

                {total > 1 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="member-pilot-notification-dismiss-all text-xs text-muted-foreground"
                    onClick={handleDismissAll}
                  >
                    Dismiss all
                  </Button>
                )}
              </div>
            </div>

            {/* Progress dots */}
            {total > 1 && (
              <div className="flex items-center justify-center gap-1.5 pt-1">
                {notifications.map((_, i) => (
                  <div
                    key={i}
                    className={cn(
                      "member-pilot-notification-dot w-1.5 h-1.5 rounded-full transition-all",
                      i === 0 ? "bg-primary w-3" : "bg-muted-foreground/20"
                    )}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
    </>
  );
}
