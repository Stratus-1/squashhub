import { MemberNotifications } from "@/components/MemberNotifications";
import { MonthlySetupActions } from "@/components/MonthlySetupReminder";
import { useMemo, useState } from "react";
import type { ComponentProps } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { askFromMessage } from "@/hooks/use-member-invites";
import { useClubContext } from "@/contexts/ClubContext";
import { useMyClub } from "@/hooks/use-club";
import { useMemberContext } from "@/contexts/MemberContext";
import { useUnreadNotificationsCount } from "@/hooks/use-data";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { getNotificationNavigation, prioritizeMonthlySetupReminders } from "@/lib/notification-navigation";
import { isRiversideMemberPilot } from "@/lib/member-pilot";
import { isTournamentInviteNotification } from "@/components/TournamentInviteActions";
import { cn } from "@/lib/utils";
import { Bell, Calendar, CheckCircle, Loader2, Swords, Trophy, Trash2 } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { useNavigate } from "react-router-dom";

export type NotificationRow = {
  id: string;
  user_id: string;
  club_member_id?: string | null;
  title: string;
  message: string;
  type: string;
  url?: string | null;
  data?: Record<string, unknown> | null;
  read: boolean;
  created_at: string;
};

const iconMap: Record<string, typeof Bell> = {
  challenge: Swords,
  booking: Calendar,
  ladder: Trophy,
  match: CheckCircle,
  marketing: Bell,
  tournament_invite: Trophy,
  tournament_partner_invite: Trophy,
  event: Calendar,
  general: Bell,
};

export function NotificationsDropdown({
  triggerClassName,
  triggerVariant = "ghost",
}: {
  triggerClassName?: string;
  triggerVariant?: ComponentProps<typeof Button>["variant"];
}) {
  const { user } = useAuth();
  // The main address names no club: then it is the member's own.
  const { club: contextClub } = useClubContext();
  const { data: mine } = useMyClub();
  const club = contextClub || mine?.club;
  const { activeMember, linkedMembers } = useMemberContext();
  const { data: unreadCount } = useUnreadNotificationsCount();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();

  const canLoad = !!user?.id;
  const linkedMemberIds = useMemo(
    () => Array.from(new Set(linkedMembers.map((member) => member.id).filter(Boolean))),
    [linkedMembers]
  );

  const list = useQuery({
    queryKey: ["notifications", user?.id, activeMember?.id, linkedMemberIds.join(",")],
    queryFn: async () => {
      if (!user?.id) return [] as NotificationRow[];

      const [memberResult, legacyResult, monthlyResult] = await Promise.all([
        linkedMemberIds.length > 0
          ? supabase
              .from("notifications")
              .select("*")
              .in("club_member_id", linkedMemberIds)
              .or("data->>app_silent.is.null,data->>app_silent.eq.false")
              .order("created_at", { ascending: false })
              .limit(15)
          : Promise.resolve({ data: [], error: null }),
        supabase
          .from("notifications")
          .select("*")
          .eq("user_id", user.id)
          .or("data->>app_silent.is.null,data->>app_silent.eq.false")
          .order("created_at", { ascending: false })
          .limit(15),
        supabase.from("notifications").select("*").eq("user_id", user.id)
          .eq("type", "monthly_setup")
          .or("data->>app_silent.is.null,data->>app_silent.eq.false")
          .order("created_at", { ascending: false }).limit(50),
      ]);

      if (memberResult.error) throw memberResult.error;
      if (legacyResult.error) throw legacyResult.error;
      if (monthlyResult.error) throw monthlyResult.error;

      return prioritizeMonthlySetupReminders([...(memberResult.data || []), ...(legacyResult.data || []), ...(monthlyResult.data || [])]
        .filter((notification, index, all) => all.findIndex((item) => item.id === notification.id) === index)
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
         , 15) as NotificationRow[];
    },
    enabled: canLoad && open,
  });
  const { data: notifications, isLoading } = list;

  const markRead = useMutation({
    mutationFn: async (id: string) => {
      await supabase.from("notifications").update({ read: true }).eq("id", id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      queryClient.invalidateQueries({ queryKey: ["notifications-unread-count"] });
    },
  });

  const markAllRead = useMutation({
    mutationFn: async () => {
      if (!user?.id) return;

      const updates = [
        supabase
          .from("notifications")
          .update({ read: true })
          .eq("user_id", user.id)
          .eq("read", false),
      ];

      if (linkedMemberIds.length > 0) {
        updates.push(
          supabase
            .from("notifications")
            .update({ read: true })
            .in("club_member_id", linkedMemberIds)
            .eq("read", false)
        );
      }


      await Promise.all(updates);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      queryClient.invalidateQueries({ queryKey: ["notifications-unread-count"] });
    },
  });

  const removeNotification = useMutation({
    mutationFn: async (id: string) => {
      await supabase.from("notifications").delete().eq("id", id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      queryClient.invalidateQueries({ queryKey: ["notifications-unread-count"] });
      queryClient.invalidateQueries({ queryKey: ["unread-notifications-modal"] });
    },
  });

  const hasUnread = useMemo(() => (unreadCount ?? 0) > 0, [unreadCount]);

  const openMessage = (notif: NotificationRow) => {
    if (!notif.read && !isTournamentInviteNotification(notif)) markRead.mutate(notif.id);
    askFromMessage(notif);
    navigate(getNotificationNavigation(notif).targetUrl);
  };

  if (!user) return null;

  const trigger = (dot: boolean) => (
    <Button
      variant={triggerVariant}
      size="icon"
      className={cn(
        "relative h-9 w-9 rounded-full bg-background/80 backdrop-blur-sm border border-border text-foreground shadow-sm hover:bg-background",
        triggerClassName
      )}
      aria-label="Open notifications"
    >
      <Bell className="w-5 h-5" />
      {dot && <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-accent" />}
    </Button>
  );
  if (isRiversideMemberPilot(club)) return (
    <MemberNotifications
      trigger={trigger} open={open} setOpen={setOpen} memberId={activeMember?.id} list={list} unread={unreadCount ?? 0}
      onMessage={openMessage} onRemove={(id) => removeNotification.mutate(id)} onReadAll={markAllRead.isPending ? undefined : () => markAllRead.mutate()}
    />
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        {trigger(hasUnread)}
      </PopoverTrigger>

      <PopoverContent
        align="end"
        sideOffset={8}
        className="w-[92vw] max-w-sm p-0 overflow-hidden"
      >
        <div className="p-3 border-b flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-sm font-semibold">Notifications</p>
            <p className="text-[11px] text-muted-foreground">
              {hasUnread ? `${unreadCount} unread` : "All caught up"}
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="h-8 text-xs"
            disabled={!hasUnread || markAllRead.isPending}
            onClick={() => markAllRead.mutate()}
          >
            {markAllRead.isPending ? "Marking..." : "Mark all read"}
          </Button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto">
          {isLoading ? (
            <div className="flex items-center justify-center py-10">
              <Loader2 className="w-5 h-5 animate-spin text-primary" />
            </div>
          ) : notifications && notifications.length > 0 ? (
            <div className="divide-y divide-border">
              {notifications.map((notif) => {
                const Icon = iconMap[notif.type] || Bell;
                return (
                  <div
                    key={notif.id}
                    role="button"
                    tabIndex={0}
                    className={cn(
                      "w-full text-left px-3 py-3 flex items-start gap-3 hover:bg-muted/40 transition-colors cursor-pointer",
                      !notif.read && "bg-primary/5"
                    )}
                    onClick={() => {
                      setOpen(false);
                      openMessage(notif);
                    }}
                  >
                    <div
                      className={cn(
                        "w-8 h-8 rounded-full flex items-center justify-center shrink-0",
                        !notif.read ? "bg-primary/15 text-primary" : "bg-secondary text-muted-foreground"
                      )}
                    >
                      <Icon className="w-4 h-4" />
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-semibold truncate">{notif.title}</p>
                        <span className="text-[10px] text-muted-foreground shrink-0">
                          {formatDistanceToNow(new Date(notif.created_at), { addSuffix: true })}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">
                        {notif.message}
                      </p>
                      {notif.type === "monthly_setup" && typeof notif.data?.mandate_id === "string" && !notif.data?.monthly_setup_resolved && (
                        <div className="mt-2"><MonthlySetupActions reminder={{ id: notif.id, mandate_id: notif.data.mandate_id }} onDone={() => setOpen(false)} /></div>
                      )}
                      {Array.isArray((notif as any).data?.actions) && (notif as any).data.actions.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {((notif as any).data.actions as Array<{ kind: string; label: string; url: string }>).map((a) => (
                            <Button key={a.kind + a.url} size="sm" variant={a.kind === "pay" ? "default" : "outline"} className="h-7 text-xs"
                              onClick={(e) => {
                                e.stopPropagation();
                                setOpen(false);
                                if (a.url.startsWith("/")) navigate(a.url); else window.open(a.url, "_blank", "noopener,noreferrer");
                              }}>
                              {a.label}
                            </Button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0 mt-0.5">
                      {!notif.read && (
                        <Badge variant="secondary" className="text-[10px] bg-primary/15 text-primary">
                          New
                        </Badge>
                      )}
                      <button
                        type="button"
                        className="p-1 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                        title="Remove notification"
                        onClick={(e) => {
                          e.stopPropagation();
                          removeNotification.mutate(notif.id);
                        }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}

            </div>
          ) : (
            <div className="text-center py-12 text-sm text-muted-foreground">
              <Bell className="w-8 h-8 mx-auto mb-2 opacity-30" />
              No notifications yet
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
