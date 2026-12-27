import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { toast } from "sonner";
import { beforeEach, expect, it, vi } from "vitest";
import { useChampBookingReminder } from "@/hooks/use-champ-booking-reminder";

vi.mock("sonner", () => ({ toast: vi.fn() }));
vi.mock("@/lib/tournaments/lifecycle", () => ({ splitTournamentsByLifecycle: (champs: object[]) => ({ current: champs }) }));
vi.mock("@/lib/supabase-ext", () => ({ fromExt: (table: string) => {
  const data = table === "club_champs" ? [{ id: "champ" }] : [{ id: "game", champ_id: "champ", status: "scheduled", player_a_member_id: "me" }];
  const query: object = new Proxy({}, { get: (_, name) => name === "then" ? (ok: (value: unknown) => void) => Promise.resolve({ data, error: null }).then(ok) : () => query });
  return query;
} }));

beforeEach(() => { localStorage.clear(); vi.mocked(toast).mockClear(); });

it.each([[true, 1], [false, 0]])("loads the games without a court; with nudge %s it shows %i messages", async (nudge, messages) => {
  const client = new QueryClient();
  const { result } = renderHook(() => useChampBookingReminder("club", "me", true, nudge), {
    wrapper: ({ children }) => <QueryClientProvider client={client}><MemoryRouter>{children}</MemoryRouter></QueryClientProvider>,
  });
  await waitFor(() => expect(result.current).toHaveLength(1));
  expect(toast).toHaveBeenCalledTimes(messages);
});
