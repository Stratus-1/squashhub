import type { ComponentProps } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { MemberBookingDetails } from "@/components/MemberBookingDetails";

// The member list measures itself, which jsdom cannot do.
beforeAll(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = vi.fn();
});

const show = (more: Partial<ComponentProps<typeof MemberBookingDetails>> = {}) => {
  const close = vi.fn();
  render(<MemberBookingDetails title="Today, 21:00" court="Court 2" until="21:30" who="You and Alex Example" about={["Friendly game"]} close={close} {...more} />);
  return close;
};
const tap = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

describe("a booking you tapped on Courts", () => {
  it("asks before it cancels, and Keep it goes back", () => {
    const run = vi.fn(), move = vi.fn();
    show({ cancel: { label: "Cancel booking", busy: false, run }, move });
    tap("Cancel booking");
    expect(run).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "Cancel booking?" })).toBeVisible();
    tap("Keep it");
    tap("Move");
    expect(move).toHaveBeenCalledOnce();
    tap("Cancel booking");
    tap("Cancel booking");
    expect(run).toHaveBeenCalledOnce();
  });

  it("stays open while a cancellation is running", () => {
    const close = show({ cancel: { label: "Cancel booking", busy: true, run: vi.fn() } });
    tap("Close");
    expect(close).not.toHaveBeenCalled();
  });

  it("changes and removes the other player", () => {
    const save = vi.fn();
    show({ partner: { word: "opponent", has: true, busy: false, save, players: [{ id: "p7", memberId: "m7", name: "Robin Reserve" }] } });
    tap("Remove opponent");
    expect(save).toHaveBeenLastCalledWith(null);
    tap("Change opponent");
    fireEvent.click(screen.getByRole("option", { name: "Robin Reserve" }));
    expect(save).toHaveBeenLastCalledWith("p7");
  });

  it("offers nothing that may not be done, and says why a booking can't be cancelled", () => {
    show({ cannotCancel: "Only the player who booked can cancel this on GoBook." });
    expect(screen.getAllByRole("button").map((button) => button.getAttribute("aria-label") || button.textContent)).toEqual(["Close"]);
    expect(screen.getByText(/Only the player who booked/)).toBeVisible();
  });
});
