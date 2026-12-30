import { createPortal } from "react-dom";
import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { useMemberContext } from "@/contexts/MemberContext";
import { NotificationsDropdown } from "@/components/NotificationsDropdown";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ChevronLeft, LogOut, RefreshCw, User, CircleHelp, Settings as SettingsIcon } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { getBackFallback } from "@/lib/breadcrumbs";
import { useProfile } from "@/hooks/use-data";
import { useMyClub, useMyClubMember } from "@/hooks/use-club";
import { fromExt } from "@/lib/supabase-ext";
import { MemberAccountMenu } from "@/components/MemberAccountMenu";
import { isRiversideMemberPilot } from "@/lib/member-pilot";
import { ViewingAsRow } from "@/components/ViewingAsBanner";
import { MemberPilotTopBarSlot } from "@/components/MemberPilotTopNav";
import { NoConnectionRow } from "@/components/NoConnectionRow";
import { isMemberTab, useMemberFrame } from "@/lib/member-frame";
import { useIsMobile } from "@/hooks/use-mobile";
import { TenantSwitcher } from "@/components/TenantSwitcher";
import { ThemeToggle } from "@/components/ThemeToggle";

function isStandalonePWA(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return (
      window.matchMedia?.("(display-mode: standalone)").matches ||
      // iOS Safari
      (window.navigator as any).standalone === true
    );
  } catch {
    return false;
  }
}

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  showNotifications?: boolean;
  showChallengesInbox?: boolean;
  showProfile?: boolean;
  profileTo?: string;
  showBack?: boolean;
  backTo?: string;
  /** The page closes something of its own instead of going to the previous page. */
  onBack?: () => void;
  actionsOnly?: boolean;
  showHelp?: boolean;
  /** Optional extra control shown in the header's icon row (e.g. Edit dashboard). */
  actions?: ReactNode;
  /** With `oneRow`: the control at the end of the row, such as the door. */
  titleAction?: ReactNode;
  /**
   * The member design, on Home and Courts: one row and never a second one. On a phone it is this header; on a computer it is the end
   * of the top bar. Switching clubs, help and (on a phone) the theme are in the account menu.
   */
  oneRow?: "phone" | "top-bar";
}

export function PageHeader({
  title,
  subtitle,
  showNotifications = true,
  showChallengesInbox = true,
  showProfile = false,
  profileTo = "/profile",
  showBack,
  backTo,
  onBack,
  actionsOnly = false,
  showHelp = false,
  actions,
  titleAction,
  oneRow,
}: PageHeaderProps) {
  const { user, signOut } = useAuth();
  const memberPage = useMemberFrame() && !!user, isMobile = useIsMobile();
  const { activeMember } = useMemberContext();
  const { data: profile } = useProfile();
  const { data: myClubMember } = useMyClubMember();
  const navigate = useNavigate();
  const location = useLocation();
  const { data: clubData } = useMyClub();
  const clubLogo = clubData?.club?.logo_url;
  const pathname = location.pathname || "/";
  const isTopLevel = pathname === "/" || pathname === "/dashboard" || pathname === "/auth";
  const shouldShowBack = showBack ?? !isTopLevel;
  // Club admin screens sit deep in the app; always offer a one-click way home.
  const isClubAdminArea = pathname.startsWith("/club-admin") || pathname.startsWith("/club-champs");
  const fallbackTo = backTo || getBackFallback(pathname);
  // If the previous page was an external origin (e.g. Stitch / Yoco checkout),
  // browser-back would leave the app. Force the fallback in that case.
  let cameFromExternal = false;
  if (typeof window !== "undefined" && typeof document !== "undefined") {
    try {
      const ref = document.referrer;
      if (ref) {
        const refOrigin = new URL(ref).origin;
        if (refOrigin && refOrigin !== window.location.origin) cameFromExternal = true;
      }
    } catch { /* ignore */ }
  }
  const canGoBack =
    typeof window !== "undefined" && window.history.length > 1 && !cameFromExternal;

  const activeMemberId = activeMember?.id;
  const { data: switchedMember } = useQuery({
    queryKey: ["club-member-by-id", activeMemberId],
    queryFn: async () => {
      const { data, error } = await fromExt("club_members")
        .select("id, name, avatar_url")
        .eq("id", activeMemberId!)
        .maybeSingle();
      if (error) throw error;
      return data as { id: string; name: string | null; avatar_url: string | null } | null;
    },
    enabled: !!activeMemberId && activeMemberId !== myClubMember?.id,
  });

  const memberName = switchedMember?.name || myClubMember?.name || activeMember?.name || "";
  const avatarUrl = switchedMember?.avatar_url || myClubMember?.avatar_url || (profile as any)?.avatar_url || null;
  const playerName = memberName || (profile as any)?.name || "";
  const initials = playerName
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p: string) => p[0])
    .join("")
    .toUpperCase() || "??";

  const isSwitched = !!activeMemberId && !!myClubMember && activeMemberId !== myClubMember.id;
  // The member Home has one top row and nothing below it: notifications, then everything about you in one menu.
  const me = user && <div className="member-pilot-me">{showNotifications && <NotificationsDropdown />}
    <MemberAccountMenu
      name={playerName} gender={activeMember?.gender ?? null} memberNumber={activeMember?.club_member_number}
      // Switched to a family member: never your own picture or membership under their name.
      avatarUrl={isSwitched ? switchedMember?.avatar_url : avatarUrl} membership={isSwitched ? undefined : myClubMember?.fee_category?.name}
      club={clubData?.club} memberId={activeMember?.id ?? null} withTheme={oneRow ? oneRow === "phone" : isMobile}
      onProfile={() => navigate(profileTo, profileTo === "/profile" ? { state: { backgroundLocation: location } } : undefined)}
      onRefresh={isStandalonePWA() ? () => window.location.reload() : undefined} onSignOut={() => signOut()}
    />
  </div>;
  if (oneRow === "top-bar") return <><MemberPilotTopBarSlot>{me}{titleAction}</MemberPilotTopBarSlot><ViewingAsRow /></>;
  if (oneRow === "phone") return (
    <>
      <div className="member-pilot-bar">
        <div>
          {clubLogo && <img src={clubLogo} alt="" />}
          <h1>{title}</h1>
          {me}
          {titleAction}
        </div>
      </div>
      <ViewingAsRow />
    </>
  );
  // Every other member page: the same row, then the page's name on the same colour.
  if (memberPage) return (
    <>
      {isMobile ? (
        <>
          {createPortal(<div className="member-pilot-top-edge" aria-hidden />, document.body)}
          <div className="member-pilot-bar"><div>
            <Link to="/" className="member-pilot-bar-home">{clubLogo && <img src={clubLogo} alt="" />}<b>{clubData?.club?.name}</b></Link>
            {me}
          </div></div>
        </>
      ) : <MemberPilotTopBarSlot>{me}</MemberPilotTopBarSlot>}
      <ViewingAsRow />
      <div className="member-page-title"><div>
        {shouldShowBack && !isMemberTab(pathname) && (
          <button type="button" aria-label="Back" onClick={() => (onBack ? onBack() : canGoBack ? navigate(-1) : navigate(fallbackTo))}><ChevronLeft /></button>
        )}
        <div><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>
        {actions}
      </div></div>
      {/* Account says it itself, instead of an amount. */}
      {pathname !== "/my-account" && <NoConnectionRow />}
    </>
  );

  return (
    <div className="px-4 pt-[max(1rem,env(safe-area-inset-top,1rem))] pb-2">
      <div className={`flex items-center justify-between gap-3 ${showHelp ? "flex-wrap md:flex-nowrap" : ""}`}>
        {!actionsOnly && (
        <div className={`min-w-0 flex-1 flex items-start gap-2 ${showHelp ? "basis-full md:basis-auto" : ""}`}>
          {shouldShowBack ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-9 w-9 -ml-2 mt-0.5 shrink-0"
              onClick={() => (onBack ? onBack() : canGoBack ? navigate(-1) : navigate(fallbackTo))}
              aria-label="Back"
            >
              <ChevronLeft className="w-5 h-5" />
            </Button>
          ) : null}

          <div className="min-w-0 flex-1 flex items-center gap-2">
            {clubLogo && (
              <img src={clubLogo} alt="Club logo" className="w-12 h-12 md:w-10 md:h-10 object-contain rounded flex-shrink-0" />
            )}
            <div className="min-w-0 flex-1">
              <Breadcrumbs className="hidden md:flex mb-1" />
              <h1 className="text-xl font-bold font-heading tracking-tight truncate">{title}</h1>
              {subtitle && <p className="text-sm text-muted-foreground truncate">{subtitle}</p>}
            </div>
          </div>
        </div>
        )}

        {user && (
          <div className={`ml-auto flex items-center gap-1.5 shrink-0 ${showHelp ? "member-header-actions max-md:w-full" : ""}`}>
            {isClubAdminArea && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="hidden sm:inline-flex h-8 shrink-0"
                onClick={() => navigate("/dashboard")}
              >
                <ChevronLeft className="w-4 h-4 mr-1" />
                Back to Dashboard
              </Button>
            )}
            <TenantSwitcher />
            {showHelp && (
              <Button type="button" variant="ghost" size="icon" className="h-11 w-11 shrink-0 text-muted-foreground hover:text-foreground" aria-label="Help & Tutorials" title="Help & Tutorials" onClick={() => navigate("/help")}>
                <CircleHelp className="h-5 w-5" />
              </Button>
            )}
            {actions}
            <ThemeToggle />
            {isStandalonePWA() && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="hidden sm:inline-flex h-9 w-9 text-muted-foreground hover:text-foreground"
                onClick={() => window.location.reload()}
                aria-label="Refresh"
                title="Refresh"
              >
                <RefreshCw className="w-4.5 h-4.5" />
              </Button>
            )}
            {showNotifications && <NotificationsDropdown />}

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-ring flex items-center gap-1.5 shrink-0"
                  aria-label="Account menu"
                >
                  <PlayerAvatar initials={initials} gender={isRiversideMemberPilot(clubData?.club) ? activeMember?.gender ?? null : undefined} avatarUrl={avatarUrl} size="sm" />
                  <span className="hidden md:inline text-xs font-medium text-muted-foreground max-w-[120px] truncate">
                    {playerName}
                  </span>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48 z-[70] bg-popover">
                <DropdownMenuItem
                  onClick={() => {
                    if (profileTo === "/profile") {
                      navigate(profileTo, { state: { backgroundLocation: location } });
                      return;
                    }
                    navigate(profileTo);
                  }}
                >
                  <User className="w-4 h-4 mr-2" /> Profile
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => navigate("/settings")}>
                  <SettingsIcon className="w-4 h-4 mr-2" /> Settings
                </DropdownMenuItem>
                {isStandalonePWA() && (
                  <DropdownMenuItem onClick={() => window.location.reload()}>
                    <RefreshCw className="w-4 h-4 mr-2" /> Refresh
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onClick={() => signOut()}
                >
                  <LogOut className="w-4 h-4 mr-2" /> Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="hidden md:inline-flex h-9 w-9 text-muted-foreground hover:text-destructive"
              onClick={() => signOut()}
              aria-label="Log out"
            >
              <LogOut className="w-4.5 h-4.5" />
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
