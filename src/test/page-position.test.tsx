import { act, render } from "@testing-library/react";
import { MemoryRouter, useLocation, useNavigate, type NavigateFunction } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { usePagePosition } from "@/hooks/use-page-position";

let go: NavigateFunction, top = 0, longest = 5000;
// Like a browser: no event when nothing moves.
const scroll = (to: number) => { const next = Math.min(to, longest); if (next !== top) { top = next; window.dispatchEvent(new Event("scroll")); } };
function Page() { go = useNavigate(); usePagePosition(useLocation()); return null; }
const to = (where: string | number) => act(() => { go(where as string); });

beforeEach(() => {
  vi.useFakeTimers(); top = 0; longest = 5000;
  vi.spyOn(window, "scrollY", "get").mockImplementation(() => top);
  vi.spyOn(window, "scrollTo").mockImplementation(((options: ScrollToOptions) => scroll(options.top!)) as typeof window.scrollTo);
  render(<MemoryRouter initialEntries={["/"]}><Page /></MemoryRouter>);
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

it("opens a new page at the top, and goes back to where the person was", () => {
  scroll(1800);
  to("/my-account"); expect(top).toBe(0);
  scroll(120);
  to("/events"); expect(top).toBe(0);
  to(-1); expect(top).toBe(120);
  to(-1); expect(top).toBe(1800);
  to(1); expect(top).toBe(120);
});

it("goes back to the top of a page that nobody scrolled", () => {
  to("/my-account");
  to("/events");
  scroll(700);
  to(-1); expect(top).toBe(0);
});

it("stays where it is when only a tab or filter on the page changes", () => {
  scroll(700);
  to("/?tab=two"); expect(top).toBe(700);
  to("/events"); to(-1); expect(top).toBe(700);
});

it("waits for a page that is still loading, until the person moves it", () => {
  scroll(1800); to("/my-account"); longest = 300;
  to(-1); expect(top).toBe(300);
  longest = 5000; vi.advanceTimersByTime(100); expect(top).toBe(1800);

  to("/my-account"); longest = 300; to(-1);
  window.dispatchEvent(new Event("touchstart")); scroll(50);
  longest = 5000; vi.advanceTimersByTime(1000); expect(top).toBe(50);
});

it("keeps the restored position when late images move a page that already fits", () => {
  scroll(1800); to("/events"); to(-1);
  expect(top).toBe(1800);
  scroll(2200); vi.advanceTimersByTime(100);
  expect(top).toBe(1800);
  vi.advanceTimersByTime(3000);
  scroll(2300); vi.advanceTimersByTime(100);
  expect(top).toBe(2300);
});