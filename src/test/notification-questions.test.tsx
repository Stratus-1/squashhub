import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { NotificationActionModal } from "@/components/NotificationActionModal";

const state = vi.hoisted(() => ({ association: false, childAsked: false }));
// One moment for all, or a tick of the clock in between changes their order.
const now = new Date().toISOString();
const note = (id: string, over: object) => ({ id, user_id: "login", club_member_id: "me", title: id, message: "Hello", type: "general", data: null, read: false, created_at: now, ...over });
const news = Array.from({ length: 20 }, (_, i) => note(`News ${i}`, {}));
const partner = note("Partner request", { type: "tournament_partner_invite" });
const child = note("Is your child available?", { type: "league_availability", club_member_id: "child", data: { week_start_date: "2026-12-30", club_member_id: "child" } });

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "login" } }) }));
vi.mock("@/contexts/MemberContext", () => ({ useMemberContext: () => ({ activeMember: { id: "me" }, linkedMembers: [{ id: "me" }, { id: "child" }] }) }));
vi.mock("@/contexts/ClubContext", () => ({ useClubContext: () => ({ club: { id: "club", is_association: state.association }, isLoading: false }) }));
vi.mock("@/hooks/use-club", () => ({ useMyClub: () => ({ data: null, isLoading: false }) }));
vi.mock("@/lib/member-pilot", async (original) => ({ ...(await original<object>()), isRiversideMemberPilot: () => !state.association }));
vi.mock("@/components/MonthlySetupReminder", () => ({ MonthlySetupReminder: () => null }));
vi.mock("@/components/TournamentInviteActions", () => ({ TournamentInviteActions: () => null, isTournamentInviteNotification: (n: { type?: string }) => n.type === "tournament_partner_invite" }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: vi.fn(), from: () => {
  // Twenty newer messages, unless only partner requests are asked for.
  let found: object[] = state.childAsked ? [child] : news;
  const query: object = new Proxy({}, { get: (_, name) => {
    if (name === "then") return (ok: (value: unknown) => void) => Promise.resolve({ data: found, error: null }).then(ok);
    return (column: string, value: string) => { if (name === "eq" && column === "type" && value === partner.type && !state.childAsked) found = [partner]; return query; };
  } });
  return query;
} } }));

const show = () => render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><NotificationActionModal /></MemoryRouter></QueryClientProvider>);
beforeEach(() => { state.association = false; state.childAsked = false; });

it("still asks a question when twenty newer messages wait in the bell", async () => {
  show();
  expect(await screen.findByText("Partner request")).toBeVisible();
});

it("keeps showing an association every message", async () => {
  state.association = true;
  show();
  expect(await screen.findByText("News 0")).toBeVisible();
});

it("leaves the family's questions to the other pop-up", async () => {
  state.childAsked = true;
  show();
  await new Promise((done) => setTimeout(done, 50));
  expect(screen.queryByRole("dialog")).toBeNull();
  state.association = true;
  show();
  expect(await screen.findByText("Is your child available?")).toBeVisible();
});
