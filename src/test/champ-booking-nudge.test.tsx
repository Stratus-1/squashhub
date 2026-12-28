import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { toast } from "sonner";
import { beforeEach, expect, it, vi } from "vitest";
import { useChampBookingReminder } from "@/hooks/use-champ-booking-reminder";

vi.mock("sonner", () => ({ toast: vi.fn() }));
vi.mock("@/lib/tournaments/lifecycle", () => ({ splitTournamentsByLifecycle: (champs: object[]) => ({ current: champs }) }));
vi.mock("@/lib/supabase-ext", () => ({ fromExt: (table: string) => {
  const data = table === "club_champs" ? [{ id: "champ" }, { id: "daily" }]
    : table === "tournaments" ? [{ id: "champ", daily_schedule: null }, { id: "daily", daily_schedule: { enabled: true, released: { "2027-01-04": "2027-01-03T10:00:00Z" } } }]
    : [
      { id: "game", champ_id: "champ", status: "scheduled", player_a_member_id: "me" },
      { id: "released", champ_id: "daily", status: "scheduled", player_a_member_id: "me", scheduled_date: "2027-01-04", scheduled_time: "18:00:00", court_id: 1 },
      { id: "not released", champ_id: "daily", status: "scheduled", player_a_member_id: "me", scheduled_date: "2027-01-05", scheduled_time: "18:00:00", court_id: 1 },
    ];
  const query: object = new Proxy({}, { get: (_, name) => name === "then" ? (ok: (value: unknown) => void) => Promise.resolve({ data, error: null }).then(ok) : () => query });
  return query;
} }));

beforeEach(() => { localStorage.clear(); vi.mocked(toast).mockClear(); });

it.each([[true, 1], [false, 0]])("loads the games, but not those of a day the organiser still keeps back; with nudge %s it shows %i messages", async (nudge, messages) => {
  const client = new QueryClient();
  const { result } = renderHook(() => useChampBookingReminder("club", "me", true, nudge), {
    wrapper: ({ children }) => <QueryClientProvider client={client}><MemoryRouter>{children}</MemoryRouter></QueryClientProvider>,
  });
  await waitFor(() => expect(result.current?.map((game: { id: string }) => game.id)).toEqual(["game", "released"]));
  expect(toast).toHaveBeenCalledTimes(messages);
});
