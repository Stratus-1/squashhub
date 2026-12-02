import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const state = { committeeSuspended: true, admin: false };
vi.mock("@/hooks/use-member-access-gate", () => ({
  useMemberAccessGate: () => ({ committeeSuspended: state.committeeSuspended, reason: "D/O Failed" }),
}));
vi.mock("@/hooks/use-club", () => ({ useIsClubAdmin: () => state.admin }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ signOut: vi.fn() }) }));

import { SuspendedMemberGate } from "@/components/SuspendedMemberGate";

const show = (pathname: string) =>
  render(
    <MemoryRouter>
      <SuspendedMemberGate pathname={pathname} signedIn>
        <div>page content</div>
      </SuspendedMemberGate>
    </MemoryRouter>,
  );

describe("SuspendedMemberGate", () => {
  it("replaces bookings with the suspended screen", () => {
    state.committeeSuspended = true; state.admin = false;
    show("/bookings");
    expect(screen.getByText("Membership suspended")).toBeInTheDocument();
    expect(screen.queryByText("page content")).toBeNull();
  });

  it("still shows the member's account", () => {
    state.committeeSuspended = true; state.admin = false;
    show("/my-account");
    expect(screen.getByText("page content")).toBeInTheDocument();
  });

  it("does not gate active members", () => {
    state.committeeSuspended = false; state.admin = false;
    show("/bookings");
    expect(screen.getByText("page content")).toBeInTheDocument();
  });
});
