import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { InstallNotice } from "@/components/InstallNotice";
import { InstallPrompt } from "@/components/InstallPrompt";
import { MemberHomeNotices, MoreHomeNotices } from "@/components/MemberHomeNotices";
import type { BeforeInstallPromptEvent } from "@/lib/pwa-install-event";

const state = vi.hoisted(() => ({ offer: null as object | null, club: { id: "club", name: "Example Squash", subdomain: "example", tenant_type: "club" } }));
vi.mock("@/contexts/ClubContext", () => ({ useClubContext: () => ({ club: state.club, isLoading: false }) }));
vi.mock("@/hooks/use-club", () => ({ useMyClub: () => ({ data: null, isLoading: false }) }));
vi.mock("@/lib/pwa-install-event", () => ({ getInstallPromptEvent: () => state.offer, subscribeToInstallPrompt: () => () => {}, consumeInstallPromptEvent: vi.fn() }));
vi.mock("@/lib/pwa-install", async (real) => ({ ...(await real<object>()), isPreviewContext: () => false }));

const agent = (value: string) => vi.spyOn(navigator, "userAgent", "get").mockReturnValue(value);
const home = (member = "me") => render(<MemoryRouter><MemberHomeNotices memberId={member}><InstallNotice /><MoreHomeNotices /></MemberHomeNotices></MemoryRouter>);
beforeEach(() => { localStorage.clear(); state.offer = null; });
afterEach(() => vi.restoreAllMocks());

it("shows the steps on an iPhone, and hiding the row is for good", () => {
  agent("Mozilla/5.0 (iPhone) Version/26.0 Safari/604.1");
  const first = home();
  fireEvent.click(screen.getByRole("button", { name: "Show me" }));
  expect(screen.getByRole("dialog", { name: "Put Example Squash on your phone" })).toBeInTheDocument();
  expect(screen.getByRole("dialog")).toHaveTextContent("https://example.squashhub.co.za"); // the club's own address, wherever it is opened
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  expect(screen.getByText("Tap the lines next to the address")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Hide: Put Example Squash on your phone" }));
  // Not among the notices below the courts either, and not for another member of the family.
  expect(screen.queryByText("Put Example Squash on your phone")).toBeNull();
  first.unmount();
  home("my-child");
  expect(screen.queryByText("Put Example Squash on your phone")).toBeNull();
});

it("lets an Android phone ask its own question, and goes away once the app is on it", async () => {
  agent("Mozilla/5.0 (Linux; Android 15) Chrome/143 Mobile Safari/537.36");
  const prompt = vi.fn().mockResolvedValue(undefined);
  state.offer = { prompt, userChoice: Promise.resolve({ outcome: "accepted", platform: "web" }) } as Partial<BeforeInstallPromptEvent>;
  home();
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Install" })); });
  expect(prompt).toHaveBeenCalledOnce();
  expect(screen.queryByText("Put Example Squash on your phone")).toBeNull();
});

it("waits 30 days after a no to the phone's own question", async () => {
  agent("Mozilla/5.0 (Linux; Android 15) Chrome/143 Mobile Safari/537.36");
  state.offer = { prompt: vi.fn().mockResolvedValue(undefined), userChoice: Promise.resolve({ outcome: "dismissed", platform: "web" }) } as Partial<BeforeInstallPromptEvent>;
  const first = home();
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Install" })); });
  first.unmount();
  const second = home();
  expect(screen.queryByText("Put Example Squash on your phone")).toBeNull();
  second.unmount();
  const later = Date.now() + 31 * 24 * 60 * 60 * 1000;
  vi.spyOn(Date, "now").mockReturnValue(later);
  home();
  expect(screen.getByText("Put Example Squash on your phone")).toBeInTheDocument();
});

it("says nothing where the browser can't install it, and shows no pop-up in a club", () => {
  agent("Mozilla/5.0 (Windows NT 10.0) Firefox/140");
  home();
  render(<MemoryRouter><InstallPrompt /></MemoryRouter>);
  expect(screen.queryByTestId("home-notice")).toBeNull();
  expect(document.body).not.toHaveTextContent(/install|on your/i);
});
