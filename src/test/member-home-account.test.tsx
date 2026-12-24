import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AccountRows } from "@/components/MemberHomeAccount";
import { computeSpendSummary } from "@/lib/account-charge-gate";

const summary = (over: Partial<Parameters<typeof computeSpendSummary>[0]> = {}) =>
  computeSpendSummary({ currentOwing: 0, mandateAllowance: 0, approvedCredit: 0, bookingMin: null, barGated: false, ...over });
const show = (props: Partial<Parameters<typeof AccountRows>[0]>) =>
  render(<MemoryRouter><AccountRows money={(amount, decimals) => `R${amount.toFixed(decimals)}`} {...props} /></MemoryRouter>);
const row = (name: string) => within(screen.getByText(name).closest("li")!);

describe("Account on the member Home", () => {
  it("shows what is in credit, and keeps every link", () => {
    show({ spend: summary({ currentOwing: -120 }), barEnabled: true, includesCourtLights: true });
    expect(row("Available to spend").getByText("R120.00")).not.toHaveClass("is-due");
    expect(row("Available to spend").getByText("Including court lights")).toBeVisible();
    expect(row("Membership and fees").getByText("Nothing due")).toBeVisible();
    expect(screen.getAllByText("R120.00")).toHaveLength(1);
    expect(screen.getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([["Top up", "/my-account"], ["Statement", "/my-account"], ["Open", "/honesty-bar"]]);
  });

  it("never shows a minus amount to spend, and says what to top up", () => {
    show({ spend: summary({ currentOwing: 450, bookingMin: 50, barGated: true }) });
    expect(row("Nothing available to spend").getByText("R0.00")).toHaveClass("is-due");
    expect(screen.getByText("Top up at least R500.00 to book a court or charge bar and shop items")).toHaveClass("is-due");
    expect(row("Membership and fees").getByText("R450.00")).toHaveClass("is-due");
    expect(row("Membership and fees").getByText("Owing")).toBeVisible();
    expect(screen.queryByText("Bar / POS")).toBeNull();
  });

  it("asks for the bar apart when the booking minimum would not open it", () => {
    show({ spend: summary({ currentOwing: 0, barGated: true }), barEnabled: true });
    expect(screen.getByText("Top up your account to charge bar and shop items")).toBeVisible();
  });

  it("shows credit and what may be owed as two amounts, because they differ", () => {
    show({ spend: summary({ currentOwing: -20, approvedCredit: 100 }) });
    expect(row("Available to spend").getByText("R120.00")).toBeVisible();
    expect(row("Membership and fees").getByText("In credit")).toBeVisible();
    expect(row("Membership and fees").getByText("R20.00")).toBeVisible();
  });

  it("counts what a member may owe, and explains the sum on request", () => {
    show({ spend: summary({ currentOwing: 50, mandateAllowance: 200, bookingMin: 20 }) });
    expect(row("Available to spend").getByText("R150.00")).toBeVisible();
    expect(row("Available to spend").getByText("Including R200.00 you may owe")).toBeVisible();
    expect(screen.queryByText("Allowed to owe: R200.00.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "How is this worked out?" }));
    expect(screen.getByText("Allowed to owe: R200.00.")).toBeVisible();
    expect(screen.getByText("Court bookings OK. Minimum to book a court: R20.00.")).toBeVisible();
  });

  it("keeps free lights and GoBook credit apart from the member's own money", () => {
    show({ spend: summary({ currentOwing: -10 }), freeLights: { remaining: 180, used: 20, limit: 200 }, goBook: { credit: 75 } });
    expect(row("Free lights").getByText("R180.00")).toBeVisible();
    expect(row("Free lights").getByText("Used R20.00 of R200.00. Resets on 1 January")).toBeVisible();
    expect(screen.getByText("Without your GoBook Lights credit")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "How is this worked out?" }));
    expect(screen.getByText(/excludes your GoBook Lights credit, which amounts to R75\.00\. Top up Lights/)).toBeVisible();
  });

  it("claims no amount while loading or after an error, but can still be used", () => {
    const { rerender } = show({ loading: true });
    expect(screen.getByText("Loading your balance")).toBeVisible();
    rerender(<MemoryRouter><AccountRows failed money={String} /></MemoryRouter>);
    expect(screen.getByText("Could not load your balance")).toBeVisible();
    expect(screen.queryByText(/R?0(\.00)?$/)).toBeNull();
    expect(screen.getByRole("link", { name: "Top up credit" })).toBeVisible();
  });
});
