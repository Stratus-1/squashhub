import type { ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";
import { useMenuPrefs } from "@/hooks/use-menu-prefs";
import { EMPTY_PREFS } from "@/lib/menu-order";

const state = vi.hoisted(() => ({ saved: null as unknown, wait: Promise.resolve() as Promise<void> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "login" } }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => {
  const query = {
    select: () => query, eq: () => query,
    maybeSingle: async () => { await state.wait; return { data: state.saved && { item_order: state.saved }, error: null }; },
    upsert: async (row: { item_order: unknown }) => { state.saved = row.item_order; return { error: null }; },
  };
  return query;
} } }));

const open = (club = "club") => {
  const client = new QueryClient();
  return renderHook(() => useMenuPrefs("member-home", club), { wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> });
};
const mine = { groups: { sections: ["account", "courts"] }, hidden: ["club"] };
beforeEach(() => { localStorage.clear(); state.saved = null; state.wait = Promise.resolve(); });

it("opens in the last known order while the saved one loads, for this club only", async () => {
  const first = open();
  expect(first.result.current.prefs).toEqual(EMPTY_PREFS);
  await act(async () => { await first.result.current.save.mutateAsync(mine); });
  await waitFor(() => expect(first.result.current.prefs).toEqual(mine));

  let arrive = () => {};
  state.wait = new Promise((done) => { arrive = done; });
  const changedElsewhere = { groups: { sections: ["courts", "account"] }, hidden: [] };
  state.saved = changedElsewhere;
  const again = open();
  expect(again.result.current.prefs).toEqual(mine);
  expect(open("other").result.current.prefs).toEqual(EMPTY_PREFS);
  arrive();
  await waitFor(() => expect(again.result.current.prefs).toEqual(changedElsewhere));
});
