import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import type { ClubDevice } from "@/lib/devices";

const mocks = vi.hoisted(() => ({
  devices: [] as ClubDevice[],
  doorAvailable: false,
  courtLightsOn: false,
  accessControlOn: true,
  mutateAsync: vi.fn(),
  openDoor: vi.fn(),
  suspended: false,
  arrearsOnly: false,
  isAdmin: false,
  proximityState: "disabled",
  toastError: vi.fn(),
}));

vi.mock("sonner", () => ({ toast: { error: mocks.toastError, success: vi.fn() } }));
vi.mock("@/components/ClubControlNotice", () => ({ ClubControlNotice: () => null }));
vi.mock("@/components/DoorCompatibilityCheck", () => ({ DoorCompatibilityCheck: () => null }));
vi.mock("@/contexts/MemberContext", () => ({ useMemberContext: () => ({ activeMember: { id: "member-1" } }) }));
vi.mock("@/hooks/use-geofence-auto-unlock", () => ({
  useGeofenceAutoUnlock: () => ({ active: true, state: mocks.proximityState, allowed: mocks.proximityState === "inside" || mocks.proximityState === "disabled", refresh: async () => mocks.proximityState }),
}));

vi.mock("@/hooks/use-club", () => ({
  useMyClub: () => ({ data: { club: { id: "club-1" } } }),
  useIsClubAdmin: () => mocks.isAdmin,
}));

vi.mock("@/hooks/use-member-access-gate", () => ({
  useMemberAccessGate: () => ({
    suspended: mocks.suspended || mocks.arrearsOnly,
    membershipBlocked: mocks.suspended,
    isBlocked: () => mocks.suspended,
  }),
}));

vi.mock("@/hooks/use-offline-devices", () => ({ useOfflineDevices: () => ({ data: [] }) }));

vi.mock("@/hooks/use-club-capabilities", () => ({
  useHasCapability: (slug: string) => slug === "lights" ? mocks.courtLightsOn : mocks.accessControlOn,
}));

vi.mock("@/hooks/use-club-devices", () => ({
  useClubDevices: () => ({ data: mocks.devices }),
  useDeviceControl: () => ({ mutateAsync: mocks.mutateAsync, isPending: false }),
}));

vi.mock("@/hooks/use-door-control", () => ({
  useDoorControl: () => ({
    available: mocks.doorAvailable,
    nearDoor: true,
    adminOverride: false,
    loading: false,
    openDoor: mocks.openDoor,
    proximity: { active: false, hint: "", state: "inside", distance: null, accuracy: null, coords: null, triggerRadiusM: 5 },
    club: { id: "club-1" },
  }),
}));

// The Bluetooth fallback reads the club's stored relay address.
vi.mock("@/hooks/use-club-secrets", () => ({
  useClubSecrets: () => ({ data: null, isLoading: false }),
}));


// Imported after the mocks so the component picks them up.
const { DashboardDeviceControls } = await import("@/components/DashboardDeviceControls");

const device = (over: Partial<ClubDevice> = {}): ClubDevice => ({
  id: "d1",
  club_id: "club-1",
  category: "gadgets",
  name: "Geyser",
  icon: null,
  location: null,
  notes: null,
  enabled: true,
  sort_order: 0,
  control_mode: "toggle",
  provider: "shelly",
  shelly_device_id: "abc",
  shelly_channel: 0,
  pulse_ms: 3000,
  ble_mac: null,
  auto_off_minutes: null,
  last_state: null,
  last_state_at: null,
  last_error: null,
  created_at: "2026-08-31T00:00:00Z",
  updated_at: "2026-08-31T00:00:00Z",
  ...over,
});

describe("DashboardDeviceControls", () => {
  beforeEach(() => {
    mocks.devices = [];
    mocks.doorAvailable = false;
    mocks.courtLightsOn = false;
    mocks.accessControlOn = true;
    mocks.mutateAsync = vi.fn().mockResolvedValue({ ok: true, state: true, online: true });
    mocks.openDoor = vi.fn().mockResolvedValue(undefined);
    mocks.suspended = false;
    mocks.arrearsOnly = false;
    mocks.isAdmin = false;
    mocks.proximityState = "disabled";
    mocks.toastError.mockClear();
  });

  it("gives a suspended member no door, light or gadget controls", () => {
    mocks.suspended = true;
    mocks.doorAvailable = true;
    mocks.devices = [
      device({ id: "b", category: "access", name: "Bar door", control_mode: "pulse" }),
      device({ id: "c", category: "gadgets", name: "Clubhouse geyser" }),
    ];
    render(<DashboardDeviceControls />);
    expect(screen.queryByText("Bar door")).toBeNull();
    expect(screen.queryByText("Main door")).toBeNull();
    expect(screen.queryByText("Clubhouse geyser")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText(/membership is suspended/i)).toBeTruthy();
  });

  it("keeps controls for a member only flagged for unpaid fees", () => {
    mocks.arrearsOnly = true;
    mocks.devices = [device({ id: "c", category: "gadgets", name: "Clubhouse geyser" })];
    render(<DashboardDeviceControls />);
    expect(screen.getByText("Clubhouse geyser")).toBeTruthy();
    expect(screen.queryByText(/membership is suspended/i)).toBeNull();
  });

  it("keeps controls for a club admin even when flagged suspended", () => {
    mocks.suspended = true;
    mocks.isAdmin = true;
    mocks.devices = [device({ id: "b", category: "access", name: "Bar door", control_mode: "pulse" })];
    render(<DashboardDeviceControls />);
    expect(screen.getByText("Bar door")).toBeTruthy();
  });

  it("renders nothing when the club has no controls at all", () => {
    const { container } = render(<DashboardDeviceControls />);
    expect(container.firstChild).toBeNull();
  });

  it("groups access devices and gadgets without exposing court-light switches", () => {
    mocks.courtLightsOn = true;
    mocks.devices = [
      device({ id: "a", category: "lights", name: "Court 1 court lights" }),
      device({ id: "b", category: "access", name: "Side gate", control_mode: "pulse" }),
      device({ id: "c", category: "gadgets", name: "Clubhouse geyser" }),
    ];
    render(<DashboardDeviceControls />);

    expect(screen.getByText("Club Controls")).toBeTruthy();
    expect(screen.getByText("Court lights")).toBeTruthy();
    expect(screen.getByText("Access")).toBeTruthy();
    expect(screen.getByText("Gadgets")).toBeTruthy();
    expect(screen.queryByText("Court 1 court lights")).toBeNull();
    expect(screen.getByText("Side gate")).toBeTruthy();
    expect(screen.getByText("Clubhouse geyser")).toBeTruthy();
    expect(screen.queryByRole("switch", { name: /Court 1 court lights/i })).toBeNull();
  });

  it("hides installed access devices while Door Access is off", () => {
    mocks.accessControlOn = false;
    mocks.devices = [
      device({ id: "security", category: "access", name: "Security Door", control_mode: "pulse" }),
      device({ id: "court", category: "lights", name: "Court 2 lights" }),
    ];
    const { container } = render(<DashboardDeviceControls />);
    expect(container.firstChild).toBeNull();
    expect(screen.queryByText("Security Door")).toBeNull();
    expect(screen.queryByText("Court lights")).toBeNull();
  });

  it("keeps active gadgets visible while Door Access and Court Lights are off", () => {
    mocks.accessControlOn = false;
    mocks.devices = [
      device({ id: "security", category: "access", name: "Security Door", control_mode: "pulse" }),
      device({ id: "geyser", category: "gadgets", name: "Clubhouse geyser" }),
    ];
    render(<DashboardDeviceControls />);
    expect(screen.queryByText("Security Door")).toBeNull();
    expect(screen.getByText("Clubhouse geyser")).toBeTruthy();
  });

  it("omits a group heading when that group has nothing in it", () => {
    mocks.devices = [device({ category: "gadgets", name: "Clubhouse geyser" })];
    render(<DashboardDeviceControls />);

    expect(screen.getByText("Gadgets")).toBeTruthy();
    expect(screen.queryByText("Court lights")).toBeNull();
    expect(screen.queryByText("Access")).toBeNull();
  });

  it("marks the Gadgets group as staff-only", () => {
    mocks.devices = [device({ category: "gadgets" })];
    render(<DashboardDeviceControls />);
    expect(screen.getByText("Staff")).toBeTruthy();
  });

  it("gives an on/off device a switch and a momentary device a button", () => {
    mocks.devices = [
      device({ id: "a", category: "gadgets", name: "Geyser", control_mode: "toggle" }),
      device({ id: "b", category: "access", name: "Side gate", control_mode: "pulse" }),
    ];
    render(<DashboardDeviceControls />);

    expect(screen.getByRole("switch", { name: /Switch Geyser on/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Open/i })).toBeTruthy();
    // A pulse device must never render as a switch — its "on" state is momentary.
    expect(screen.queryByRole("switch", { name: /Side gate/i })).toBeNull();
  });

  it("shows the main door in the Access group when it is available", () => {
    mocks.doorAvailable = true;
    render(<DashboardDeviceControls />);
    expect(screen.getByText("Access")).toBeTruthy();
    expect(screen.getByText("Main door")).toBeTruthy();
  });

  it("does not show a duplicate registry Main door row when the main door card is available", () => {
    mocks.doorAvailable = true;
    mocks.devices = [
      device({ id: "a", category: "access", name: "Main door", location: "Main entrance", control_mode: "pulse" }),
      device({ id: "b", category: "access", name: "Side gate", control_mode: "pulse" }),
    ];
    render(<DashboardDeviceControls />);
    expect(screen.getAllByText("Main door")).toHaveLength(1);
    expect(screen.getByText("Side gate")).toBeTruthy();
  });

  it("explains where court lights live instead of offering an unbilled switch", () => {
    mocks.courtLightsOn = true;
    render(<DashboardDeviceControls />);
    expect(screen.getByText("Court lights")).toBeTruthy();
    expect(screen.getByText(/Court lights switch on from your booking/)).toBeTruthy();
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("hides devices an admin has switched off from the dashboard", () => {
    mocks.devices = [
      device({ id: "a", category: "gadgets", name: "Geyser", enabled: true }),
      device({ id: "b", category: "gadgets", name: "Retired pump", enabled: false }),
    ];
    render(<DashboardDeviceControls />);
    expect(screen.getByText("Geyser")).toBeTruthy();
    expect(screen.queryByText("Retired pump")).toBeNull();
  });

  it("surfaces the last error reported by the relay", () => {
    mocks.devices = [device({ last_error: "Geyser is offline." })];
    render(<DashboardDeviceControls />);
    expect(screen.getByText("Geyser is offline.")).toBeTruthy();
  });

  it("opens the compact main door immediately without a confirmation", async () => {
    mocks.doorAvailable = true;
    render(<DashboardDeviceControls compact />);
    fireEvent.click(screen.getByRole("button", { name: "Main door: Open" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    // The compact button itself now shows "Open"; what must not appear is a separate confirm button.
    expect(screen.queryByRole("button", { name: "Open" })).toBeNull();
    await waitFor(() => expect(mocks.openDoor).toHaveBeenCalledExactlyOnceWith("manual"));
  });

  it("toggles immediately and displays the returned relay state", async () => {
    mocks.devices = [device({ last_state: false })];
    render(<DashboardDeviceControls compact />);
    expect(screen.queryByRole("switch")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Geyser: Turn On" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalledExactlyOnceWith({ deviceId: "d1", action: "on", trigger: "manual" }));
    fireEvent.click(screen.getByRole("button", { name: "Geyser: Turn Off" }));
    await waitFor(() => expect(mocks.mutateAsync).toHaveBeenLastCalledWith({ deviceId: "d1", action: "off", trigger: "manual" }));
  });

  it("immediately pulses registry access and preserves configured dashboard visibility", async () => {
    mocks.devices = [
      device({ id: "gate", category: "access", name: "Side gate", control_mode: "pulse" }),
      device({ id: "hidden", name: "Hidden pump", show_on_dashboard: false }),
      device({ id: "disabled", name: "Retired pump", enabled: false }),
    ];
    render(<DashboardDeviceControls compact />);
    expect(screen.queryByText("Hidden pump")).toBeNull();
    expect(screen.queryByText("Retired pump")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Side gate: Open" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalledExactlyOnceWith({ deviceId: "gate", action: "pulse", trigger: "manual" }));
  });

  it.each(["outside", "denied"])("keeps a fenced registry door visible but refuses a %s tap", async (state) => {
    mocks.proximityState = state;
    mocks.devices = [device({ category: "access", name: "Side gate", control_mode: "pulse", geofence_enabled: true,
      geofence_latitude: -25, geofence_longitude: 28 })];
    render(<DashboardDeviceControls compact />);
    fireEvent.click(screen.getByRole("button", { name: "Side gate: Open" }));
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith(
      expect.stringMatching(state === "outside" ? /move closer/ : /not allowed to use your location/)));
    expect(mocks.mutateAsync).not.toHaveBeenCalled();
  });

  it.each([false, true])("allows a fenced registry door for an inside member or remote admin (%s)", async (admin) => {
    mocks.isAdmin = admin;
    mocks.proximityState = admin ? "outside" : "inside";
    mocks.devices = [device({ category: "access", name: "Side gate", control_mode: "pulse", geofence_enabled: true,
      geofence_latitude: -25, geofence_longitude: 28 })];
    render(<DashboardDeviceControls compact />);
    fireEvent.click(screen.getByRole("button", { name: "Side gate: Open" }));
    await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalledExactlyOnceWith({ deviceId: "d1", action: "pulse", trigger: "manual" }));
  });

  it("keeps four controls in one strip across category boundaries", () => {
    mocks.doorAvailable = true;
    mocks.devices = [device({ id: "bar", name: "Bar Door", category: "access", control_mode: "pulse" }), device({ last_state: false }), device({ id: "fan", name: "Fan", last_state: true })];
    const { container } = render(<DashboardDeviceControls compact />);
    const controls = container.querySelectorAll("[data-device-control]");
    expect(controls).toHaveLength(4);
    expect(controls[0].parentElement?.parentElement?.className).toContain("contents");
    expect(screen.getByRole("button", { name: "Fan: Turn Off" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("does not fake on state while a toggle request is pending or reports off", async () => {
    mocks.devices = [device({ last_state: false })];
    let resolve: (result: unknown) => void = () => {};
    mocks.mutateAsync.mockImplementation(() => new Promise(r => { resolve = r; }));
    render(<DashboardDeviceControls compact />);
    fireEvent.click(screen.getByRole("button", { name: "Geyser: Turn On" }));
    expect(screen.getByRole("button", { name: "Geyser: Turn On" }).getAttribute("aria-pressed")).toBe("false");
    resolve({ ok: true, online: true, state: false });
    await waitFor(() => expect(screen.getByRole("button", { name: "Geyser: Turn On" }).hasAttribute("disabled")).toBe(false));
  });

  it("disables unreachable gadgets without confusing them with off", async () => {
    mocks.devices = [device({ last_state: false })];
    mocks.mutateAsync.mockResolvedValue({ ok: false, online: false, state: null });
    render(<DashboardDeviceControls compact />);
    fireEvent.click(screen.getByRole("button", { name: "Geyser: Turn On" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Geyser: Unavailable" }).hasAttribute("disabled")).toBe(true));
    expect(screen.getByText("Unavailable")).toBeTruthy();
  });

  describe("in the member pilot's top bar", () => {
    const barDoor = device({ id: "bar", name: "Bar door", category: "access", control_mode: "pulse" });

    it("is one plain Door button when the club has only a door", async () => {
      mocks.doorAvailable = true;
      render(<DashboardDeviceControls menu />);
      expect(screen.getAllByRole("button")).toHaveLength(1);
      const door = screen.getByRole("button", { name: "Main door: Open" });
      expect(door.textContent).toBe("Door");
      fireEvent.click(door);
      await waitFor(() => expect(mocks.openDoor).toHaveBeenCalledExactlyOnceWith("manual"));
    });

    it("is a drop-down when there is more than one control", async () => {
      mocks.doorAvailable = true;
      mocks.devices = [barDoor, device()];
      render(<DashboardDeviceControls menu />);
      const button = screen.getByRole("button", { name: "Door" });
      expect(screen.getAllByRole("button")).toHaveLength(1);
      fireEvent.click(button);
      for (const name of ["Main door: Open", "Bar door: Open", "Geyser: Turn On"]) expect(screen.getByRole("button", { name })).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Bar door: Open" }));
      await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalledExactlyOnceWith({ deviceId: "bar", action: "pulse", trigger: "manual" }));
      expect(mocks.openDoor).not.toHaveBeenCalled();
      fireEvent.keyDown(document, { key: "Escape" });
      expect(button.getAttribute("aria-expanded")).toBe("false");
    });

    it("keeps every door mounted while closed, so doors still open on arrival", () => {
      mocks.devices = [barDoor, device({ id: "gate", name: "Side gate", category: "access", control_mode: "pulse" })];
      render(<DashboardDeviceControls menu />);
      expect(screen.getAllByRole("button")).toHaveLength(1);
      for (const name of ["Bar door: Open", "Side gate: Open"]) expect(screen.getByRole("button", { name, hidden: true })).toBeTruthy();
    });

    it("gives a suspended member the reason and no controls", () => {
      mocks.suspended = true;
      mocks.doorAvailable = true;
      render(<DashboardDeviceControls menu />);
      fireEvent.click(screen.getByRole("button", { name: "Door" }));
      expect(screen.getByText(/membership is suspended/i)).toBeTruthy();
      expect(screen.queryByRole("button", { name: /Main door/ })).toBeNull();
    });
  });
});
