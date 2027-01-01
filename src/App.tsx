import { lazy, Suspense, useEffect, useState } from "react";
import { CapabilityRoute } from "@/components/CapabilityRoute";
import { Toaster } from "@/components/ui/toaster";
import { Messages } from "@/components/Messages";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider, MutationCache } from "@tanstack/react-query";
import { toast } from "sonner";
import { friendlyError } from "@/lib/friendly-error";
import { readThemeChoice, shouldUseDarkTheme, subscribeTheme } from "@/lib/theme-preference";
import { BrowserRouter, Routes, Route, Navigate, useLocation, useSearchParams } from "react-router-dom";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { ClubProvider, useClubContext } from "@/contexts/ClubContext";
import { MemberProvider } from "@/contexts/MemberContext";
import { SuspendedMemberGate } from "@/components/SuspendedMemberGate";
import { MemberBirthDateGate } from "@/components/MemberBirthDateGate";
import { MemberLeagueInterestGate } from "@/components/MemberLeagueInterestGate";
import { BottomNav } from "@/components/BottomNav";
import { DesktopShell } from "@/components/DesktopShell";
// MenuEditAnnouncement removed: blocking popups are banned (mem://style/interstitial-elements).
import { useIsMobile } from "@/hooks/use-mobile";
import { usePagePosition } from "@/hooks/use-page-position";
import { PushNotificationPrompt } from "@/components/PushNotificationPrompt";
import { InstallPrompt } from "@/components/InstallPrompt";
import { UpdatePrompt } from "@/components/UpdatePrompt";
import { NotificationListener } from "@/components/NotificationListener";
import { NotificationActionModal } from "@/components/NotificationActionModal";
import { CommitteeFeatureNotice } from "@/components/CommitteeFeatureNotice";
import { NativePushListener } from "@/components/NativePushListener";
import { NotificationDeepLinkHandler } from "@/components/NotificationDeepLinkHandler";
import { DelegationRequestDialog } from "@/components/DelegationRequestDialog";
import { GoogleIdentityCheck } from "@/components/GoogleIdentityCheck";
import { RealtimeSync } from "@/components/RealtimeSync";
import { OutboxSync } from "@/components/OutboxSync";
import { OfflineBanner } from "@/components/OfflineBanner";
import { FeedbackFab } from "@/components/FeedbackFab";
import { LiveSessionBanner } from "@/components/LiveSessionBanner";
import { BookingArrivalBanner } from "@/components/BookingArrivalBanner";
import { ViewingAsBanner } from "@/components/ViewingAsBanner";

import { ClubBrandedBackground } from "@/components/ClubBrandedBackground";
const Home = lazy(() => import("./pages/Home"));
const Clubs = lazy(() => import("./pages/Clubs"));
const FindClub = lazy(() => import("./pages/FindClub"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Bookings = lazy(() => import("./pages/Bookings"));
const Ladder = lazy(() => import("./pages/Ladder"));
const Challenges = lazy(() => import("./pages/Challenges"));
const Profile = lazy(() => import("./pages/Profile"));
const MemberMore = lazy(() => import("./pages/MemberMore"));
const Notifications = lazy(() => import("./pages/Notifications"));
const Updates = lazy(() => import("./pages/Updates"));
const Events = lazy(() => import("./pages/Events"));
const Tournaments = lazy(() => import("./pages/Tournaments"));
const EventDetail = lazy(() => import("./pages/EventDetail"));
const EventInvite = lazy(() => import("./pages/EventInvite"));
const EventPay = lazy(() => import("./pages/EventPay"));
const Auth = lazy(() => import("./pages/Auth"));
const AuthCallback = lazy(() => import("./pages/AuthCallback"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const ActivateAccount = lazy(() => import("./pages/ActivateAccount"));
const JuniorBirthDate = lazy(() => import("./pages/JuniorBirthDate"));
const SetPassword = lazy(() => import("./pages/SetPassword"));
const OAuthConsent = lazy(() => import("./pages/OAuthConsent"));
const PayReturn = lazy(() => import("./pages/PayReturn"));
const ScanPay = lazy(() => import("./pages/ScanPay"));
const AgmVote = lazy(() => import("./pages/AgmVote"));
const AgmInvite = lazy(() => import("./pages/AgmInvite"));
const FamilyRequestReview = lazy(() => import("./pages/FamilyRequestReview"));
const ClubDocument = lazy(() => import("./pages/ClubDocument"));
const ClubDocuments = lazy(() => import("./pages/ClubDocuments"));
const AgmNominate = lazy(() => import("./pages/AgmNominate"));
const MatchDay = lazy(() => import("./pages/MatchDayShell"));
const BarCounter = lazy(() => import("./pages/BarCounter"));
const BarPaymentSuccess = lazy(() => import("./pages/BarPaymentSuccess"));
const StitchPaymentBridge = lazy(() => import("./pages/StitchPaymentBridge"));
const StravaCallback = lazy(() => import("./pages/StravaCallback"));
const MatchTracker = lazy(() => import("./pages/MatchTracker"));
const MatchMarker = lazy(() => import("./pages/MatchMarker"));
const BellsMarker = lazy(() => import("./pages/BellsMarker"));
const MarkerTv = lazy(() => import("./pages/MarkerTv"));
const CourtsDisplay = lazy(() => import("./pages/CourtsDisplay"));
const CourtQrBooking = lazy(() => import("./pages/CourtQrBooking"));
const CourtsShortLink = lazy(() => import("./pages/CourtsShortLink"));
const TournamentMatchLive = lazy(() => import("./pages/TournamentMatchLive"));
const AddMatchResult = lazy(() => import("./pages/AddMatchResult"));
const PlayerProfile = lazy(() => import("./pages/PlayerProfile"));
const RegisterClub = lazy(() => import("./pages/RegisterClub"));
const RegisterInternationalClub = lazy(() => import("./pages/RegisterInternationalClub"));
const LeagueSignup = lazy(() => import("./pages/LeagueSignup"));
const ClubAdmin = lazy(() => import("./pages/ClubAdmin"));
const ClubChampsView = lazy(() => import("./pages/ClubChampsView"));
const BetaTournamentOperate = lazy(() => import("./pages/BetaTournamentOperate"));
const ClubLanding = lazy(() => import("./pages/ClubLanding"));
const ClubAuth = lazy(() => import("./pages/ClubAuth"));
const BookingResponse = lazy(() => import("./pages/BookingResponse"));
const ShareLights = lazy(() => import("./pages/ShareLights"));
const TournamentInvite = lazy(() => import("./pages/TournamentInvite"));
const TournamentGroupAction = lazy(() => import("./pages/TournamentGroupAction"));
const TournamentJoin = lazy(() => import("./pages/TournamentJoin"));
const JuniorJoin = lazy(() => import("./pages/JuniorJoin"));
const JuniorConsent = lazy(() => import("./pages/JuniorConsent"));
const JuniorFamilyInvite = lazy(() => import("./pages/JuniorFamilyInvite"));

const MobileBillingBridge = lazy(() => import("./pages/MobileBillingBridge"));
const MobileCheckout = lazy(() => import("./pages/MobileCheckout"));
const Achievements = lazy(() => import("./pages/Achievements"));
const Feed = lazy(() => import("./pages/Feed"));
const Availability = lazy(() => import("./pages/Availability"));
const Analytics = lazy(() => import("./pages/Analytics"));
const Seasons = lazy(() => import("./pages/Seasons"));
const AdminEventEditor = lazy(() => import("./pages/AdminEventEditor"));
const Support = lazy(() => import("./pages/Support"));
const Help = lazy(() => import("./pages/Help"));
const SuperAdminHelpVideos = lazy(() => import("./pages/admin/SuperAdminHelpVideos"));
const LeagueGames = lazy(() => import("./pages/LeagueGames"));
const LeagueGameDetail = lazy(() => import("./pages/LeagueGameDetail"));
const AdminSupport = lazy(() => import("./pages/AdminSupport"));
const ApprovalLink = lazy(() => import("./pages/ApprovalLink"));
const CsirApplicationForms = lazy(() => import("./pages/CsirApplicationForms"));
const SuperAdminLayout = lazy(() =>
  import("./components/admin/SuperAdminLayout").then((m) => ({ default: m.SuperAdminLayout })),
);
const SuperAdminDashboard = lazy(() => import("./pages/admin/SuperAdminDashboard"));
const SuperAdminClubs = lazy(() => import("./pages/admin/SuperAdminClubs"));
const SuperAdminAdoption = lazy(() => import("./pages/admin/SuperAdminAdoption"));
const SuperAdminFederation = lazy(() => import("./pages/admin/SuperAdminFederation"));
const SuperAdminTournaments = lazy(() => import("./pages/admin/SuperAdminTournaments"));
const TournamentViewerDemo = lazy(() => import("./pages/admin/TournamentViewerDemo"));
const PositionalSwissPilot = lazy(() => import("./pages/admin/PositionalSwissPilot"));
const SuperAdminTournamentPreview = lazy(() => import("./pages/admin/SuperAdminTournamentPreview"));
const SmartTournamentBuilder = lazy(() => import("./pages/admin/SmartTournamentBuilder"));
const SuperAdminRankings = lazy(() => import("./pages/admin/SuperAdminRankings"));
const SuperAdminUsers = lazy(() => import("./pages/admin/SuperAdminUsers"));
const SuperAdminSubscriptions = lazy(() => import("./pages/admin/SuperAdminSubscriptions"));
const SuperAdminSettings = lazy(() => import("./pages/admin/SuperAdminSettings"));
const SuperAdminLeagues = lazy(() => import("./pages/admin/SuperAdminLeagues"));
const SuperAdminOutreach = lazy(() => import("./pages/admin/SuperAdminOutreach"));
const SuperAdminPlatformUpdates = lazy(() => import("./pages/admin/SuperAdminPlatformUpdates"));
const SuperAdminOutreachCampaigns = lazy(() => import("./pages/admin/SuperAdminOutreachCampaigns"));
const SuperAdminOutreachCampaignEditor = lazy(() => import("./pages/admin/SuperAdminOutreachCampaignEditor"));
const MyAccount = lazy(() => import("./pages/MyAccount"));
const HonestyBar = lazy(() => import("./pages/HonestyBar"));
const ShopOrder = lazy(() => import("./pages/ShopOrder"));
const Settings = lazy(() => import("./pages/Settings"));
const NotFound = lazy(() => import("./pages/NotFound"));
import { useMyRoles } from "@/hooks/use-data";
import { useMyClub, useMyClubMember, useIsSuperAdmin, useSuperAdminStatus } from "@/hooks/use-club";
import { isRiversideMemberPilot } from "@/lib/member-pilot";
import { useIsAssociationAdmin } from "@/hooks/use-association-admin";
import { NoClubAccess } from "@/components/NoClubAccess";
import { fromExt } from "@/lib/supabase-ext";
import { productionRootHost, isSafeSubdomain, buildHandoffUrl } from "@/lib/session-handoff";
import { supabase as sbClient } from "@/integrations/supabase/client";
import Terms from "./pages/Terms";
import Privacy from "./pages/Privacy";
import PayInvoice from "./pages/PayInvoice";
import SetupRecurring from "./pages/SetupRecurring";

import Sla from "./pages/Sla";
import LightsIntegration from "./pages/LightsIntegration";
import { SiteFooter } from "@/components/SiteFooter";
import { StartupSpinner } from "@/components/StartupSpinner";
import { SuperAdminMenu } from "@/components/SuperAdminMenu";

const queryClient = new QueryClient({
  mutationCache: new MutationCache({
    onError: (error: any) => {
      const fe = friendlyError(error);
      // Only auto-toast permission errors globally; let individual mutations
      // continue to handle their own non-permission errors as before.
      if (fe.isPermission) {
        toast.error(fe.title, {
          description: fe.description,
          action: {
            label: "Open Support",
            onClick: () => {
              if (typeof window !== "undefined") window.location.href = "/support";
            },
          },
        });
      }
    },
  }),
});

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const { subdomain: clubSubdomain, unreachable } = useClubContext();
  const location = useLocation();
  if (loading) {
    return (
      <StartupSpinner />
    );
  }
  if (!user) {
    // Always keep the page the person was trying to open (e.g. an email's
    // "Go to Tournament" link) so sign-in returns them there — on club
    // subdomains too, where /auth renders the club sign-in page.
    const redirectTo = `${location.pathname}${location.search || ""}`;
    if (clubSubdomain && (redirectTo === "/" || redirectTo === "")) {
      return <Navigate to="/" replace />;
    }
    return <Navigate to={`/auth?redirectTo=${encodeURIComponent(redirectTo)}`} replace />;
  }
  if (unreachable) return <StartupSpinner slowAfterMs={0} />;
  return <MemberBirthDateGate><MemberLeagueInterestGate>{children}</MemberLeagueInterestGate></MemberBirthDateGate>;
}

function AuthGate() {
  const { user, signOut } = useAuth();
  const { subdomain: clubSubdomain } = useClubContext();
  const { data: roles, isLoading: rolesLoading } = useMyRoles();
  const { data: clubData, isLoading: clubDataLoading } = useMyClub();
  const [params] = useSearchParams();
  const redirectTo = (params.get("redirectTo") || "").trim();
  const hardLogout = params.get("hardLogout") === "1" || params.get("logout") === "1";
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    let active = true;
    if (!hardLogout || !user) return;

    setLoggingOut(true);
    signOut().finally(() => {
      if (active) setLoggingOut(false);
    });

    return () => {
      active = false;
    };
  }, [hardLogout, user, signOut]);

  if (hardLogout && (user || loggingOut)) {
    return <StartupSpinner />;
  }

  if (!user) {
    if (clubSubdomain) return <ClubAuth />;
    return <Auth />;
  }

  if (rolesLoading || (clubSubdomain && clubDataLoading)) {
    return <StartupSpinner />;
  }

  const isPlatformAdmin = !clubSubdomain && (roles || []).includes("admin");
  const isClubAdmin = clubData?.membership?.role === "admin";
  const defaultRedirect = clubSubdomain
    ? (isClubAdmin ? "/club-admin" : "/")
    : (isPlatformAdmin ? "/admin" : "/");

  const safeRedirect =
    redirectTo.startsWith("/") && !redirectTo.startsWith("//")
      ? (redirectTo === "/dashboard" ? defaultRedirect : redirectTo)
      : defaultRedirect;
  return <Navigate to={safeRedirect} replace />;
}

function AdminRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const { data: roles, isLoading } = useMyRoles();
  const { subdomain } = useClubContext();

  if (loading || isLoading) {
    return (
      <StartupSpinner />
    );
  }

  if (!user) return <Navigate to="/auth" replace />;

  const allowed = (roles || []).includes("admin") || (roles || []).includes("moderator");
  if (!allowed) return <Navigate to="/" replace />;

  // Super-admin panel is global — must be accessed on the root host (no club subdomain).
  // If the user is on a club subdomain, redirect them to the root host's /admin.
  if (subdomain && typeof window !== "undefined") {
      const { protocol, hostname, port, pathname, search } = window.location;
    const portSuffix = port ? `:${port}` : "";
    const KNOWN_ROOTS = ["squashhub.co.za", "squashhub.app"];
    let root: string | null = null;
    for (const r of KNOWN_ROOTS) {
      if (hostname === r || hostname.endsWith(`.${r}`)) { root = r; break; }
    }
    if (root) {
      const adminPath = pathname.startsWith("/admin") ? pathname : "/admin";
      window.location.href = `${protocol}//${root}${portSuffix}${adminPath}${search}`;
      return null;
    }
    // Lovable preview / localhost: clear remembered preview tenant so the
    // super-admin panel renders without a club context, then continue.
    try {
      window.sessionStorage.removeItem("active_preview_tenant_subdomain");
    } catch {
      // ignore
    }
    // If the URL still carries ?club=, strip it once and reload cleanly.
    const url = new URL(window.location.href);
    if (url.searchParams.has("club")) {
      url.searchParams.delete("club");
      window.location.replace(url.toString());
      return null;
    }
    // No ?club= and we just cleared storage — render the panel.
    return <>{children}</>;
  }

  return <>{children}</>;
}

function MobileOnlyBottomNav() {
  const isMobile = useIsMobile();
  if (!isMobile) return null;
  return <BottomNav />;
}

/**
 * On a club subdomain, block Dashboard rendering for users who have no
 * `club_members` row (member OR visitor) at this club. Prevents the
 * Dashboard ↔ /auth redirect flicker for users from another club.
 */
function SubdomainMembershipGate({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { subdomain, club, unreachable } = useClubContext();
  const { data: myClubMember, isLoading } = useMyClubMember();
  const isSuperAdmin = useIsSuperAdmin();
  const isAssociationAdmin = useIsAssociationAdmin(club?.id);
  const [hasMembershipElsewhere, setHasMembershipElsewhere] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!user?.id || !subdomain || !club?.id || myClubMember || isSuperAdmin || isAssociationAdmin) {
      setHasMembershipElsewhere(null);
      return;
    }

    setHasMembershipElsewhere(null);
    fromExt("club_members")
      .select("id, club_id")
      .eq("user_id", user.id)
      .neq("club_id", club.id)
      .limit(1)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          console.warn("[SubdomainMembershipGate] membership check failed", error);
          setHasMembershipElsewhere(false);
          return;
        }
        setHasMembershipElsewhere(!!data);
      });

    return () => {
      cancelled = true;
    };
  }, [user?.id, subdomain, club?.id, myClubMember, isSuperAdmin, isAssociationAdmin]);

  if (user && unreachable) return <StartupSpinner slowAfterMs={0} />;
  // Only gate on club subdomains, once the club context and user are known.
  if (!user || !subdomain || !club?.id) return <>{children}</>;
  // Platform super-admins and association admins can access association tenants
  // without needing a local club_members row.
  if (isSuperAdmin || isAssociationAdmin) return <>{children}</>;
  if (isLoading) {
    return (
      <StartupSpinner />
    );
  }
  if (!myClubMember) {
    if (hasMembershipElsewhere === null) {
      return (
        <StartupSpinner />
      );
    }

    // First-time member signups have an auth/profile record but no club member
    // row yet. Let Dashboard open the member onboarding wizard, which creates
    // the club_members row. Users who already belong elsewhere remain visitor-only.
    if (!hasMembershipElsewhere) return <>{children}</>;
    return <NoClubAccess />;
  }
  return <>{children}</>;
}

/**
 * On the root host, a signed-in user with no club_members row anywhere has
 * nothing to show. Send them to the club picker instead of a dead-end dashboard.
 */
function RootClubGate({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { subdomain } = useClubContext();
  const { isSuperAdmin, isLoading: superLoading } = useSuperAdminStatus();
  const [needsClub, setNeedsClub] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    // Wait until platform-admin status is known — never redirect admins early.
    if (superLoading) { setNeedsClub(null); return; }
    if (!user?.id || subdomain || isSuperAdmin) {
      setNeedsClub(false);
      return;
    }
    const root = typeof window !== "undefined" ? productionRootHost(window.location.hostname) : null;
    fromExt("club_members")
      .select("id, status, role, joined_at, clubs(subdomain)")
      .eq("user_id", user.id)
      .order("joined_at", { ascending: true })
      .then(async ({ data: rows, error }) => {
        if (cancelled) return;
        const list = (rows as any[]) || [];
        // Main SquashHub page: send the member straight to their own club.
        if (root && !error) {
          const home = list.find((r) => r.status === "active" && r.role !== "visitor" && isSafeSubdomain(r.clubs?.subdomain))
            || list.find((r) => isSafeSubdomain(r.clubs?.subdomain));
          if (home) {
            const { data: s } = await sbClient.auth.getSession();
            if (cancelled) return;
            if (s.session) {
              window.location.replace(buildHandoffUrl(window.location.protocol, root, home.clubs.subdomain, s.session.access_token, s.session.refresh_token));
              return;
            }
          }
        }
        if (error || list.length) { setNeedsClub(false); return; }
        // Unclaimed member row matching the login email still counts as a club.
        const email = user.email?.trim();
        if (email) {
          const { data: byEmail } = await fromExt("club_members").select("id").ilike("email", email).limit(1).maybeSingle();
          if (cancelled) return;
          if (byEmail) { setNeedsClub(false); return; }
        }
        setNeedsClub(true);
      });
    return () => { cancelled = true; };
  }, [user?.id, user?.email, subdomain, isSuperAdmin, superLoading]);

  if (needsClub === null) {
    return (
      <StartupSpinner />
    );
  }
  if (needsClub) return <Navigate to="/find-club" replace />;
  return <>{children}</>;
}

function AppRoutes() {
  const { user, loading } = useAuth();
  const { subdomain: clubSubdomain, club: clubFromHost, isLoading: clubLoading, unreachable: clubUnreachable } = useClubContext();
  const { data: myClub, isLoading: myClubLoading } = useMyClub();
  // The member design has the choice in the account menu, so it needs no hint.
  const themeHintNeeded = !clubLoading && !myClubLoading && !isRiversideMemberPilot(clubFromHost || myClub?.club);
  const location = useLocation();
  const backgroundLocation = (location.state as any)?.backgroundLocation as typeof location | undefined;
  const routeLocation = backgroundLocation || location;
  usePagePosition(routeLocation);
  const isAdminRoute = (routeLocation.pathname || "/").startsWith("/admin");
  // The public court board is a full-screen club display, even when the person
  // opening it also has a member login. Keep member navigation and prompts off it.
  const isTvRoute = (routeLocation.pathname || "/").startsWith("/tv") || /^(\/courts-display\/[^/]+|\/courts|\/c\/[^/]+\/courts)$/.test(routeLocation.pathname || "/");
  const isMobileCheckout = routeLocation.pathname === "/mobile-checkout";

  // Marketing / public-facing routes keep the dark navy+amber brand theme;
  // a person who is logged in reads the legal pages in their own theme.
  // Everywhere else the app follows the person's own switch, and falls back to
  // the light or dark setting saved on their phone or computer.
  useEffect(() => {
    const p = routeLocation.pathname || "/";
    const isMarketingRoute =
      (!user && ["/", "/terms", "/privacy", "/sla"].includes(p)) ||
      p === "/auth" ||
      p === "/auth/callback" ||
      p === "/reset-password" ||
      p === "/league" ||
      p === "/clubs" ||

      p === "/lights" ||
      p.startsWith("/c/") ||
      p.startsWith("/tv") ||
      // Match Day screens reached via QR codes: a fresh scanner has no saved
      // theme preference, so force dark to match the venue screens.
      p.startsWith("/md") ||
      p.startsWith("/csir-application");

    const apply = () => {
      const root = document.documentElement;
      if (isMarketingRoute) {
        root.classList.add("dark");
      } else {
        root.classList.toggle("dark", shouldUseDarkTheme(localStorage));
      }
    };
    apply();
    // Re-apply when the person switches, or when the device changes its own setting.
    return subscribeTheme(apply);
  }, [routeLocation.pathname, user]);

  // One-time hint after login letting users know they can switch the app themselves.
  useEffect(() => {
    if (!user || !themeHintNeeded) return;
    const hintShown = localStorage.getItem("theme-hint-shown");
    if (hintShown || readThemeChoice(localStorage) !== null) return;
    const t = setTimeout(() => {
      import("sonner").then(({ toast }) => {
        toast("Light or dark is your choice", {
          description: "On a phone the app follows your phone's own setting. Tap the sun/moon icon any time and your choice is kept.",
          duration: 6000,
        });
      });
      localStorage.setItem("theme-hint-shown", "1");
    }, 1200);
    return () => clearTimeout(t);
  }, [user, themeHintNeeded]);


  if (loading || clubLoading) {
    return (
      <StartupSpinner />
    );
  }

  // If on a club subdomain (e.g. wsc.squashhub.co.za), show club landing for unauthenticated users
  // Authenticated users see the normal dashboard routes
  const isClubSubdomain = !!clubSubdomain;

  const associationSettingsRedirect = (() => {
    const params = new URLSearchParams(location.search);
    params.set("tab", "settings");
    const query = params.toString();
    return query ? `/?${query}` : "/?tab=settings";
  })();

  const showFooter = (() => {
    const p = routeLocation.pathname || "/";
    if (p === "/booking-response" || p.startsWith("/share-lights/")) return false;
    if (p.startsWith("/match-tracker/")) return false;
    if (p.startsWith("/courts-display/")) return false;
    if (isMobileCheckout) return false;
    if (isTvRoute) return false;
    if (isAdminRoute) return false;
    return true;
  })();

  // Desktop sidebar shell only for authenticated, non-admin, non-TV routes
  const shellEnabled = !!user && !isAdminRoute && !isTvRoute && !isMobileCheckout;
  const routeFallback = (
    <StartupSpinner />
  );

  return (
    <div className="min-h-screen min-h-[100dvh] w-full bg-background relative overflow-x-hidden">
      {user && !isAdminRoute && !isMobileCheckout && <ClubBrandedBackground />}
      {/* No blocking announcements: mem://style/interstitial-elements */}
      <DesktopShell enabled={shellEnabled}>
        <Suspense fallback={routeFallback}>
          <SuspendedMemberGate pathname={routeLocation.pathname} signedIn={!!user}>
          <Routes location={routeLocation}>
        <Route path="/" element={
          isClubSubdomain && !user
            ? clubUnreachable ? <StartupSpinner slowAfterMs={0} /> : <ClubLanding hostClub={clubFromHost} hostSubdomain={clubSubdomain} />
            : user
              ? <RootClubGate><SubdomainMembershipGate><MemberBirthDateGate><MemberLeagueInterestGate><Dashboard /></MemberLeagueInterestGate></MemberBirthDateGate></SubdomainMembershipGate></RootClubGate>
              : <Home />
        } />
        <Route path="/find-club" element={<FindClub />} />
        <Route path="/welcome" element={<Home />} />
        <Route path="/home" element={<Navigate to="/" replace />} />
        <Route path="/clubs" element={<Clubs />} />

        <Route path="/dashboard" element={<Navigate to="/" replace />} />
        <Route path="/events" element={<CapabilityRoute capability="events"><Events /></CapabilityRoute>} />
        <Route path="/events/:id" element={<CapabilityRoute capability="events"><EventDetail /></CapabilityRoute>} />
        <Route path="/event-invite/:token" element={<EventInvite />} />
        <Route path="/c/:subdomain/event-invite/:token" element={<EventInvite />} />
        <Route path="/event-pay/:token" element={<EventPay />} />
        <Route path="/c/:subdomain/event-pay/:token" element={<EventPay />} />
        <Route path="/tournaments" element={<CapabilityRoute capability="tournaments"><Tournaments /></CapabilityRoute>} />
        <Route path="/terms" element={<Terms />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/pay-invoice" element={<PayInvoice />} />
        <Route path="/setup-recurring" element={<SetupRecurring />} />
        <Route path="/setup-recurring/done" element={<SetupRecurring />} />

        <Route path="/lights" element={<LightsIntegration />} />

        <Route path="/sla" element={<Sla />} />
        <Route path="/lights" element={<LightsIntegration />} />
        <Route path="/auth" element={<AuthGate />} />
        <Route path="/auth/callback" element={<AuthCallback />} />
        <Route path="/mobile-billing" element={<MobileBillingBridge />} />
        <Route path="/mobile-checkout" element={<MobileCheckout />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/activate" element={<ActivateAccount />} />
        <Route path="/birth-date/:token" element={<JuniorBirthDate />} />
        <Route path="/set-password" element={<SetPassword />} />
        <Route path="/.lovable/oauth/consent" element={<OAuthConsent />} />
        <Route path="/pay/stitch" element={<ProtectedRoute><StitchPaymentBridge /></ProtectedRoute>} />
        <Route path="/pay/return" element={<PayReturn />} />
        <Route path="/s/:code" element={<ScanPay />} />
        <Route path="/md/:token" element={<MatchDay />} />
        <Route path="/md/:token/court/:court" element={<MatchDay />} />
        <Route path="/md/:token/game/:fixtureId" element={<MatchDay />} />
        <Route path="/md/:token/court/:court/game/:fixtureId" element={<MatchDay />} />
        <Route path="/md/:token/t" element={<MatchDay />} />
        <Route path="/md/:token/mark" element={<MatchDay />} />
        <Route path="/md/:token/live/:matchId" element={<MatchDay />} />
        <Route path="/md/:token/bells/:matchId" element={<MatchDay />} />
        <Route path="/md/:token/court/:court/t" element={<MatchDay />} />
        <Route path="/md/:token/court/:court/mark" element={<MatchDay />} />
        <Route path="/md/:token/court/:court/live/:matchId" element={<MatchDay />} />
        <Route path="/md/:token/court/:court/bells/:matchId" element={<MatchDay />} />
        <Route path="/s/:code/counter" element={<BarCounter />} />
        <Route path="/c/:subdomain/s/:code/counter" element={<BarCounter />} />
        <Route path="/bar/counter" element={<ProtectedRoute><BarCounter /></ProtectedRoute>} />
        <Route path="/s/:code/success" element={<BarPaymentSuccess />} />
        <Route path="/vote/:token" element={<AgmVote />} />
        <Route path="/agm/:token" element={<AgmInvite />} />
        <Route path="/approve/:token" element={<ApprovalLink />} />
        <Route path="/csir-application/:token" element={<CsirApplicationForms />} />
        <Route path="/c/:subdomain/csir-application/:token" element={<CsirApplicationForms />} />
        <Route path="/club-document" element={<ProtectedRoute><ClubDocument /></ProtectedRoute>} />
        <Route path="/club-documents" element={<ProtectedRoute><ClubDocuments /></ProtectedRoute>} />
        <Route path="/nominate/:token" element={<AgmNominate />} />
        <Route path="/c/:subdomain/s/:code" element={<ScanPay />} />
        <Route path="/c/:subdomain/s/:code/success" element={<BarPaymentSuccess />} />
        <Route path="/bookings" element={<ProtectedRoute><CapabilityRoute capability="bookings"><Bookings /></CapabilityRoute></ProtectedRoute>} />
        <Route path="/ladder" element={<ProtectedRoute><CapabilityRoute capability="ladder" adminBypass><Ladder /></CapabilityRoute></ProtectedRoute>} />
        <Route path="/challenges/new" element={<Navigate to="/ladder" replace />} />
        <Route path="/challenges" element={<ProtectedRoute><CapabilityRoute capability="ladder" adminBypass><Challenges /></CapabilityRoute></ProtectedRoute>} />
        <Route path="/match-tracker/:bookingId" element={<ProtectedRoute><MatchTracker /></ProtectedRoute>} />
        <Route path="/match-marker" element={<ProtectedRoute><MatchMarker /></ProtectedRoute>} />
        <Route path="/bells-marker/:matchId" element={<ProtectedRoute><CapabilityRoute capability="tournaments"><BellsMarker /></CapabilityRoute></ProtectedRoute>} />
        <Route path="/tournament-live/:matchId" element={<ProtectedRoute><CapabilityRoute capability="tournaments"><TournamentMatchLive /></CapabilityRoute></ProtectedRoute>} />
        <Route path="/courts" element={<CourtsShortLink />} />
        <Route path="/c/:subdomain/courts" element={<CourtsShortLink />} />
        <Route path="/courts-display/:token" element={<CourtsDisplay />} />
        <Route path="/courts-display/:token/book" element={<CourtQrBooking />} />
        <Route path="/tv" element={<MarkerTv />} />
        <Route path="/tv/club/:subdomain" element={<MarkerTv />} />
        <Route path="/tv/club/:subdomain/court/:court" element={<MarkerTv />} />
        <Route path="/tv/:code" element={<MarkerTv />} />
        <Route path="/add-result" element={<ProtectedRoute><AddMatchResult /></ProtectedRoute>} />
        <Route path="/players/:id" element={<ProtectedRoute><PlayerProfile /></ProtectedRoute>} />
        <Route path="/integrations/strava/callback" element={<ProtectedRoute><StravaCallback /></ProtectedRoute>} />
        <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
        <Route path="/more" element={<ProtectedRoute><MemberMore /></ProtectedRoute>} />
        <Route path="/my-account" element={<ProtectedRoute><MyAccount /></ProtectedRoute>} />
        <Route path="/achievements" element={<ProtectedRoute><Achievements /></ProtectedRoute>} />
        <Route path="/feed" element={<ProtectedRoute><Feed /></ProtectedRoute>} />
        <Route path="/availability" element={<ProtectedRoute><Availability /></ProtectedRoute>} />
        <Route path="/analytics" element={<ProtectedRoute><Analytics /></ProtectedRoute>} />
        <Route path="/seasons" element={<ProtectedRoute><Seasons /></ProtectedRoute>} />
        <Route path="/register-club" element={<RegisterClub />} />
        <Route path="/register-international-club" element={<RegisterInternationalClub />} />
        <Route path="/settings" element={
          <ProtectedRoute>
            {(clubFromHost as any)?.tenant_type === "association"
              ? <Navigate to={associationSettingsRedirect} replace />
              : <Settings />}
          </ProtectedRoute>
        } />
        <Route path="/club-admin" element={<ProtectedRoute><ClubAdmin /></ProtectedRoute>} />
        <Route path="/family-request/:id" element={<ProtectedRoute><FamilyRequestReview /></ProtectedRoute>} />
        <Route path="/shop" element={<ProtectedRoute><CapabilityRoute capability="club_kit"><ShopOrder /></CapabilityRoute></ProtectedRoute>} />
        <Route path="/honesty-bar" element={<ProtectedRoute><CapabilityRoute capability="bar"><HonestyBar /></CapabilityRoute></ProtectedRoute>} />
        <Route path="/beta-tournament/:champId" element={<ProtectedRoute><BetaTournamentOperate /></ProtectedRoute>} />
        <Route path="/club-champs/:champId" element={<ProtectedRoute><CapabilityRoute capability="tournaments"><ClubChampsView /></CapabilityRoute></ProtectedRoute>} />
        <Route path="/league-games" element={<ProtectedRoute><CapabilityRoute capability="leagues"><LeagueGames /></CapabilityRoute></ProtectedRoute>} />
        <Route path="/league-games/:fixtureId" element={<ProtectedRoute><CapabilityRoute capability="leagues"><LeagueGameDetail /></CapabilityRoute></ProtectedRoute>} />
        <Route path="/c/:subdomain" element={<ClubLanding />} />
        <Route path="/c/:subdomain/auth" element={<ClubAuth />} />
        <Route path="/league" element={<LeagueSignup />} />
        <Route path="/admin" element={<AdminRoute><SuperAdminLayout /></AdminRoute>}>
          <Route index element={<SuperAdminDashboard />} />
          <Route path="clubs" element={<SuperAdminClubs />} />
          <Route path="adoption" element={<SuperAdminAdoption />} />
          <Route path="federation" element={<SuperAdminFederation />} />
          <Route path="tournaments" element={<SuperAdminTournaments />} />
          <Route path="tournaments/viewer-demo" element={<TournamentViewerDemo />} />
          <Route path="tournaments/positional-swiss-pilot" element={<PositionalSwissPilot />} />
          <Route path="tournaments/snapshot-preview" element={<SuperAdminTournamentPreview />} />
          <Route path="tournaments/smart" element={<SmartTournamentBuilder />} />
          <Route path="tournaments/smart/:draftId" element={<SmartTournamentBuilder />} />
          <Route path="users" element={<SuperAdminUsers />} />
          <Route path="rankings" element={<SuperAdminRankings />} />
          <Route path="affiliations" element={<SuperAdminLeagues />} />
          <Route path="leagues" element={<Navigate to="/admin/affiliations" replace />} />
          <Route path="outreach" element={<SuperAdminOutreach />} />
          <Route path="outreach/campaigns" element={<SuperAdminOutreachCampaigns />} />
          <Route path="outreach/campaigns/:id" element={<SuperAdminOutreachCampaignEditor />} />
          <Route path="platform-updates" element={<SuperAdminPlatformUpdates />} />
          <Route path="subscriptions" element={<SuperAdminSubscriptions />} />
          <Route path="settings" element={<SuperAdminSettings />} />
          <Route path="support" element={<AdminSupport />} />
          <Route path="ai-assistance" element={<Navigate to="/admin/support?view=ai" replace />} />
          <Route path="help" element={<SuperAdminHelpVideos />} />
          <Route path="events/new" element={<AdminEventEditor />} />
          <Route path="events/:id" element={<AdminEventEditor />} />
        </Route>
        <Route path="/booking-response" element={<BookingResponse />} />
        <Route path="/share-lights/:token" element={<ShareLights />} />
        {/* Public, recipient-specific tournament invitation link (email / in-app / WhatsApp) */}
        <Route path="/i/test/:champId" element={<TournamentInvite />} />
        <Route path="/i/:token" element={<TournamentInvite />} />
        <Route path="/c/:subdomain/i/test/:champId" element={<TournamentInvite />} />
        <Route path="/c/:subdomain/i/:token" element={<TournamentInvite />} />
        {/* Deep links that live in the tournament WhatsApp group description */}
        <Route path="/t/:champId/enter" element={<TournamentGroupAction action="enter" />} />
        <Route path="/t/:champId/withdraw" element={<TournamentGroupAction action="withdraw" />} />
        <Route path="/c/:subdomain/t/:champId/enter" element={<TournamentGroupAction action="enter" />} />
        <Route path="/c/:subdomain/t/:champId/withdraw" element={<TournamentGroupAction action="withdraw" />} />
        {/* Open entry link for Regional / National tournaments */}
        <Route path="/t/:champId/join" element={<TournamentJoin />} />
        <Route path="/c/:subdomain/t/:champId/join" element={<TournamentJoin />} />
        {/* Junior association registration link */}
        <Route path="/j/:token" element={<JuniorJoin />} />
        <Route path="/junior-consent/:token" element={<JuniorConsent />} />
        <Route path="/junior-family/:token" element={<JuniorFamilyInvite />} />

        <Route path="/notifications" element={<ProtectedRoute><Notifications /></ProtectedRoute>} />
        <Route path="/updates" element={<ProtectedRoute><Updates /></ProtectedRoute>} />
        <Route path="/support" element={<ProtectedRoute><Support /></ProtectedRoute>} />
        <Route path="/help" element={<ProtectedRoute><Help /></ProtectedRoute>} />
        <Route path="*" element={<NotFound />} />
          </Routes>
          {backgroundLocation && (
            <Routes location={location}>
              <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
            </Routes>
          )}
          </SuspendedMemberGate>
        </Suspense>
      {/* Mobile-only floating Super-Admin shortcut (desktop has it in the header) */}
      {user && !isAdminRoute && !isTvRoute && !isMobileCheckout && (
        <div className="md:hidden fixed top-2 right-2 z-50">
          <SuperAdminMenu floating />
        </div>
      )}
      </DesktopShell>
      {showFooter && <SiteFooter compact={!!user} />}
      {user && !isAdminRoute && !isTvRoute && !isMobileCheckout && <MobileOnlyBottomNav />}
      {user && !isTvRoute && !isMobileCheckout && <OfflineBanner />}
      {user && !isTvRoute && !isMobileCheckout && <LiveSessionBanner />}
      {user && !isTvRoute && !isMobileCheckout && <BookingArrivalBanner />}
      {user && !isTvRoute && !isMobileCheckout && <ViewingAsBanner />}
      {user && !isMobileCheckout && <PushNotificationPrompt />}
      {user && !isTvRoute && !isMobileCheckout && <InstallPrompt />}
      {!isTvRoute && !isMobileCheckout && <UpdatePrompt />}
      {user && <NotificationListener />}
      {user && !isMobileCheckout && <NotificationActionModal />}
      {user && !isAdminRoute && !isTvRoute && !isMobileCheckout && <CommitteeFeatureNotice />}
      {user && <NativePushListener />}
      {user && <NotificationDeepLinkHandler />}
      {user && !isMobileCheckout && <DelegationRequestDialog />}
      {user && !isMobileCheckout && <GoogleIdentityCheck />}
      {user && <RealtimeSync />}
      {user && <OutboxSync />}
      {!isMobileCheckout && <FeedbackFab />}
      
    </div>
  );
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <BrowserRouter>
        <AuthProvider>
          <ClubProvider>
            <MemberProvider>
              <Messages />
              <AppRoutes />
            </MemberProvider>
          </ClubProvider>
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
