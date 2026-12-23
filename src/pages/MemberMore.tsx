import { Link, Navigate } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { DashboardWifiCard } from "@/components/DashboardWifiCard";
import { SEO } from "@/components/SEO";
import { useMyClub } from "@/hooks/use-club";
import { useSidebarFlags } from "@/hooks/use-sidebar-flags";
import { isRiversideMemberPilot } from "@/lib/member-pilot";

export default function MemberMore() {
  const { data: clubData, isLoading } = useMyClub();
  const club = clubData?.club;
  const flags = useSidebarFlags();
  if (!isLoading && !isRiversideMemberPilot(club?.id)) return <Navigate to="/profile" replace />;

  const play = [
    flags.hasLeagues && { to: "/league-games", label: "Leagues", detail: "Fixtures and standings" },
    flags.tournamentsEnabled && { to: "/tournaments", label: "Tournaments", detail: "Draws and results" },
    { to: "/match-marker", label: "Score a Match", detail: "Live scoring" },
    flags.ladderEnabled && { to: "/ladder", label: "Club Ladderboard", detail: "Your position and challenges" },
    { to: "/analytics", label: "Stats", detail: "Your playing record" },
  ].filter(Boolean) as { to: string; label: string; detail: string }[];
  const adminLinks = flags.hasAnyAdminAccess && !flags.isAssociation
    ? [{ to: "/club-admin", label: "Club Admin", detail: "Members, courts, fees and club setup" }]
    : [];
  const clubLinks = [
    flags.honestyBarEnabled && { to: "/honesty-bar", label: "Bar / POS", detail: "Your tab and menu" },
    flags.eventsEnabled && { to: "/events", label: "Events", detail: "Invitations and calendar" },
    { to: "/club-documents", label: "Club documents", detail: "Shared by your club" },
    { to: "/profile", label: "Profile", detail: "Profile and preferences" },
    { to: "/settings", label: "Settings", detail: "Theme and account" },
    { to: "/updates", label: "Updates from SquashHub", detail: "Club and SquashHub news" },
  ].filter(Boolean) as { to: string; label: string; detail: string }[];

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
            <ul className="member-pilot-links">
              <li><button type="button" className="w-full text-left" onClick={() => window.dispatchEvent(new Event("squashhub:open-help"))}><strong>Help &amp; support</strong><span>Ask a question or get assistance <ChevronRight /></span></button></li>
            </ul>
            {flags.wifiEnabled && <div className="mt-4"><DashboardWifiCard /></div>}
          </div>
        </div>
      </main>
    </div>
  );
}

function MemberMoreSection({ title, items }: { title: string; items: { to: string; label: string; detail: string }[] }) {
  return (
    <section>
      <h2>{title}</h2>
      <ul className="member-pilot-links">
        {items.map((item) => <li key={item.to}><Link to={item.to}><strong>{item.label}</strong><span>{item.detail} <ChevronRight /></span></Link></li>)}
      </ul>
    </section>
  );
}
