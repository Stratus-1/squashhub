import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { useClubContext } from "@/contexts/ClubContext";
import { fromExt } from "@/lib/supabase-ext";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ChevronDown, Check, ShieldCheck } from "lucide-react";
import { ORG_LEVEL_STYLES, orgLevel, type OrgLevel } from "@/lib/federation/org-kind-style";
import { useIsSuperAdmin } from "@/hooks/use-club";
import { useMemberContext } from "@/contexts/MemberContext";

interface TenantOption {
  id: string;
  name: string;
  subdomain: string | null;
  tenant_type: string;
  level: OrgLevel;
}

const LEVEL_ORDER: OrgLevel[] = ["club", "association", "provincial", "zone", "national"];

/** The places this person can switch to: their clubs and associations, or every club for a platform admin. */
export function useWorkspaces() {
  const { user } = useAuth();
  const { club: currentClub, subdomain: currentSubdomain } = useClubContext();
  const [search, setSearch] = useState("");
  const realPlatformAdmin = useIsSuperAdmin();
  const { isViewingAs, activeMember } = useMemberContext();
  const viewedMemberId = isViewingAs ? activeMember?.id ?? null : null;
  // While viewing as a member, show exactly that member's workspaces — never the viewer's own.
  const isPlatformAdmin = realPlatformAdmin && !viewedMemberId;

  const { data: tenants = [] } = useQuery({
    queryKey: ["my-tenants", user?.id, viewedMemberId],
    enabled: !!user?.id,
    queryFn: async (): Promise<TenantOption[]> => {
      const seen = new Set<string>();
      const list: TenantOption[] = [];
      const push = (c: any) => {
        if (!c || !c.subdomain || seen.has(c.id)) return;
        seen.add(c.id);
        list.push({ id: c.id, name: c.name, subdomain: c.subdomain, tenant_type: c.tenant_type || "club", level: orgLevel(c.tenant_type || "club") });
      };

      if (viewedMemberId) {
        // Viewed member: every workspace linked to the same person or login (incl. association admin rows).
        const { data: me } = await fromExt("club_members").select("person_id, user_id").eq("id", viewedMemberId).maybeSingle();
        const ors = [`id.eq.${viewedMemberId}`];
        if ((me as any)?.person_id) ors.push(`person_id.eq.${(me as any).person_id}`);
        if ((me as any)?.user_id) ors.push(`user_id.eq.${(me as any).user_id}`);
        const { data, error } = await fromExt("club_members")
          .select("status, club:club_id(id, name, subdomain, tenant_type)")
          .or(ors.join(","));
        if (error) throw error;
        for (const row of (data || []) as any[]) if (row.status !== "resigned") push(row.club);
      } else {
      // Platform super admin: browse all clubs/associations.
      const { data: roles } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user!.id)
        .eq("role", "admin");
      const isSuperAdmin = (roles || []).length > 0;

      if (isSuperAdmin) {
        const { data, error } = await fromExt("clubs")
          .select("id, name, subdomain, tenant_type")
          .not("subdomain", "is", null)
          .order("name");
        if (error) throw error;
        for (const c of (data || []) as any[]) push(c);
      } else {
        // Tenants where the user is a member.
        const { data, error } = await fromExt("club_members")
          .select("club:club_id(id, name, subdomain, tenant_type)")
          .eq("user_id", user!.id);
        if (error) throw error;
        for (const row of (data || []) as any[]) push(row.club);

        // Association tenants the user administers (RLS-safe RPC).
        const { data: adminTenants } = await (supabase as any).rpc("my_admin_tenants");
        for (const c of (adminTenants || []) as any[]) push(c);
      }
      }

      // Zone / provincial / national workspaces get their own level (colour) from the structure.
      const assocIds = list.filter((t) => t.tenant_type === "association").map((t) => t.id);
      if (assocIds.length) {
        const { data: orgs } = await fromExt("organisations")
          .select("club_id, kind")
          .in("kind", ["zone", "provincial", "national"])
          .not("club_id", "is", null);
        const kinds = new Map(((orgs || []) as any[]).map((o) => [o.club_id, o.kind]));
        for (const t of list) if (kinds.has(t.id)) t.level = orgLevel(kinds.get(t.id));
      }

      return list.sort((a, b) => {
        if (a.level === b.level) return a.name.localeCompare(b.name);
        return LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level);
      });
    },
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return tenants;
    return tenants.filter(
      (t) => t.name.toLowerCase().includes(q) || (t.subdomain || "").toLowerCase().includes(q),
    );
  }, [tenants, search]);

  const isPreviewHost = () =>
    typeof window !== "undefined" &&
    (
      window.location.hostname.includes("lovable.app") ||
      window.location.hostname.includes("lovableproject.com") ||
      window.location.hostname.includes("id-preview--") ||
      window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1"
    );

  const goToTenant = (sub: string) => {
    if (sub === currentSubdomain) return;
    if (isPreviewHost()) {
      window.location.href = `/c/${sub}/`;
    } else {
      window.location.href = `https://${sub}.squashhub.co.za/`;
    }
  };

  const goToSuperAdmin = () => {
    if (isPreviewHost()) {
      window.location.href = "/admin";
    } else {
      window.location.href = "https://squashhub.co.za/admin";
    }
  };

  return { tenants, filtered, search, setSearch, isPlatformAdmin, currentClub, currentSubdomain, goToTenant, goToSuperAdmin };
}

/**
 * Shows a dropdown when the current user has membership at multiple tenants
 * (e.g. their home club + a league association). Switches by navigating to
 * the tenant's subdomain.
 */
export function TenantSwitcher() {
  const { tenants, filtered, search, setSearch, isPlatformAdmin, currentClub, currentSubdomain, goToTenant, goToSuperAdmin } = useWorkspaces();
  if (tenants.length < 2 && !isPlatformAdmin) return null;

  const activeName = currentClub?.name || "Switch tenant";
  const activeLevel = tenants.find((t) => t.id === currentClub?.id)?.level ?? orgLevel(currentClub?.tenant_type);
  const ActiveIcon = ORG_LEVEL_STYLES[activeLevel].icon;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs">
          <ActiveIcon className={`w-3.5 h-3.5 ${ORG_LEVEL_STYLES[activeLevel].iconClass}`} />
          <span className="max-w-[110px] truncate">{activeName}</span>
          <ChevronDown className="w-3 h-3 opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="text-xs">Switch workspace</DropdownMenuLabel>
        {isPlatformAdmin && (
          <>
            <DropdownMenuItem onClick={goToSuperAdmin} className="cursor-pointer">
              <ShieldCheck className="w-3.5 h-3.5 mr-2 text-primary" />
              <div className="flex-1 min-w-0">
                <p className="text-sm truncate">Super Admin</p>
                <p className="text-[10px] text-muted-foreground">Platform console</p>
              </div>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        )}
        {tenants.length > 6 && (
          <div className="px-2 pb-1">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search clubs..."
              className="h-7 text-xs"
              onKeyDown={(e) => e.stopPropagation()}
            />
          </div>
        )}
        <DropdownMenuSeparator />
        <div className="max-h-72 overflow-y-auto">
          {filtered.map((t) => {
            const isActive = t.subdomain === currentSubdomain;
            const style = ORG_LEVEL_STYLES[t.level];
            const Icon = style.icon;
            return (
              <DropdownMenuItem
                key={t.id}
                onClick={() => t.subdomain && goToTenant(t.subdomain)}
                className="cursor-pointer"
              >
                <Icon className={`w-3.5 h-3.5 mr-2 shrink-0 ${style.iconClass}`} />
                <div className="flex-1 min-w-0">
                  <p className="text-sm truncate">{t.name}</p>
                  <p className={`text-[10px] ${style.iconClass}`}>{style.label}</p>
                </div>
                {isActive && <Check className="w-3.5 h-3.5 text-primary" />}
              </DropdownMenuItem>
            );
          })}
          {filtered.length === 0 && (
            <p className="px-3 py-2 text-xs text-muted-foreground">No matches.</p>
          )}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
