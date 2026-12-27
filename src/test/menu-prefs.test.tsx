import type { ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";
import { useMenuPrefs } from "@/hooks/use-menu-prefs";
import { EMPTY_PREFS } from "@/lib/menu-order";

const state = vi.hoisted(() => ({ saved: null as unknown, fails: false, wait: Promise.resolve() as Promise<void> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "login" } }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => {
  const query = {
    select: () => query, eq: () => query,
    maybeSingle: async () => { await state.wait; return state.fails ? { data: null, error: new Error("offline") } : { data: state.saved && { item_order: state.saved }, error: null }; },
    upsert: async (row: { item_order: unknown }) => { await state.wait; if (state.fails) return { error: new Error("offline") }; state.saved = row.item_order; return { error: null }; },
  };
  return query;
} } }));

const open = (club = "club") => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderHook(() => useMenuPrefs("member-home", club), { wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> });
};
const mine = { groups: { sections: ["account", "courts"] }, hidden: ["club"] };
beforeEach(() => { localStorage.clear(); state.saved = null; state.fails = false; state.wait = Promise.resolve(); });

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

it("shows a new order before it is saved, and puts the old one back when saving fails, also without a connection", async () => {
  state.saved = mine;
  const { result } = open();
  await waitFor(() => expect(result.current.prefs).toEqual(mine));
  const next = { groups: { sections: ["agenda"] }, hidden: [] };
  let arrive = () => {};
  state.wait = new Promise((done) => { arrive = done; });
  state.fails = true;
  onlineManager.setOnline(false);
  try {
    let failed: Promise<unknown>;
    act(() => { failed = result.current.save.mutateAsync(next).catch((error: Error) => error.message); });
    await waitFor(() => expect(result.current.prefs).toEqual(next));
    arrive();
    await act(async () => { expect(await failed).toBe("offline"); });
    await waitFor(() => expect(result.current.prefs).toEqual(mine));
  } finally { onlineManager.setOnline(true); }
});

it("keeps the last known order when the saved one can't be loaded", async () => {
  state.saved = mine;
  const first = open();
  await waitFor(() => expect(first.result.current.prefs).toEqual(mine));
  first.unmount();
  state.fails = true;
  const again = open();
  await act(async () => { await new Promise((done) => setTimeout(done, 50)); });
  expect(again.result.current.prefs).toEqual(mine);
});

it("does not let a list that was still loading undo a new order", async () => {
  let arrive = () => {};
  state.wait = new Promise((done) => { arrive = done; });
  const { result } = open();
  let saved: Promise<unknown>;
  act(() => { saved = result.current.save.mutateAsync(mine); });
  await waitFor(() => expect(result.current.prefs).toEqual(mine));
  arrive();
  await act(async () => { await saved; });
  expect(result.current.prefs).toEqual(mine);
});

it("says that saving failed without waiting for the old order to load again", async () => {
  state.saved = mine;
  const { result } = open();
  await waitFor(() => expect(result.current.prefs).toEqual(mine));
  let arrive = () => {};
  state.wait = new Promise((done) => { arrive = done; });
  state.fails = true;
  let failed: Promise<unknown>;
  act(() => { failed = result.current.save.mutateAsync(EMPTY_PREFS).catch((error: Error) => error.message); });
  await waitFor(() => expect(result.current.prefs).toEqual(EMPTY_PREFS));
  // From here on, loading never answers.
  state.wait = new Promise(() => {});
  arrive();
  await act(async () => { expect(await failed).toBe("offline"); });
  await waitFor(() => expect(result.current.prefs).toEqual(mine));
});
