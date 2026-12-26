import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { NavLink } from "react-router-dom";
import { CalendarDays, Home, Menu, ShieldCheck, Wallet, Wine } from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { SuperAdminMenu } from "@/components/SuperAdminMenu";
import { useSidebarFlags } from "@/hooks/use-sidebar-flags";
import { cn } from "@/lib/utils";

const items = [
  { to: "/", label: "Home", icon: Home },
  { to: "/bookings", label: "Courts", icon: CalendarDays },
  { to: "/my-account", label: "Account", icon: Wallet },
];

const TOP_BAR_SLOT = "member-pilot-top-bar-slot";

/** Shows a page's own control at the end of the top bar; in place when there is no top bar. */
export function MemberPilotTopBarSlot({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>();
  useEffect(() => setSlot(document.getElementById(TOP_BAR_SLOT)), []);
  if (slot === undefined) return null;
  return slot ? createPortal(children, slot) : <>{children}</>;
}

export function MemberPilotTopNav({ clubName, logoUrl }: { clubName: string; logoUrl?: string | null }) {
  const { bookingsEnabled, honestyBarEnabled, hasAnyAdminAccess, isAssociation } = useSidebarFlags();
  const visibleItems = [
    ...items.filter((item) => item.to !== "/bookings" || bookingsEnabled),
    ...(honestyBarEnabled ? [{ to: "/honesty-bar", label: "Bar", icon: Wine }] : []),
    ...(hasAnyAdminAccess && !isAssociation
      ? [{ to: "/club-admin", label: "Club Admin", icon: ShieldCheck }]
      : []),
    // More stays last, after Bar and any authorised administration shortcut.
    { to: "/more", label: "More", icon: Menu },
  ];
  return (
    <header className="member-pilot-top-nav">
      <div className="member-pilot-top-nav-inner">
        <NavLink to="/" className="member-pilot-brand">
          {logoUrl && <img src={logoUrl} alt="" />}
          <span><b>{clubName}</b><small>Squash club</small></span>
        </NavLink>
        <nav aria-label="Member sections">
          {visibleItems.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.to === "/"} className={({ isActive }) => cn(isActive && "active")}>
              <item.icon aria-hidden /> {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="member-pilot-top-actions"><ThemeToggle /><SuperAdminMenu /><div id={TOP_BAR_SLOT} /></div>
      </div>
    </header>
  );
}
