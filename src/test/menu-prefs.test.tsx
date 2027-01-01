import type { ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";
import { useMenuPrefs } from "@/hooks/use-menu-prefs";
import { EMPTY_PREFS } from "@/lib/menu-order";

const state = vi.hoisted(() => ({ saved: null as unknown, fails: false, wait: Promise.resolve() as Promise<void>, saves: [] as Promise<void>[] }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "login" } }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => {
  const query = {
    select: () => query, eq: () => query,
    maybeSingle: async () => { await state.wait; return state.fails ? { data: null, error: new Error("offline") } : { data: state.saved && { item_order: state.saved }, error: null }; },
    upsert: async (row: { item_order: unknown }) => { await (state.saves.shift() ?? state.wait); if (state.fails) return { error: new Error("offline") }; state.saved = row.item_order; return { error: null }; },
  };
  return query;
} } }));

const open = (club = "club") => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderHook(() => useMenuPrefs("member-home", club), { wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> });
};
const mine = { groups: { sections: ["account", "courts"] }, hidden: ["club"] };
beforeEach(() => { localStorage.clear(); state.saved = null; state.fails = false; state.wait = Promise.resolve(); state.saves = []; });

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

it("does not let an old order that arrives late replace the new one on this device", async () => {
  const old = { groups: { sections: ["courts"] }, hidden: [] };
  state.saved = old;
  let arrive = () => {};
  state.wait = new Promise((done) => { arrive = done; });
  const { result } = open();
  state.saves = [Promise.resolve()];
  await act(async () => { await result.current.save.mutateAsync(mine); });
  state.saved = old; // what the server still had when that list was asked for
  await act(async () => { arrive(); await new Promise((done) => setTimeout(done, 20)); });
  expect(result.current.prefs).toEqual(mine);
  state.wait = new Promise(() => {});
  expect(open().result.current.prefs).toEqual(mine);
});

it("saves quick changes one after the other, so the last one stays", async () => {
  const { result } = open();
  await waitFor(() => expect(result.current.save.isPending).toBe(false));
  const last = { groups: { sections: ["agenda"] }, hidden: [] };
  let slow = () => {};
  state.saves = [new Promise((done) => { slow = done; }), Promise.resolve()];
  let both: Promise<unknown>;
  act(() => { both = Promise.all([result.current.save.mutateAsync(mine), result.current.save.mutateAsync(last)]); });
  await waitFor(() => expect(result.current.prefs).toEqual(last));
  await act(async () => { await new Promise((done) => setTimeout(done, 20)); });
  expect(state.saved).toBeNull(); // the second waits for the first
  slow();
  await act(async () => { await both; });
  expect(state.saved).toEqual(last);
  expect(result.current.prefs).toEqual(last);
});

it("keeps a newer order on screen when the one before it could not be saved", async () => {
  const { result } = open();
  const last = { groups: { sections: ["agenda"] }, hidden: [] };
  state.saves = [Promise.reject(new Error("offline")), Promise.resolve()];
  const seen: unknown[] = [];
  let first: Promise<unknown>, second: Promise<unknown>;
  act(() => { first = result.current.save.mutateAsync(mine).catch((error: Error) => error.message); second = result.current.save.mutateAsync(last); });
  await waitFor(() => expect(result.current.prefs).toEqual(last));
  await act(async () => { seen.push(await first); seen.push(result.current.prefs); await second; });
  expect(seen).toEqual(["offline", last]);
  expect(result.current.prefs).toEqual(last);
  expect(state.saved).toEqual(last);
});

it("goes back to the last order that was saved when the one after it could not be", async () => {
  const { result } = open();
  await waitFor(() => expect(result.current.save.isPending).toBe(false));
  let lost = (_: Error) => {};
  state.saves = [Promise.resolve(), new Promise((_, fail) => { lost = fail; })];
  const last = { groups: { sections: ["agenda"] }, hidden: [] };
  let first: Promise<unknown>, second: Promise<unknown>;
  act(() => { first = result.current.save.mutateAsync(mine); second = result.current.save.mutateAsync(last).catch((error: Error) => error.message); });
  await act(async () => { await first; });
  await waitFor(() => expect(result.current.prefs).toEqual(last)); // the screen follows a moment after the save
  state.fails = true; // the connection is gone, so the order can't be loaded either
  lost(new Error("offline"));
  await act(async () => { expect(await second).toBe("offline"); });
  await waitFor(() => expect(result.current.prefs).toEqual(mine));
});
