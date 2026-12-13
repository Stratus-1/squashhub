import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  enabled: true, admin: false, blocked: false, state: "outside", fresh: "outside",
  trigger: vi.fn(), error: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { error: mocks.error, success: vi.fn() } }));
vi.mock("@tanstack/react-query", () => ({ useQuery: () => ({ data: { access_control_type: "shelly_relay" } }) }));
vi.mock("@/hooks/use-club", () => ({
  useMyClub: () => ({ data: { club: { id: "club-1", door_geofence_enabled: mocks.enabled, door_button_near_only: true } } }),
  useIsClubAdmin: () => mocks.admin,
}));
vi.mock("@/hooks/use-club-secrets", () => ({ useClubSecrets: () => ({ data: {} }) }));
vi.mock("@/contexts/MemberContext", () => ({ useMemberContext: () => ({ activeMember: { id: "member-1" } }) }));
vi.mock("@/hooks/use-data", () => ({ useMyBookings: () => ({ data: [] }) }));
vi.mock("@/hooks/use-member-access-gate", () => ({ useMemberAccessGate: () => ({ isBlocked: () => mocks.blocked }) }));
vi.mock("@/hooks/use-club-capabilities", () => ({ useHasCapability: () => true }));
vi.mock("@/hooks/use-club-permissions", () => ({ useMemberPermission: () => ({ data: {} }) }));
vi.mock("@/hooks/use-door-proximity", () => ({ useDoorProximity: () => ({
  active: mocks.enabled, state: mocks.state, allowed: mocks.state === "inside" || mocks.state === "disabled",
  distance: null, accuracy: null, refresh: async () => mocks.fresh,
}) }));
vi.mock("@/lib/shelly-door", () => ({ triggerShellyDoor: mocks.trigger }));
vi.mock("@/lib/door-open-state", () => ({ markDoorOpened: vi.fn() }));
const { useDoorControl } = await import("@/hooks/use-door-control");

describe("main door visibility and activation", () => {
  beforeEach(() => {
    mocks.enabled = true; mocks.admin = false; mocks.blocked = false; mocks.state = "outside";
    mocks.trigger.mockReset().mockResolvedValue({ message: "Door opening" }); mocks.error.mockClear();
  });
  it.each(["outside", "denied", "unavailable", "locating"])("keeps the door visible while %s and sends no command", async (state) => {
    mocks.state = state; mocks.fresh = state === "locating" ? "unavailable" : state;
    const { result } = renderHook(() => useDoorControl());
    expect(result.current.available).toBe(true);
    await act(() => result.current.openDoor("manual"));
    expect(mocks.trigger).not.toHaveBeenCalled();
    expect(mocks.error).toHaveBeenCalledWith(expect.stringMatching(
      state === "outside" ? /move closer/ : state === "denied" ? /not allowed to use your location/ : /Location\/GPS is on/));
  });
  it.each(["locating", "unavailable", "denied", "outside"])("opens after GPS is switched on at the gate (watch still %s)", async (state) => {
    mocks.state = state; mocks.fresh = "inside";
    const { result } = renderHook(() => useDoorControl());
    await act(() => result.current.openDoor("manual"));
    expect(mocks.trigger).toHaveBeenCalledOnce();
    expect(mocks.error).not.toHaveBeenCalled();
  });
  it.each(["inside", "fence-off", "admin"])("opens normally for %s", async (mode) => {
    mocks.state = mode === "inside" ? "inside" : "unavailable";
    mocks.enabled = mode !== "fence-off"; mocks.admin = mode === "admin";
    const { result } = renderHook(() => useDoorControl());
    await act(() => result.current.openDoor("manual"));
    expect(mocks.trigger).toHaveBeenCalledOnce();
    expect(mocks.error).not.toHaveBeenCalled();
  });
  it("retains membership access restrictions", async () => {
    mocks.blocked = true; mocks.state = "inside";
    const { result } = renderHook(() => useDoorControl());
    expect(result.current.available).toBe(false);
    await act(() => result.current.openDoor("manual"));
    expect(mocks.trigger).not.toHaveBeenCalled();
  });
});