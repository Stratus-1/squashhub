import { Link, Navigate } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { DashboardWifiCard } from "@/components/DashboardWifiCard";
import { SEO } from "@/components/SEO";
import { useMyClub } from "@/hooks/use-club";
import { useSidebarFlags } from "@/hooks/use-sidebar-flags";
import { useMemberContext } from "@/contexts/MemberContext";
import { useEventInvitations } from "@/hooks/use-event-invitations";
import { ownEventInvitations } from "@/lib/events/dashboard-visibility";
import { isRiversideMemberPilot, type HomeInvitation } from "@/lib/member-pilot";

/** `now`: the detail says how things stand, not what the page is for. */
type MoreItem = { to: string; label: string; detail: string; now?: boolean };

export default function MemberMore() {
  const { data: clubData, isLoading } = useMyClub();
  const club = clubData?.club;
  const flags = useSidebarFlags();
  const { activeMember } = useMemberContext();
  const invitations = useEventInvitations({ memberId: activeMember?.id, enabled: flags.eventsEnabled });
  const toAnswer = ownEventInvitations((invitations.data || []) as HomeInvitation[], activeMember?.id ?? null).filter((event) => event.status === "invited" && event.can_reply).length;
  if (!isLoading && !isRiversideMemberPilot(club)) return <Navigate to="/profile" replace />;

  const play = [
    flags.hasLeagues && { to: "/league-games", label: "Leagues", detail: "Fixtures and standings" },
    flags.tournamentsEnabled && { to: "/tournaments", label: "Tournaments", detail: "Draws and results" },
    { to: "/match-marker", label: "Score a Match", detail: "Live scoring" },
    flags.ladderEnabled && { to: "/ladder", label: "Club Ladderboard", detail: "Your position and challenges" },
    { to: "/analytics", label: "Stats", detail: "Your playing record" },
  ].filter(Boolean) as MoreItem[];
  const adminLinks = flags.hasAnyAdminAccess && !flags.isAssociation
    ? [{ to: "/club-admin", label: "Club Admin", detail: "Members, courts, fees and club setup" }]
    : [];
  const clubLinks = [
    flags.honestyBarEnabled && { to: "/honesty-bar", label: "Bar / POS", detail: "Your tab and menu" },
    flags.eventsEnabled && { to: "/events", label: "Events", detail: toAnswer ? `${toAnswer} to answer` : "Invitations and calendar", now: !!toAnswer },
    { to: "/club-documents", label: "Club documents", detail: "Shared by your club" },
    { to: "/updates", label: "Updates from SquashHub", detail: "Club and SquashHub news" },
  ].filter(Boolean) as MoreItem[];
  const you: MoreItem[] = [
    { to: "/profile", label: "Profile", detail: "Your details and picture" },
    { to: "/settings", label: "Settings", detail: "Theme, messages and privacy" },
  ];

  return (
    <div className="member-pilot-more bottom-nav-safe">
      <SEO title="More" description="Member activities and club information." path="/more" noIndex />
      <PageHeader title="More" />
      <main>
        {adminLinks.length > 0 && <div className="mb-6"><MemberMoreSection title="Manage" items={adminLinks} /></div>}
        <div className="member-pilot-more-columns">
          <MemberMoreSection title="Play" items={play} />
          <div>
            <MemberMoreSection title="Club" items={clubLinks} />
            {flags.wifiEnabled && <div className="mt-4"><DashboardWifiCard /></div>}
            <div className="h-6" />
            <MemberMoreSection title="You" items={you} />
            <ul className="member-pilot-links">
              <li><button type="button" className="w-full text-left" onClick={() => window.dispatchEvent(new Event("squashhub:open-help"))}><strong>Help &amp; support</strong><span>Ask a question or get assistance <ChevronRight /></span></button></li>
            </ul>
          </div>
        </div>
      </main>
    </div>
  );
}

function MemberMoreSection({ title, items }: { title: string; items: MoreItem[] }) {
  return (
    <section>
      <h2>{title}</h2>
      <ul className="member-pilot-links">
        {items.map((item) => <li key={item.to}><Link to={item.to}><strong>{item.label}</strong><span className={item.now ? "is-now" : undefined}>{item.detail} <ChevronRight /></span></Link></li>)}
      </ul>
    </section>
  );
}
