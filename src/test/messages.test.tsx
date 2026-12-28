import { act, render, screen } from "@testing-library/react";
import { toast } from "sonner";
import { expect, it, vi } from "vitest";
import { Messages } from "@/components/Messages";

let club: unknown;
vi.mock("@/hooks/use-club", () => ({ useMyClub: () => ({ data: club && { club } }) }));

it("gives clubs the member look, also when the club is known only after the message, and leaves associations as they are", async () => {
  const { rerender, container } = render(<Messages />);
  act(() => { toast.success("Booking cancelled"); });
  await screen.findByText("Booking cancelled");
  const list = () => container.querySelector("[data-sonner-toaster]");
  expect(list()).not.toHaveClass("member-pilot");
  club = { id: "c1", tenant_type: "club", subdomain: "uitsig" };
  rerender(<Messages />);
  expect(list()).toHaveClass("member-pilot");
  expect(list()).toHaveAttribute("data-x-position", "center");
  expect(screen.getByText("Booking cancelled")).toBeInTheDocument();
  club = { id: "a1", tenant_type: "association", subdomain: "union" };
  rerender(<Messages />);
  expect(list()).not.toHaveClass("member-pilot");
});
