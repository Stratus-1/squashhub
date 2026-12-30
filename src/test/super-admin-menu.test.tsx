import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { SuperAdminMenu } from "@/components/SuperAdminMenu";
import { MemberFrame } from "@/lib/member-frame";

const state = vi.hoisted(() => ({ roles: ["admin"] as string[] }));
vi.mock("@/hooks/use-data", () => ({ useMyRoles: () => ({ data: state.roles }) }));
vi.mock("@/contexts/ClubContext", () => ({ useClubContext: () => ({ subdomain: "riverside" }) }));
vi.mock("@tanstack/react-query", () => ({ useQuery: () => ({ data: [] }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

function renderMenu(memberPage: boolean, floating = true) {
  return render(
    <MemberFrame.Provider value={memberPage}>
      <SuperAdminMenu floating={floating} />
    </MemberFrame.Provider>,
  );
}

describe("Super Admin phone shortcut", () => {
  beforeEach(() => { state.roles = ["admin"]; });

  it("does not lie over a member page for a Super Admin", () => {
    renderMenu(true);
    expect(screen.queryByTitle("Super Admin tools")).toBeNull();
  });

  it("stays on Club Admin and other pages without the member account menu", () => {
    renderMenu(false);
    expect(screen.getByTitle("Super Admin tools")).toBeVisible();
  });

  it("stays for a moderator, whose account menu has no platform console", () => {
    state.roles = ["moderator"];
    renderMenu(true);
    expect(screen.getByTitle("Super Admin tools")).toBeVisible();
  });

  it("does not hide the ordinary desktop/header menu on a member page", () => {
    renderMenu(true, false);
    expect(screen.getByTitle("Super Admin tools")).toBeVisible();
  });
});
