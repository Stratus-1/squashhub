import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemberHomeNotices, MoreHomeNotices } from "@/components/MemberHomeNotices";
import { PushNotificationPrompt } from "@/components/PushNotificationPrompt";
import { getDecision } from "@/lib/permission-cache";

const state = vi.hoisted(() => ({ club: null as object | null, subscribed: false, permission: "prompt", subscribe: vi.fn() }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: state }) }));
vi.mock("@/contexts/ClubContext", () => ({ useClubContext: () => ({ club: state.club, isLoading: false }) }));
vi.mock("@/hooks/use-club", () => ({ useMyClub: () => ({ data: null, isLoading: false }) }));
vi.mock("@/hooks/use-app-push-notifications", () => ({
  useAppPushNotifications: () => ({ permission: state.permission, isSubscribed: state.subscribed, loading: false, subscribe: state.subscribe, kind: "web" }),
}));

const home = () => render(
  <MemoryRouter><MemberHomeNotices memberId="me"><PushNotificationPrompt notice /><MoreHomeNotices /></MemberHomeNotices></MemoryRouter>,
);
const wait = () => act(async () => { await vi.advanceTimersByTimeAsync(3500); });
const row = () => screen.queryByText("Turn on notifications?");

describe("The question about notifications", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    Object.assign(state, { club: { id: "club", tenant_type: "club" }, subscribed: false, permission: "prompt" });
    state.subscribe.mockReset().mockResolvedValue(false);
  });
  afterEach(() => vi.useRealTimers());

  it("is a row on a club's Home, stays until answered, and one tap closes it", async () => {
    const first = home();
    expect(row()).toBeNull();
    await wait();
    expect(row()).toBeInTheDocument();
    first.unmount();
    const second = home();
    expect(row()).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Hide: Turn on notifications?" }));
    expect(row()).toBeNull();
    expect(getDecision("notifications")).toBe("dismissed");
    second.unmount();
    home();
    await wait();
    expect(row()).toBeNull();
  });

  it("goes away when notifications are on", async () => {
    home();
    await wait();
    state.subscribe.mockResolvedValue(true);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Turn on" })); });
    expect(row()).toBeNull();
    expect(getDecision("notifications")).toBe("granted");
  });

  it("does not ask once notifications are blocked", async () => {
    state.subscribe.mockImplementation(async () => { state.permission = "denied"; return false; });
    home();
    await wait();
    expect(state.subscribe).toHaveBeenCalledOnce();
    expect(row()).toBeNull();
  });

  it("is no card over a club's pages, and keeps the card for an association", async () => {
    const club = render(<PushNotificationPrompt />);
    await wait();
    expect(screen.queryByText("Stay in the game!")).toBeNull();
    expect(state.subscribe).not.toHaveBeenCalled();
    club.unmount();
    state.club = { id: "zone", tenant_type: "association" };
    render(<PushNotificationPrompt />);
    await wait();
    expect(screen.getByText("Stay in the game!")).toBeInTheDocument();
  });
});
