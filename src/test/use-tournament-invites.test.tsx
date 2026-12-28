import { renderHook, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useTournamentInvites } from "@/hooks/use-tournament-invites";
import { tournamentInvite } from "@/lib/member-invites";

const db = vi.hoisted(() => ({ rows: [] as any[], dates: [] as any[], requests: [] as any[], error: null as unknown }));
vi.mock("@/lib/supabase-ext", () => ({ fromExt: (table: string) => {
  const request = { table, select: "", filters: [] as any[] };
  db.requests.push(request);
  const query: any = {
    select: (columns: string) => { request.select = columns; return query; },
    in: (...args: any[]) => { request.filters.push(["in", ...args]); return query; },
    eq: (...args: any[]) => { request.filters.push(["eq", ...args]); return query; },
    not: (...args: any[]) => { request.filters.push(["not", ...args]); return query; },
    then: (resolve: any, reject: any) => Promise.resolve(table === "club_champs"
      ? { data: db.dates, error: db.error }
      : { data: db.rows, error: request.select.includes("registration_closes_at") ? new Error("column tournaments_1.registration_closes_at does not exist") : null }).then(resolve, reject),
  };
  return query;
} }));
const row = (id = "invite", extra = {}) => ({ id, champ_id: "tournament", status: "invited", fee_status: null, fee_settled_via: null,
  confirmed_at: null, invite_token: "private-invite", champ: { name: "Example Cup", status: "active", start_date: "2027-01-10", entries_locked: false }, ...extra });
function open(members = ["member"]) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderHook(() => useTournamentInvites(members), { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> });
}
beforeEach(() => { db.rows = [row()]; db.dates = [{ id: "tournament", registration_closes_at: "2027-01-05T18:00:00Z" }]; db.requests = []; db.error = null; });
afterEach(cleanup);
describe("Tournament invitation loading", () => {
  it("loads the real closing date from the view and retains member/sent-invitation filters", async () => {
    const { result } = open(["parent", "child"]);
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.[0].champ?.registration_closes_at).toBe("2027-01-05T18:00:00Z");
    expect(db.requests[0].select).not.toContain("registration_closes_at");
    expect(db.requests[0].filters).toEqual([["in", "club_member_id", ["parent", "child"]], ["eq", "invited_by_admin", true], ["not", "invited_at", "is", null]]);
    expect(db.requests[1]).toMatchObject({ table: "club_champs", select: "id, registration_closes_at", filters: [["in", "id", ["tournament"]]] });
    expect(tournamentInvite(result.current.data![0], new Date("2027-01-04T10:00:00Z"))).not.toBeNull();
    expect(tournamentInvite(result.current.data![0], new Date("2027-01-06T10:00:00Z"))).toBeNull();
  });
  it("preserves paid, cancelled and completed invitation exclusions", async () => {
    db.rows = [row(), row("paid", { fee_status: "paid" }), row("settled", { fee_settled_via: "account" }), row("cancelled", { status: "cancelled" }), row("completed", { champ: { status: "completed" } })];
    const { result } = open();
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.map(r => r.id)).toEqual(["invite"]);
  });
  it("keeps a missing optional closing date null", async () => {
    db.dates = [];
    const { result } = open();
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.[0].champ?.registration_closes_at).toBeNull();
  });
  it("reports a failed date read instead of treating a deadline as absent", async () => {
    db.error = new Error("Could not load dates");
    const { result } = open();
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error).toBe(db.error);
  });
  it("does not request dates for an empty invitation list", async () => {
    db.rows = [];
    const { result } = open();
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(db.requests).toHaveLength(1);
  });
});