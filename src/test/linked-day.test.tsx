import { act, render } from "@testing-library/react";
import { MemoryRouter, useNavigate, type NavigateFunction } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useLinkedDay } from "@/hooks/use-linked-day";

describe("a link to a day, tapped on the Courts page itself", () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-10T12:00:00")); });
  afterEach(() => vi.useRealTimers());

  it("opens that day each time, and leaves the day alone without one", () => {
    const onDay = vi.fn();
    let go!: NavigateFunction;
    const Page = () => { go = useNavigate(); useLinkedDay(onDay); return null; };
    render(<MemoryRouter initialEntries={["/bookings?date=2026-12-11"]}><Page /></MemoryRouter>);
    expect(onDay).not.toHaveBeenCalled();
    act(() => go("/bookings?date=2026-12-12"));
    act(() => go("/bookings?date=2026-12-12"));
    expect(onDay.mock.calls.map(([day]) => day.getDate())).toEqual([12, 12]);
    act(() => go("/bookings"));
    expect(onDay).toHaveBeenCalledTimes(2);
  });
});
