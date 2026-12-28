import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { ask } = vi.hoisted(() => ({ ask: vi.fn(async () => ({ data: [] })) }));
vi.mock("@/integrations/supabase/client", () => {
  const channel = { on: () => channel, subscribe: () => channel };
  return { supabase: { from: () => ({ select: () => ({ in: ask }) }), channel: () => channel, removeChannel: () => {} } };
});

import { useChampMarkerLocks } from "@/hooks/use-champ-marker-lock";
import { useFixtureLiveMarkers } from "@/hooks/use-fixture-live-markers";

const show = (state: "visible" | "hidden") => act(async () => {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
  document.dispatchEvent(new Event("visibilitychange"));
});
beforeEach(() => { vi.useFakeTimers(); ask.mockClear(); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

it.each([["tournament", useChampMarkerLocks], ["league", useFixtureLiveMarkers]])("asks for live %s games only while the page is open", async (_, useMarkers) => {
  const { unmount } = renderHook(() => useMarkers(["game"]));
  await act(() => vi.advanceTimersByTimeAsync(20_000));
  expect(ask).toHaveBeenCalledTimes(2);

  await show("hidden");
  await act(() => vi.advanceTimersByTimeAsync(60_000));
  expect(ask).toHaveBeenCalledTimes(2);

  await show("visible");
  expect(ask).toHaveBeenCalledTimes(3);
  unmount();
  await show("visible");
  expect(ask).toHaveBeenCalledTimes(3);
});
