import { BarChart3, Building2, LayoutDashboard, Users, CreditCard, Settings, LogOut, ChevronLeft, Trophy, Download, LifeBuoy, GraduationCap, Megaphone, Flag, Swords, Mail, Activity } from "lucide-react";
import { NavLink } from "@/components/NavLink";
import { useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarFooter,
  useSidebar,
} from "@/components/ui/sidebar";

const navItems = [
  { title: "Dashboard", url: "/admin", icon: LayoutDashboard },
  { title: "Clubs & Associations", url: "/admin/clubs", icon: Building2 },
  { title: "Club Adoption", url: "/admin/adoption", icon: Activity },
  { title: "Federation", url: "/admin/federation", icon: Flag },
  { title: "Users", url: "/admin/users", icon: Users },
  { title: "Affiliations", url: "/admin/affiliations", icon: Trophy },
  { title: "Rankings", url: "/admin/rankings", icon: BarChart3 },
  { title: "Tournaments", url: "/admin/tournaments", icon: Swords },
  { title: "Outreach", url: "/admin/outreach", icon: Megaphone },
  { title: "Platform Updates", url: "/admin/platform-updates", icon: Mail },
  { title: "Subscriptions", url: "/admin/subscriptions", icon: CreditCard },
  { title: "Help Videos", url: "/admin/help", icon: GraduationCap },
  { title: "Support", url: "/admin/support", icon: LifeBuoy },
  { title: "Settings", url: "/admin/settings", icon: Settings },
];

export function SuperAdminSidebar() {
  const { state, isMobile } = useSidebar();
  // On mobile the sidebar renders as a full-width sheet, so labels must always show.
  const collapsed = !isMobile && state === "collapsed";
  const location = useLocation();
  const { signOut } = useAuth();

  const isActive = (path: string) => {
    if (path === "/admin") return location.pathname === "/admin";
    return location.pathname.startsWith(path);
  };

  return (
    <Sidebar collapsible="icon" className="border-r border-white/10 bg-transparent max-md:!bg-[hsl(223_65%_11%)] [&_[data-sidebar=sidebar]]:bg-[hsl(223_65%_11%)]">
      <SidebarContent className="bg-transparent">
        <SidebarGroup>
          <SidebarGroupLabel className="text-xs uppercase tracking-wider text-white/50">
            {!collapsed && "SquashHub Admin"}
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {navItems.map((item) => (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton asChild isActive={isActive(item.url)} className="data-[active=true]:bg-transparent data-[active=true]:text-white">
                    <NavLink
                      to={item.url}
                      end={item.url === "/admin"}
                      className="rounded-xl border border-white/10 bg-white/[0.04] backdrop-blur-md text-white/80 hover:bg-white/[0.08] hover:text-white transition-colors"
                      activeClassName="bg-[hsl(220_45%_8%/0.85)] border-white/15 text-white"
                    >
                      <item.icon className="mr-2 h-4 w-4 shrink-0" />
                      {!collapsed && <span>{item.title}</span>}
                    </NavLink>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="p-2 bg-transparent">
        <Button
          variant="ghost"
          size="sm"
          className="w-full justify-start rounded-xl border border-white/10 bg-white/[0.04] backdrop-blur-md text-white/70 hover:bg-white/[0.08] hover:text-white"
          onClick={() => signOut()}
        >
          <LogOut className="mr-2 h-4 w-4 shrink-0" />
          {!collapsed && <span>Sign Out</span>}
        </Button>
      </SidebarFooter>
    </Sidebar>
  );
}
