import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { InstallNotice } from "@/components/InstallNotice";
import { InstallPrompt } from "@/components/InstallPrompt";
import { MemberHomeNotices, MoreHomeNotices } from "@/components/MemberHomeNotices";
import { markClubIcon, markInstalled, wasInstalled } from "@/lib/pwa-detect";
import type { BeforeInstallPromptEvent } from "@/lib/pwa-install-event";

const state = vi.hoisted(() => ({ offer: null as object | null, club: { id: "club", name: "Example Squash", subdomain: "example", tenant_type: "club" } }));
vi.mock("@/contexts/ClubContext", () => ({ useClubContext: () => ({ club: state.club, isLoading: false }) }));
vi.mock("@/hooks/use-club", () => ({ useMyClub: () => ({ data: null, isLoading: false }) }));
vi.mock("@/lib/pwa-install-event", () => ({ getInstallPromptEvent: () => state.offer, subscribeToInstallPrompt: () => () => {}, consumeInstallPromptEvent: vi.fn() }));
vi.mock("@/lib/pwa-install", async (real) => ({ ...(await real<object>()), isPreviewContext: () => false }));

const agent = (value: string) => vi.spyOn(navigator, "userAgent", "get").mockReturnValue(value);
const home = (member = "me") => render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><MemberHomeNotices memberId={member}><InstallNotice /><MoreHomeNotices /></MemberHomeNotices></MemoryRouter></QueryClientProvider>);
const iphone = "Mozilla/5.0 (iPhone) Mobile/15E148", android = "Mozilla/5.0 (Linux; Android 16) Chrome/144 Mobile Safari/537.36";
/** Home in the installed app. `own`: the club has an icon of its own. */
const inApp = async (phone: string, own = true) => {
  agent(phone);
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("standalone"), addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("fetch", async () => ({ json: async () => ({ short_name: "Example", icons: [{ src: own ? "/club-icons/example-192.png?v=1" : "/pwa-192x192.png", sizes: "192x192" }] }) }));
  const page = home();
  await act(async () => { await new Promise((done) => setTimeout(done, 20)); });
  return page;
};
beforeEach(() => { localStorage.clear(); state.offer = null; });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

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

it("tells an app that was there before how to get the club's icon, once", async () => {
  const first = await inApp(iphone);
  fireEvent.click(screen.getByRole("button", { name: "Show me" }));
  expect(screen.getByRole("dialog", { name: "Get the new icon" })).toHaveTextContent(/example\.squashhub\.co\.za in Safari.*Add to Home Screen.*Hold the old icon, and delete it/);
  fireEvent.click(screen.getByRole("button", { name: "Watch how to add it" }));
  fireEvent.click(within(screen.getByRole("dialog", { name: "Put Example on your phone" })).getByRole("button", { name: "Close" }));
  fireEvent.click(screen.getByRole("button", { name: "Got it" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Show me" })).toHaveFocus());
  fireEvent.click(screen.getByRole("button", { name: "Hide: Example Squash has its own icon" }));
  first.unmount();
  await inApp(iphone);
  expect(screen.queryByText("Example Squash has its own icon")).toBeNull();
});

it("sends an Android phone to Chrome, where the offer to install is back", async () => {
  localStorage.setItem("sh.install.noticeHidden", "1");
  localStorage.setItem("member-home-hidden:pat", '["club-note:1","install"]');
  await inApp(android);
  fireEvent.click(screen.getByRole("button", { name: "Show me" }));
  expect(screen.getByRole("dialog")).toHaveTextContent(/Uninstall.*in Chrome.*Install at the top of Home/);
  expect(localStorage.getItem("sh.install.noticeHidden")).toBeNull();
  expect(localStorage.getItem("member-home-hidden:pat")).toBe('["club-note:1"]');
});

it("says nothing about an icon to who just added the app, on a computer, or in a club without one", async () => {
  const quiet = async (phone: string, own = true) => { const page = await inApp(phone, own); expect(screen.queryByTestId("home-notice")).toBeNull(); page.unmount(); };
  await quiet(iphone, false);
  await quiet("Mozilla/5.0 (Windows NT 10.0) Chrome/144 Safari/537.36");
  markClubIcon();
  await quiet(iphone);
});

it("knows an app that was just installed from any page", async () => {
  (await vi.importActual<typeof import("@/lib/pwa-install-event")>("@/lib/pwa-install-event")).initializeInstallPromptCapture();
  markInstalled();
  window.dispatchEvent(new Event("beforeinstallprompt"));
  expect(wasInstalled()).toBe(false); // it was taken off the phone, so the next first start is a new app
  window.dispatchEvent(new Event("appinstalled"));
  await inApp(android);
  expect(screen.queryByText("Example Squash has its own icon")).toBeNull();
});
